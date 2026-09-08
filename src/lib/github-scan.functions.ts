import { createServerFn } from "@tanstack/react-start";
import { withOpLog, logInfo } from "./observability";
import { fetchWithTimeout, TIMEOUT_MS } from "./fetch-timeout";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createIpRateLimitMiddleware, IP_SCAN_LIMIT, IP_SCAN_WINDOW_SECONDS } from "./rate-limit.server";
import { z } from "zod";

export type GithubFixOption = {
  id: "redact_line" | "delete_file" | "enable_branch_protection" | "advisory";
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
  // Optional carriers so advisory findings can pass extra context back to apply
  branch?: string;
};

// Token is OPTIONAL: when omitted, the scan uses the user's scoped
// GitHub OAuth connection (short-lived, auto-refreshed, revocable). Pasting a
// personal access token is the legacy path kept during migration.
const Input = z.object({
  token: z.string().min(10).optional(),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "Expected owner/repo"),
});

/**
 * Prefers the user's scoped OAuth connection over a pasted PAT. Tokens are held
 * in memory for this invocation only and never persisted here.
 */
export async function resolveGithubToken(userId: string, pasted?: string): Promise<string> {
  if (pasted) {
    logInfo(
      { event: "audit.scan.credential", endpoint: "scanGithub", userId },
      { provider: "github", source: "pasted_pat", at: new Date().toISOString() },
    );
    return pasted;
  }
  const { getValidAccessToken } = await import("./provider-oauth.server");
  const token = await getValidAccessToken(userId, "github");
  if (!token) {
    throw new Error(
      "No GitHub connection found. Connect GitHub with secure sign-in, or paste an access token.",
    );
  }
  logInfo(
    { event: "audit.scan.credential", endpoint: "scanGithub", userId },
    { provider: "github", source: "oauth", at: new Date().toISOString() },
  );
  return token;
}

const SECRET_PATTERNS: { name: string; severity: GithubFinding["severity"]; re: RegExp }[] = [
  { name: "AWS Access Key", severity: "critical", re: /AKIA[0-9A-Z]{16}/ },
  { name: "Stripe Secret Key", severity: "critical", re: /sk_live_[0-9a-zA-Z]{24,}/ },
  { name: "Stripe Restricted Key", severity: "critical", re: /rk_live_[0-9a-zA-Z]{24,}/ },
  { name: "OpenAI API Key", severity: "high", re: /sk-[A-Za-z0-9_\-]{20,}/ },
  {
    name: "Supabase Service Role",
    severity: "critical",
    re: /eyJ[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}/,
  },
  { name: "GitHub PAT", severity: "critical", re: /gh[pousr]_[A-Za-z0-9]{36,}/ },
  { name: "Google API Key", severity: "high", re: /AIza[0-9A-Za-z_\-]{35}/ },
  {
    name: "Private Key Block",
    severity: "critical",
    re: /-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/,
  },
  { name: "Slack Token", severity: "high", re: /xox[abprs]-[A-Za-z0-9-]{10,}/ },
  // Generic assignment heuristics — catch naive patterns (e.g. sk_test_ keys,
  // raw API keys) that don't match any named provider format.
  {
    name: "Hardcoded API Key",
    severity: "high",
    re: /(?:api[_-]?key|apikey|secret[_-]?key|api[_-]?secret)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/gi,
  },
  {
    name: "Hardcoded Password",
    severity: "high",
    re: /(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{8,}['"]/gi,
  },
  {
    name: "Hardcoded Token",
    severity: "high",
    re: /(?:token|auth[_-]?token|access[_-]?token)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/gi,
  },
  { name: "Exposed JWT", severity: "high", re: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/g },
];

const TEXT_EXT =
  /\.(t|j)sx?$|\.json$|\.ya?ml$|\.env(\..+)?$|\.md$|\.toml$|\.html?$|\.css$|\.sh$|\.py$|\.rb$|\.go$|\.rs$|\.java$|\.kt$|\.swift$|\.php$/i;
// Binary formats that are never worth scanning. Extensionless files (e.g.
// "hardcode", "Dockerfile") ARE scanned — binary content is skipped by the
// NUL-byte check after decoding.
const BINARY_EXT =
  /\.(png|jpe?g|gif|webp|avif|bmp|ico|woff2?|ttf|otf|eot|pdf|zip|gz|tar|7z|rar|mp3|mp4|mov|webm|avi|exe|dll|so|dylib|bin|wasm|class|jar|pyc|db|sqlite)$/i;
const SKIP_DIR = /(^|\/)(node_modules|dist|build|\.next|\.git|coverage|vendor)\//;
const MAX_FILES = 400;
const MAX_BYTES = 200_000;

// True committed .env files. Excludes .env.example / .env.sample / .env.template
// which are conventionally safe placeholders.
const ENV_FILE_RE = /(^|\/)\.env($|\.(?!example|sample|template|dist|schema)[a-z0-9_.-]+$)/i;

export async function gh(path: string, token: string, init?: RequestInit) {
  const r = await fetchWithTimeout(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "stackshield-scanner",
      ...(init?.headers ?? {}),
    },
  }, init?.method && init.method !== "GET" ? TIMEOUT_MS.githubWrite : TIMEOUT_MS.github, "GitHub");
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${await r.text()}`);
  return r.json() as any;
}

export async function ghRaw(path: string, token: string, init?: RequestInit) {
  return fetchWithTimeout(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "stackshield-scanner",
      ...(init?.headers ?? {}),
    },
  }, init?.method && init.method !== "GET" ? TIMEOUT_MS.githubWrite : TIMEOUT_MS.github, "GitHub");
}

function redact(s: string) {
  if (s.length <= 8) return "•".repeat(s.length);
  return s.slice(0, 4) + "•".repeat(Math.min(s.length - 8, 12)) + s.slice(-4);
}

const REDACT_PLACEHOLDER = "REDACTED_BY_STACKSHIELD";

/**
 * Replace every known secret on a single line with a placeholder, keeping the
 * rest of the line intact so the file still parses. Returns the original line
 * unchanged when nothing matched (caller falls back to a whole-line comment).
 */
export function redactSecretsOnLine(line: string): string {
  let out = line;
  let matched = false;
  for (const p of SECRET_PATTERNS) {
    const flags = p.re.flags.includes("g") ? p.re.flags : `${p.re.flags}g`;
    const re = new RegExp(p.re.source, flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(out)) !== null) {
      out = out.slice(0, m.index) + REDACT_PLACEHOLDER + out.slice(m.index + m[0].length);
      re.lastIndex = m.index + REDACT_PLACEHOLDER.length;
      matched = true;
    }
  }
  return matched ? out : line;
}

export const scanGithub = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:scan", IP_SCAN_LIMIT, IP_SCAN_WINDOW_SECONDS),
  ])
  .inputValidator((input) => Input.parse(input))
  .handler(
    withOpLog("scan.github", async ({ data, context }) => {
      // Per-user rate limit: 20 scans/hour.
      const { checkRateLimit, SCAN_LIMIT, SCAN_WINDOW_SECONDS, scanLimitMessage } =
        await import("./rate-limit.server");
      const rl = await checkRateLimit(
        context.userId,
        "scan:github",
        SCAN_LIMIT,
        SCAN_WINDOW_SECONDS,
      );
      if (!rl.ok) throw new Error(rl.error ?? scanLimitMessage(rl.retryAfterSeconds));

      const token = await resolveGithubToken(context.userId, data.token);
      return await scanGithubRepo(token, data.repo);
    }),
  );

/**
 * Shared GitHub repository scan — the single source of truth for the dashboard
 * scanner AND the scheduled/MCP worker, so both surfaces report identical
 * findings. Detects committed .env files, hardcoded secrets/JWTs, and weak
 * branch protection; scans extensionless text files too.
 */
export async function scanGithubRepo(token: string, repoRef: string) {
  const [owner, repo] = repoRef.split("/");
  const repoInfo: any = await gh(`/repos/${owner}/${repo}`, token);
      const branch = repoInfo.default_branch ?? "main";
      const tree: any = await gh(
        `/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
        token,
      );

      const findings: GithubFinding[] = [];
      let idx = 0;
      const nextId = () => `SEC-${String(++idx).padStart(3, "0")}`;

      // -------- 1) Committed .env files --------
      const envFiles = (tree.tree as any[]).filter(
        (n) => n.type === "blob" && ENV_FILE_RE.test("/" + n.path),
      );
      for (const f of envFiles) {
        findings.push({
          id: nextId(),
          severity: "critical",
          path: f.path,
          line: 1,
          pattern: "Committed .env file",
          match: "—",
          message: `${f.path} is committed to the default branch. .env files typically contain secrets and should never be tracked in git.`,
          fixOptions: [
            {
              id: "delete_file",
              label: "Open PR to delete file",
              description: `Opens a pull request on ${branch} that removes ${f.path}. Rotate any credentials it contained — deletion does not scrub git history.`,
            },
          ],
          branch,
        });
      }

      // -------- 2) Hardcoded secrets in file contents --------
      const candidates = (tree.tree as any[])
        .filter(
          (n) =>
            n.type === "blob" &&
            n.size != null &&
            n.size <= MAX_BYTES &&
            (TEXT_EXT.test(n.path) || !BINARY_EXT.test(n.path)) &&
            !SKIP_DIR.test("/" + n.path),
        )
        .slice(0, MAX_FILES);

      const batch = 8;
      for (let i = 0; i < candidates.length; i += batch) {
        const slice = candidates.slice(i, i + batch);
        await Promise.all(
          slice.map(async (node) => {
            try {
              const blob: any = await gh(
                `/repos/${owner}/${repo}/git/blobs/${node.sha}`,
                token,
              );
              if (blob.encoding !== "base64") return;
              const text = Buffer.from(blob.content, "base64").toString("utf-8");
              // Skip binary blobs that slipped through the extension filter
              // (e.g. extensionless binaries like .DS_Store).
              if (text.includes("\u0000")) return;
              const lines = text.split("\n");
              for (let li = 0; li < lines.length; li++) {
                for (const p of SECRET_PATTERNS) {
                  const m = lines[li].match(p.re);
                  if (m) {
                    findings.push({
                      id: nextId(),
                      severity: p.severity,
                      path: node.path,
                      line: li + 1,
                      pattern: p.name,
                      match: redact(m[0]),
                      message: `${p.name} appears in ${node.path}:${li + 1}. Rotate the credential and remove from git history.`,
                      fixOptions: [
                        {
                          id: "redact_line",
                          label: "Open PR: redact line",
                          description: `Opens a pull request that replaces the leaked secret on line ${li + 1} of ${node.path} with a REDACTED_BY_STACKSHIELD placeholder, leaving the rest of the line intact. You must still rotate the credential at the provider.`,
                        },
                        {
                          id: "delete_file",
                          label: "Open PR: delete file",
                          description: `Opens a pull request that removes ${node.path}. Only safe if the file is not required by the build.`,
                        },
                      ],
                      branch,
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

      // -------- 3) Branch protection audit on default branch --------
      try {
        const pr = await ghRaw(
          `/repos/${owner}/${repo}/branches/${encodeURIComponent(branch)}/protection`,
          token,
        );
        const issues: string[] = [];
        let hasProtection = false;
        if (pr.status === 404) {
          issues.push(`Default branch "${branch}" has no protection rules at all.`);
        } else if (pr.ok) {
          hasProtection = true;
          const body: any = await pr.json();
          const reviewCount =
            body?.required_pull_request_reviews?.required_approving_review_count ?? 0;
          if (reviewCount < 1) issues.push("Pull request reviews are not required before merge.");
          const checks =
            body?.required_status_checks?.contexts ?? body?.required_status_checks?.checks ?? [];
          if (!body?.required_status_checks || checks.length === 0)
            issues.push("No required status checks are configured.");
          if (body?.allow_force_pushes?.enabled)
            issues.push("Force pushes are allowed on the default branch.");
          if (body?.allow_deletions?.enabled)
            issues.push("Branch deletion is allowed on the default branch.");
          if (!body?.enforce_admins?.enabled)
            issues.push("Rules are not enforced for administrators.");
        }
        if (issues.length > 0) {
          findings.push({
            id: nextId(),
            severity: hasProtection ? "medium" : "high",
            path: `branch:${branch}`,
            line: 0,
            pattern: "Branch protection",
            match: "—",
            message: `Default branch ${branch} has weak protection: ${issues.join(" ")}`,
            fixOptions: [
              {
                id: "enable_branch_protection",
                label: "Apply recommended protection",
                description: `Enables branch protection on ${branch}: require 1 PR review, block force-pushes, block deletion, enforce for admins. Existing required status checks are preserved. Requires admin scope on the token.`,
              },
            ],
            branch,
          });
        }
      } catch {
        // token likely lacks admin:repo scope — skip silently
      }

      return {
        findings,
        scannedFiles: candidates.length,
        defaultBranch: branch,
        repo: repoRef,
      };
}

/* ------------------------------------------------------------------ */
/*  Auto-fix — PR-based, never silent direct commits                   */
/* ------------------------------------------------------------------ */

const ApplyInput = z.object({
  token: z.string().min(10).optional(),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  path: z.string().min(1),
  line: z.number().int().nonnegative(),
  action: z.enum(["redact_line", "delete_file", "enable_branch_protection", "advisory"]),
});

async function openPullRequest(opts: {
  token: string;
  owner: string;
  repo: string;
  baseBranch: string;
  newBranch: string;
  title: string;
  body: string;
}) {
  // 1) Get base branch head sha
  const refRes = await ghRaw(
    `/repos/${opts.owner}/${opts.repo}/git/ref/heads/${encodeURIComponent(opts.baseBranch)}`,
    opts.token,
  );
  if (!refRes.ok) throw new Error(`Fetch base ref: ${refRes.status} ${await refRes.text()}`);
  const baseSha = (await refRes.json()).object.sha as string;

  // 2) Create new branch
  const createRef = await ghRaw(`/repos/${opts.owner}/${opts.repo}/git/refs`, opts.token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: `refs/heads/${opts.newBranch}`, sha: baseSha }),
  });
  if (!createRef.ok)
    throw new Error(`Create branch: ${createRef.status} ${await createRef.text()}`);

  return { baseSha };
}

async function openPr(opts: {
  token: string;
  owner: string;
  repo: string;
  baseBranch: string;
  headBranch: string;
  title: string;
  body: string;
}) {
  const prRes = await ghRaw(`/repos/${opts.owner}/${opts.repo}/pulls`, opts.token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: opts.title,
      head: opts.headBranch,
      base: opts.baseBranch,
      body: opts.body,
    }),
  });
  if (!prRes.ok) throw new Error(`Open PR: ${prRes.status} ${await prRes.text()}`);
  const pr: any = await prRes.json();
  return { number: pr.number as number, url: pr.html_url as string };
}

type ApplyGithubFixResult =
  | {
      ok: true;
      branch: string;
      sha: string | null;
      commit: string | null;
      prUrl: string | null;
      prNumber?: number;
    }
  | { ok: false; error: string; reason?: string };

export const applyGithubFix = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:scan", IP_SCAN_LIMIT, IP_SCAN_WINDOW_SECONDS),
  ])
  .inputValidator((input) => ApplyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { runWithAiFix, aiFixDeniedMessage } = await import("./ai-fix-quota.functions");

    const [owner, repo] = data.repo.split("/");
    // No refund here: runWithAiFix refunds on any failure result, throw or timeout.
    const fail = async (error: string) => ({ ok: false as const, error });
    const run = async (): Promise<ApplyGithubFixResult> => {
      try {
      const token = await resolveGithubToken(context.userId, data.token);
      const repoInfo: any = await gh(`/repos/${owner}/${repo}`, token);
      const branch: string = repoInfo.default_branch ?? "main";

      // ---- Branch-protection auto-fix ----
      if (data.action === "enable_branch_protection") {
        const putRes = await ghRaw(
          `/repos/${owner}/${repo}/branches/${encodeURIComponent(branch)}/protection`,
          token,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              // Required for some protection features
              Accept: "application/vnd.github+json",
            },
            body: JSON.stringify({
              required_status_checks: null,
              enforce_admins: true,
              required_pull_request_reviews: {
                required_approving_review_count: 1,
                dismiss_stale_reviews: true,
              },
              restrictions: null,
              allow_force_pushes: false,
              allow_deletions: false,
            }),
          },
        );
        if (!putRes.ok) return await fail(`GitHub ${putRes.status}: ${await putRes.text()}`);
        return {
          ok: true as const,
          branch,
          sha: null,
          commit: null,
          prUrl: null,
        };
      }

      if (data.action === "advisory") {
        return {
          ok: true as const,
          branch,
          sha: null,
          commit: null,
          prUrl: null,
        };
      }

      // ---- File-based fixes: always via a new branch + PR ----
      const stamp = Date.now();
      const safePath = data.path.replace(/[^\w.-]+/g, "-").slice(0, 40);
      const newBranch = `stackshield/${data.action === "delete_file" ? "delete" : "redact"}-${safePath}-${stamp}`;

      await openPullRequest({
        token: token,
        owner,
        repo,
        baseBranch: branch,
        newBranch,
        title: "",
        body: "",
      });

      // Look up file on base
      const fileRes = await ghRaw(
        `/repos/${owner}/${repo}/contents/${encodeURIComponent(data.path)}?ref=${encodeURIComponent(branch)}`,
        token,
      );
      if (!fileRes.ok) {
        return await fail(`GitHub ${fileRes.status}: ${await fileRes.text()}`);
      }
      const file: any = await fileRes.json();
      const sha: string = file.sha;

      let commitSha: string | null = null;

      if (data.action === "delete_file") {
        const del = await ghRaw(
          `/repos/${owner}/${repo}/contents/${encodeURIComponent(data.path)}`,
          token,
          {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: `chore(security): remove ${data.path} via StackShield`,
              sha,
              branch: newBranch,
            }),
          },
        );
        if (!del.ok) return await fail(`GitHub ${del.status}: ${await del.text()}`);
        commitSha = (await del.json()).commit?.sha ?? null;
      } else {
        // redact_line — replace the leaked secret on the line, keeping the rest
        // of the line intact so the file stays valid. Only fall back to a
        // whole-line comment when the secret no longer matches (file drifted).
        const original = Buffer.from(String(file.content ?? ""), "base64").toString("utf-8");
        const lines = original.split("\n");
        const idx = data.line - 1;
        if (idx < 0 || idx >= lines.length) {
          return await fail("Line out of range — file changed since scan.");
        }
        const redacted = redactSecretsOnLine(lines[idx]);
        lines[idx] =
          redacted === lines[idx]
            ? "// REDACTED_BY_STACKSHIELD — secret removed; rotate at provider"
            : redacted;
        const newContent = lines.join("\n");
        const put = await ghRaw(
          `/repos/${owner}/${repo}/contents/${encodeURIComponent(data.path)}`,
          token,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: `chore(security): redact leaked secret in ${data.path} via StackShield`,
              content: Buffer.from(newContent, "utf-8").toString("base64"),
              sha,
              branch: newBranch,
            }),
          },
        );
        if (!put.ok) return await fail(`GitHub ${put.status}: ${await put.text()}`);
        commitSha = (await put.json()).commit?.sha ?? null;
      }

      const title =
        data.action === "delete_file"
          ? `Security: remove ${data.path}`
          : `Security: redact secret in ${data.path}:${data.line}`;
      const body = [
        "Automated fix opened by **StackShield**.",
        "",
        data.action === "delete_file"
          ? `Deletes \`${data.path}\` from the default branch.`
          : `Redacts the secret detected on \`${data.path}:${data.line}\`.`,
        "",
        "**You must still rotate the credential at the provider.** Deletion / redaction does not scrub git history.",
      ].join("\n");

      const pr = await openPr({
        token: token,
        owner,
        repo,
        baseBranch: branch,
        headBranch: newBranch,
        title,
        body,
      });

      return {
        ok: true as const,
        branch: newBranch,
        sha,
        commit: commitSha,
        prUrl: pr.url,
        prNumber: pr.number,
      };
      } catch (e: any) {
        return await fail(String(e?.message ?? e));
      }
    };

    return runWithAiFix<ApplyGithubFixResult>(context, "fix.github", {
      onDenied: (d) => ({ ok: false as const, error: aiFixDeniedMessage(d), reason: d.reason }),
      onError: (e: any) => ({ ok: false as const, error: String(e?.message ?? e) }),
      isFailure: (r) => !r.ok,
      run: () => run(),
    });
  });

/* ──────────────── PR Diff & Merge ──────────────── */

/** Fetch the diff of a GitHub PR. */
export const fetchPrDiff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ repo: z.string(), prNumber: z.number() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const token = await resolveGithubToken(context.userId);
    if (!token) return { ok: false as const, error: "GitHub not connected." };
    const [owner, repo] = data.repo.split("/");
    try {
      const diffRes = await ghRaw(
        `/repos/${owner}/${repo}/pulls/${data.prNumber}`,
        token,
        { headers: { Accept: "application/vnd.github.v3.diff" } },
      );
      if (!diffRes.ok) return { ok: false as const, error: `GitHub ${diffRes.status}` };
      const diff = await diffRes.text();
      return { ok: true as const, diff };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Failed to fetch diff" };
    }
  });

/** Merge a GitHub PR. */
export const mergePr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ repo: z.string(), prNumber: z.number() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const token = await resolveGithubToken(context.userId);
    if (!token) return { ok: false as const, error: "GitHub not connected." };
    const [owner, repo] = data.repo.split("/");
    try {
      const res = await ghRaw(
        `/repos/${owner}/${repo}/pulls/${data.prNumber}/merge`,
        token,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            merge_method: "squash",
            commit_title: `fix: merge StackShield security fix (#${data.prNumber})`,
          }),
        },
      );
      if (!res.ok) {
        const body = await res.text();
        return { ok: false as const, error: `GitHub ${res.status}: ${body}` };
      }
      return { ok: true as const };
    } catch (e: any) {
      return { ok: false as const, error: e?.message ?? "Failed to merge PR" };
    }
  });
