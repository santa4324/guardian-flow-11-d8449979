import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type VercelFinding = {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  envKey: string;
  targets: string[];
  message: string;
  recommendation: string;
};

const Input = z.object({
  token: z.string().min(10),
  projectId: z.string().min(1),
  teamId: z.string().optional(),
});

// Names that look like secrets even if exposed as public
const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|PRIVATE|API_KEY|SERVICE_ROLE)/i;
const PUBLIC_PREFIX = /^(NEXT_PUBLIC_|VITE_|PUBLIC_|REACT_APP_)/;

export const scanVercel = createServerFn({ method: "POST" })
  .inputValidator((input) => Input.parse(input))
  .handler(async ({ data }) => {
    const qs = data.teamId ? `?teamId=${encodeURIComponent(data.teamId)}` : "";
    const url = `https://api.vercel.com/v9/projects/${encodeURIComponent(data.projectId)}/env${qs}`;
    const r = await fetch(url, {
      headers: { Authorization: `Bearer ${data.token}` },
    });
    if (!r.ok) {
      throw new Error(`Vercel ${r.status}: ${await r.text()}`);
    }
    const body: any = await r.json();
    const envs: any[] = body.envs ?? body ?? [];

    const findings: VercelFinding[] = [];
    let idx = 0;
    for (const e of envs) {
      const key: string = e.key ?? "";
      const targets: string[] = e.target ?? [];
      if (PUBLIC_PREFIX.test(key) && SECRET_NAME.test(key)) {
        idx++;
        findings.push({
          id: `VRC-${String(idx).padStart(3, "0")}`,
          severity: "critical",
          envKey: key,
          targets,
          message: `${key} is exposed to the browser bundle (public prefix) AND looks like a secret.`,
          recommendation: `Rename without the public prefix and move to a server-side function. Then rotate the original credential.`,
        });
      } else if (
        SECRET_NAME.test(key) &&
        targets.includes("preview") &&
        targets.includes("production")
      ) {
        idx++;
        findings.push({
          id: `VRC-${String(idx).padStart(3, "0")}`,
          severity: "medium",
          envKey: key,
          targets,
          message: `${key} shares the same value across preview and production environments.`,
          recommendation: `Use a separate, lower-privilege credential for preview deployments.`,
        });
      }
    }

    return { findings, scannedEnvs: envs.length, projectId: data.projectId };
  });
