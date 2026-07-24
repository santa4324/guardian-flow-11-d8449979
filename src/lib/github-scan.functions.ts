import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export type GithubFixOption = {
  id: "redact_line" | "delete_file";
  label: string;
  description: string;
};

export type GithubFinding = {
  id: string;
  severity: "critical" | "high" | "medium";
  path: string;
  line: number;
  pattern: string;
  match: string; // redacted
  message: string;
  fixOptions: GithubFixOption[];
};

const Input = z.object({
  token: z.string().min(10),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "Expected owner/repo"),
});

const SECRET_PATTERNS: { name: string; severity: GithubFinding["severity"]; re: RegExp }[] = [
  { name: "AWS Access Key", severity: "critical", re: /AKIA[0-9A-Z]{16}/ },
  { name: "Stripe Secret Key", severity: "critical", re: /sk_live_[0-9a-zA-Z]{24,}/ },
  { name: "Stripe Restricted Key", severity: "critical", re: /rk_live_[0-9a-zA-Z]{24,}/ },
  { name: "OpenAI API Key", severity: "high", re: /sk-[A-Za-z0-9_\-]{20,}/ },
  { name: "Supabase Service Role", severity: "critical", re: /eyJ[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}/ },
  { name: "GitHub PAT", severity: "critical", re: /gh[pousr]_[A-Za-z0-9]{36,}/ },
  { name: "Google API Key", severity: "high", re: /AIza[0-9A-Za-z_\-]{35}/ },
  { name: "Private Key Block", severity: "critical", re: /-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
  { name: "Slack Token", severity: "high", re: /xox[abprs]-[A-Za-z0-9-]{10,}/ },
];

const TEXT_EXT = /\.(t|j)sx?$|\.json$|\.ya?ml$|\.env(\..+)?$|\.md$|\.toml$|\.html?$|\.css$|\.sh$|\.py$|\.rb$|\.go$|\.rs$|\.java$|\.kt$|\.swift$|\.php$/i;
const SKIP_DIR = /(^|\/)(node_modules|dist|build|\.next|\.git|coverage|vendor)\//;
const MAX_FILES = 400;
const MAX_BYTES = 200_000;

async function gh(path: string, token: string) {
  const r = await fetch(`https://api.github.com${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "sentinel-scanner",
    },
  });
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${await r.text()}`);
  return r.json() as any;
}

function redact(s: string) {
  if (s.length <= 8) return "•".repeat(s.length);
  return s.slice(0, 4) + "•".repeat(Math.min(s.length - 8, 12)) + s.slice(-4);
}

export const scanGithub = createServerFn({ method: "POST" })
  .inputValidator((input) => Input.parse(input))
  .handler(async ({ data }) => {
    const [owner, repo] = data.repo.split("/");
    const repoInfo: any = await gh(`/repos/${owner}/${repo}`, data.token);
    const branch = repoInfo.default_branch ?? "main";
    const tree: any = await gh(
      `/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
      data.token,
    );

    const candidates = (tree.tree as any[])
      .filter(
        (n) =>
          n.type === "blob" &&
          n.size != null &&
          n.size <= MAX_BYTES &&
          TEXT_EXT.test(n.path) &&
          !SKIP_DIR.test("/" + n.path),
      )
      .slice(0, MAX_FILES);

    const findings: GithubFinding[] = [];
    let idx = 0;

    // Limit concurrency
    const batch = 8;
    for (let i = 0; i < candidates.length; i += batch) {
      const slice = candidates.slice(i, i + batch);
      await Promise.all(
        slice.map(async (node) => {
          try {
            const blob: any = await gh(
              `/repos/${owner}/${repo}/git/blobs/${node.sha}`,
              data.token,
            );
            if (blob.encoding !== "base64") return;
            const text = atob(blob.content.replace(/\n/g, ""));
            const lines = text.split("\n");
            for (let li = 0; li < lines.length; li++) {
              for (const p of SECRET_PATTERNS) {
                const m = lines[li].match(p.re);
                if (m) {
                  idx++;
                  findings.push({
                    id: `SEC-${String(idx).padStart(3, "0")}`,
                    severity: p.severity,
                    path: node.path,
                    line: li + 1,
                    pattern: p.name,
                    match: redact(m[0]),
                    message: `${p.name} appears in ${node.path}:${li + 1}. Rotate the credential and remove from git history.`,
                    fixOptions: [
                      {
                        id: "redact_line",
                        label: "Redact line & commit",
                        description: `Replace the secret on line ${li + 1} of ${node.path} with a REDACTED_BY_SENTINEL placeholder and commit to the default branch. You must still rotate the credential at the provider.`,
                      },
                      {
                        id: "delete_file",
                        label: "Delete file & commit",
                        description: `Delete ${node.path} from the default branch entirely. Only safe if the file is not required by the build.`,
                      },
                    ],
                  });
                }
              }
            }
          } catch {
            // ignore file errors
          }
        }),
      );
    }

    return {
      findings,
      scannedFiles: candidates.length,
      defaultBranch: branch,
      repo: data.repo,
    };
  });

/* ------------------------------------------------------------------ */
/*  Auto-fix                                                           */
/* ------------------------------------------------------------------ */

const ApplyInput = z.object({
  token: z.string().min(10),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  path: z.string().min(1),
  line: z.number().int().positive(),
  action: z.enum(["redact_line", "delete_file"]),
});

export const applyGithubFix = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => ApplyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { reserveAiFix } = await import("./ai-fix-quota.functions");
    const gate = await reserveAiFix(context.supabase, context.userId, context.claims);
    if (!gate.ok) {
      return {
        ok: false as const,
        error:
          gate.reason === "plan_free"
            ? "AI auto-fix is not included in the Free plan. Upgrade to Starter or Pro to enable auto-fixes."
            : gate.reason === "limit_reached"
              ? `You've reached your monthly AI auto-fix limit (${gate.limit}/mo on ${gate.plan}). Upgrade or wait for the next billing cycle.`
              : gate.error ?? "AI auto-fix quota check failed.",
        reason: gate.reason,
      };
    }
    const [owner, repo] = data.repo.split("/");
    try {
      // Look up file SHA + branch
      const repoInfo: any = await gh(`/repos/${owner}/${repo}`, data.token);
      const branch = repoInfo.default_branch ?? "main";
      const fileRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(data.path)}?ref=${encodeURIComponent(branch)}`,
        {
          headers: {
            Authorization: `Bearer ${data.token}`,
            Accept: "application/vnd.github+json",
            "User-Agent": "sentinel-scanner",
          },
        },
      );
      if (!fileRes.ok) {
        return { ok: false as const, error: `GitHub ${fileRes.status}: ${await fileRes.text()}` };
      }
      const file: any = await fileRes.json();
      const sha: string = file.sha;

      if (data.action === "delete_file") {
        const del = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(data.path)}`,
          {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${data.token}`,
              Accept: "application/vnd.github+json",
              "User-Agent": "sentinel-scanner",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              message: `chore(security): remove ${data.path} via StackShield`,
              sha,
              branch,
            }),
          },
        );
        if (!del.ok) return { ok: false as const, error: `GitHub ${del.status}: ${await del.text()}` };
        return { ok: true as const, branch, sha, commit: (await del.json()).commit?.sha ?? null };
      }

      // redact_line
      const original = atob(String(file.content ?? "").replace(/\n/g, ""));
      const lines = original.split("\n");
      const idx = data.line - 1;
      if (idx < 0 || idx >= lines.length) {
        return { ok: false as const, error: "Line out of range — file changed since scan." };
      }
      lines[idx] = "// REDACTED_BY_SENTINEL — secret removed; rotate at provider";
      const newContent = lines.join("\n");
      const put = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(data.path)}`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${data.token}`,
            Accept: "application/vnd.github+json",
            "User-Agent": "sentinel-scanner",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: `chore(security): redact leaked secret in ${data.path} via StackShield`,
            content: btoa(unescape(encodeURIComponent(newContent))),
            sha,
            branch,
          }),
        },
      );
      if (!put.ok) return { ok: false as const, error: `GitHub ${put.status}: ${await put.text()}` };
      const body: any = await put.json();
      return { ok: true as const, branch, sha, commit: body.commit?.sha ?? null };
    } catch (e: any) {
      return { ok: false as const, error: String(e?.message ?? e) };
    }
  });

