import { createServerFn } from "@tanstack/react-start";
import { withOpLog, logInfo } from "./observability";
import { fetchWithTimeout, TIMEOUT_MS } from "./fetch-timeout";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createIpRateLimitMiddleware,
  createIpFixRateLimitMiddleware,
  IP_SCAN_LIMIT,
  IP_SCAN_WINDOW_SECONDS,
} from "./rate-limit.server";
import { z } from "zod";

export type SupabaseFinding = {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  kind:
    | "rls_disabled"
    | "rls_no_policies"
    | "missing_grants"
    | "anon_pii_exposure"
    | "admin_no_role_gate"
    | "public_storage_bucket";
  schema: string;
  table: string;
  message: string;
  ownerColumn: string | null;
  fixOptions: { id: string; label: string; description: string; sql: string }[];
};

// Uses Supabase Management API (HTTP), not raw TCP (Workers-incompatible).
// accessToken is OPTIONAL: when omitted, the scan uses the user's scoped
// Supabase OAuth connection (short-lived, auto-refreshed, revocable). Pasting a
// personal access token is the legacy path kept during migration.
const ConnInput = z.object({
  accessToken: z
    .string()
    .min(20, "Paste a Supabase personal access token (starts with sbp_)")
    .refine((v) => v.startsWith("sbp_"), {
      message: "Expected a Supabase personal access token starting with sbp_",
    })
    .optional(),
  projectRef: z
    .string()
    .regex(/^[a-z0-9]{20}$/, "Project ref is the 20-char id from your project URL"),
});

/**
 * Prefers the user's scoped OAuth connection over a pasted PAT. Tokens are held
 * in memory for this invocation only and never persisted here.
 */
export async function resolveSupabaseToken(userId: string, pasted?: string): Promise<string> {
  if (pasted) {
    logInfo(
      { event: "audit.scan.credential", endpoint: "scanSupabase", userId },
      { provider: "supabase", source: "pasted_pat", at: new Date().toISOString() },
    );
    return pasted;
  }
  const { getValidAccessToken } = await import("./provider-oauth.server");
  const token = await getValidAccessToken(userId, "supabase");
  if (!token) {
    throw new Error("No Supabase connection found. Connect Supabase with secure sign-in.");
  }
  logInfo(
    { event: "audit.scan.credential", endpoint: "scanSupabase", userId },
    { provider: "supabase", source: "oauth", at: new Date().toISOString() },
  );
  return token;
}

export async function runSql<T = any>(
  accessToken: string,
  projectRef: string,
  query: string,
): Promise<T[]> {
  const r = await fetchWithTimeout(
    `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query }),
    },
    TIMEOUT_MS.supabaseManagement,
    "The Supabase Management API",
  );
  const text = await r.text();
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) {
      throw new Error(
        "Supabase rejected the access token. Create one at https://supabase.com/dashboard/account/tokens and make sure your account owns the project.",
      );
    }
    if (r.status === 404) {
      throw new Error(
        `Project ref "${projectRef}" not found. Copy the 20-char ref from your project URL: app.supabase.com/project/<ref>.`,
      );
    }
    throw new Error(`Supabase API ${r.status}: ${text.slice(0, 400)}`);
  }
  try {
    return JSON.parse(text) as T[];
  } catch {
    return [];
  }
}

// ------- Heuristics -------

const PII_COLUMN_KEYWORDS = [
  "email",
  "phone",
  "phone_number",
  "mobile",
  "ssn",
  "social_security",
  "address",
  "street",
  "postal_code",
  "zip",
  "full_name",
  "first_name",
  "last_name",
  "date_of_birth",
  "dob",
  "birthdate",
  "national_id",
  "passport",
  "card_number",
  "credit_card",
  "iban",
  "bank_account",
  "tax_id",
];

function looksPii(col: string): string | null {
  const c = col.toLowerCase();
  for (const kw of PII_COLUMN_KEYWORDS) {
    if (c === kw || c.includes(kw)) return kw;
  }
  return null;
}

const ADMIN_TABLE_PATTERNS: RegExp[] = [
  /^admin($|_)/i,
  /_settings$/i,
  /^roles$/i,
  /^permissions$/i,
  /^audit_/i,
  /_audit$/i,
  /^feature_flags?$/i,
];

function looksAdminSensitive(table: string): boolean {
  return ADMIN_TABLE_PATTERNS.some((r) => r.test(table));
}

function policyIsUnrestricted(qual: string | null | undefined): boolean {
  if (!qual) return true; // no USING clause => permissive
  const q = qual.replace(/\s+/g, " ").trim().toLowerCase();
  // Common unrestricted forms produced by pg_policies textualization.
  return q === "true" || q === "(true)" || q === "" || q === "1=1" || q === "(1 = 1)";
}

function referencesRoleCheck(text: string | null | undefined): boolean {
  if (!text) return false;
  return /\b(has_role|is_admin|has_permission|current_user_has_role|jwt->>'role')\b/i.test(text);
}

function isDenyAllPolicy(policy: { qual?: string | null; with_check?: string | null }): boolean {
  const isFalse = (value: string | null | undefined) => {
    if (!value) return false;
    const normalized = value.replace(/\s+/g, "").toLowerCase();
    return normalized === "false" || normalized === "(false)";
  };
  return isFalse(policy.qual) && isFalse(policy.with_check);
}

// ------- Scan -------

export const scanSupabase = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpRateLimitMiddleware("ip:scan", IP_SCAN_LIMIT, IP_SCAN_WINDOW_SECONDS),
  ])
  .inputValidator((input) => ConnInput.parse(input))
  .handler(
    withOpLog("scan.supabase", async ({ data, context }) => {
      // Per-user rate limit: 20 scans/hour.
      const { checkRateLimit, SCAN_LIMIT, SCAN_WINDOW_SECONDS, scanLimitMessage } =
        await import("./rate-limit.server");
      const rl = await checkRateLimit(
        context.userId,
        "scan:supabase",
        SCAN_LIMIT,
        SCAN_WINDOW_SECONDS,
      );
      if (!rl.ok) throw new Error(rl.error ?? scanLimitMessage(rl.retryAfterSeconds));

      const accessToken = await resolveSupabaseToken(context.userId, data.accessToken);
      return await scanSupabaseProject(accessToken, { projectRef: data.projectRef });
    }),
  );

/**
 * Shared Supabase project scan — the single source of truth for the dashboard
 * scanner AND the scheduled/MCP worker, so both surfaces report identical
 * findings.
 */
export async function scanSupabaseProject(accessToken: string, data: { projectRef: string }) {
  // Tables + RLS state
  const tables = await runSql<{
    schemaname: string;
    tablename: string;
    rls_enabled: boolean;
  }>(
    accessToken,
    data.projectRef,
    `select n.nspname as schemaname,
              c.relname as tablename,
              c.relrowsecurity as rls_enabled
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where c.relkind = 'r' and n.nspname = 'public'
       order by c.relname`,
  );

  // Full policies (roles, cmd, qual, with_check)
  const policies = await runSql<{
    schemaname: string;
    tablename: string;
    policyname: string;
    permissive: string;
    roles: string; // pg text array as string, e.g. "{anon,authenticated}"
    cmd: string;
    qual: string | null;
    with_check: string | null;
  }>(
    accessToken,
    data.projectRef,
    `select schemaname, tablename, policyname, permissive,
              roles::text as roles, cmd, qual, with_check
       from pg_policies where schemaname = 'public'`,
  );

  const policyCountByTable = new Map<string, number>();
  for (const p of policies) {
    const k = `${p.schemaname}.${p.tablename}`;
    policyCountByTable.set(k, (policyCountByTable.get(k) ?? 0) + 1);
  }

  // Columns for PII heuristic
  const cols = await runSql<{ table_name: string; column_name: string }>(
    accessToken,
    data.projectRef,
    `select table_name, column_name
       from information_schema.columns
       where table_schema = 'public'`,
  );
  const columnsByTable = new Map<string, string[]>();
  for (const c of cols) {
    const arr = columnsByTable.get(c.table_name) ?? [];
    arr.push(c.column_name);
    columnsByTable.set(c.table_name, arr);
  }
  // Owner-column heuristic for buildFixOptions
  const ownerMap = new Map<string, string>();
  for (const c of cols) {
    if (
      ["user_id", "owner_id", "created_by", "profile_id"].includes(c.column_name) &&
      !ownerMap.has(c.table_name)
    ) {
      ownerMap.set(c.table_name, c.column_name);
    }
  }

  // Storage buckets
  let publicBuckets: { id: string; name: string }[] = [];
  try {
    publicBuckets = await runSql<{ id: string; name: string; public: boolean }>(
      accessToken,
      data.projectRef,
      `select id, name, public from storage.buckets where public = true`,
    ).then((rows) =>
      rows.filter((r: any) => r.public).map((r: any) => ({ id: r.id, name: r.name })),
    );
  } catch {
    publicBuckets = [];
  }

  const findings: SupabaseFinding[] = [];
  let idx = 0;
  const nextId = () => `SB-${String(++idx).padStart(3, "0")}`;

  // 1) RLS state
  for (const t of tables) {
    const fq = `${t.schemaname}.${t.tablename}`;
    const policyCount = policyCountByTable.get(fq) ?? 0;
    const owner = ownerMap.get(t.tablename) ?? null;

    if (!t.rls_enabled) {
      findings.push({
        id: nextId(),
        severity: "critical",
        kind: "rls_disabled",
        schema: t.schemaname,
        table: t.tablename,
        ownerColumn: owner,
        message: `Row-Level Security is OFF on ${fq} — anyone with the anon key can read/write every row.`,
        fixOptions: buildFixOptions(t.tablename, owner, "disabled"),
      });
    } else if (policyCount === 0) {
      findings.push({
        id: nextId(),
        severity: "high",
        kind: "rls_no_policies",
        schema: t.schemaname,
        table: t.tablename,
        ownerColumn: owner,
        message: `RLS is enabled on ${fq} but no policies exist — every request will be denied.`,
        fixOptions: buildFixOptions(t.tablename, owner, "no_policies"),
      });
    }
  }

  // 2) Anon SELECT on PII columns
  for (const p of policies) {
    const rolesLower = p.roles.toLowerCase();
    const isAnon = /\banon\b/.test(rolesLower) || /\bpublic\b/.test(rolesLower);
    if (!isAnon) continue;
    const cmd = (p.cmd || "").toUpperCase();
    if (cmd !== "SELECT" && cmd !== "ALL") continue;
    if (!policyIsUnrestricted(p.qual)) continue;

    const tableCols = columnsByTable.get(p.tablename) ?? [];
    const hits = tableCols.map((c) => ({ col: c, kw: looksPii(c) })).filter((h) => h.kw);
    if (hits.length === 0) continue;

    findings.push({
      id: nextId(),
      severity: "critical",
      kind: "anon_pii_exposure",
      schema: p.schemaname,
      table: p.tablename,
      ownerColumn: null,
      message: `Anon-readable policy "${p.policyname}" on ${p.schemaname}.${p.tablename} exposes PII-shaped columns to the public API: ${hits.map((h) => h.col).join(", ")}.`,
      fixOptions: [
        {
          id: "drop_anon_policy",
          label: `Drop policy "${p.policyname}"`,
          description:
            "Removes the anon-facing SELECT policy so PII columns stop leaking. Add a scoped policy (owner-only or authenticated) afterwards.",
          sql: `DROP POLICY IF EXISTS "${p.policyname}" ON ${p.schemaname}."${p.tablename}";`,
        },
      ],
    });
  }

  // 3) Missing has_role() gate on admin-sensitive tables
  const adminTables = tables.filter((t) => looksAdminSensitive(t.tablename));
  for (const t of adminTables) {
    const ps = policies.filter((p) => p.tablename === t.tablename && p.schemaname === t.schemaname);
    if (ps.length === 0) continue; // covered by rls_no_policies
    const authenticatedPolicies = ps.filter((p) => /\bauthenticated\b/i.test(p.roles));
    if (authenticatedPolicies.length === 0) continue;
    if (authenticatedPolicies.every((p) => isDenyAllPolicy(p))) continue;
    const anyRoleChecked = authenticatedPolicies.some(
      (p) => referencesRoleCheck(p.qual) || referencesRoleCheck(p.with_check),
    );
    if (anyRoleChecked) continue;

    findings.push({
      id: nextId(),
      severity: "high",
      kind: "admin_no_role_gate",
      schema: t.schemaname,
      table: t.tablename,
      ownerColumn: null,
      message: `${t.schemaname}.${t.tablename} looks admin-sensitive but none of its authenticated-role policies call has_role() (or a similar role-gating function). Any signed-in user may pass RLS.`,
      fixOptions: [
        {
          id: "advisory",
          label: "Review policies manually",
          description:
            "This finding is advisory — auto-generated admin policies vary. Rewrite each authenticated policy to require public.has_role(auth.uid(), 'admin'), then re-scan.",
          sql: `-- Example rewrite (adapt per policy):\n-- DROP POLICY IF EXISTS "<policy_name>" ON ${t.schemaname}."${t.tablename}";\n-- CREATE POLICY "<policy_name>" ON ${t.schemaname}."${t.tablename}"\n--   FOR ALL TO authenticated\n--   USING (public.has_role(auth.uid(), 'admin'))\n--   WITH CHECK (public.has_role(auth.uid(), 'admin'));`,
        },
      ],
    });
  }

  // 4) Public storage buckets
  for (const b of publicBuckets) {
    findings.push({
      id: nextId(),
      severity: "high",
      kind: "public_storage_bucket",
      schema: "storage",
      table: b.id,
      ownerColumn: null,
      message: `Storage bucket "${b.name}" (id: ${b.id}) is public — every object URL is world-readable.`,
      fixOptions: [
        {
          id: "make_private",
          label: "Make bucket private",
          description:
            "Flips the bucket to public=false. Existing signed URLs continue to work; unsigned public URLs stop resolving. Add storage.objects RLS policies to control per-user access.",
          sql: `UPDATE storage.buckets SET public = false WHERE id = '${b.id.replace(/'/g, "''")}';`,
        },
      ],
    });
  }

  return {
    findings: findings.map((f) => ({ ...f, rule: f.kind })),
    scannedTables: tables.length,
  };
}

function buildFixOptions(
  table: string,
  owner: string | null,
  kind: "disabled" | "no_policies",
): SupabaseFinding["fixOptions"] {
  const t = `public."${table}"`;
  const enableRls = `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`;
  const prefix = kind === "disabled" ? `${enableRls}\n` : "";
  const policyName = `stackshield_lockdown_${table.replace(/[^a-zA-Z0-9_]+/g, "_")}`;

  const lockdown = {
    id: "lockdown",
    label: "Lockdown (deny all)",
    description:
      "Enable RLS and add an explicit restrictive deny policy. Reads/writes are blocked until you add policies.",
    sql: `${prefix}DROP POLICY IF EXISTS "${policyName}" ON ${t};
CREATE POLICY "${policyName}" ON ${t} AS RESTRICTIVE FOR ALL TO public USING (false) WITH CHECK (false);`,
  };

  const grants = `GRANT SELECT, INSERT, UPDATE, DELETE ON ${t} TO authenticated;\nGRANT ALL ON ${t} TO service_role;`;

  // Drop-if-exists guards prevent Postgres 42710 when re-applying after RLS
  // was toggled off and back on without dropping old policies.
  const owners = owner
    ? {
        id: "owner",
        label: `Owner-only (auth.uid() = ${owner})`,
        description: `Adds 4 policies scoped to ${owner}. Existing policies with the same name are dropped first so re-applying is safe.`,
        sql: `${prefix}${grants}
DROP POLICY IF EXISTS "owner_select_${table}" ON ${t};
DROP POLICY IF EXISTS "owner_insert_${table}" ON ${t};
DROP POLICY IF EXISTS "owner_update_${table}" ON ${t};
DROP POLICY IF EXISTS "owner_delete_${table}" ON ${t};
CREATE POLICY "owner_select_${table}" ON ${t} FOR SELECT TO authenticated USING (auth.uid() = ${owner});
CREATE POLICY "owner_insert_${table}" ON ${t} FOR INSERT TO authenticated WITH CHECK (auth.uid() = ${owner});
CREATE POLICY "owner_update_${table}" ON ${t} FOR UPDATE TO authenticated USING (auth.uid() = ${owner}) WITH CHECK (auth.uid() = ${owner});
CREATE POLICY "owner_delete_${table}" ON ${t} FOR DELETE TO authenticated USING (auth.uid() = ${owner});`,
      }
    : null;

  const publicRead = {
    id: "public_read",
    label: "Public read-only",
    description:
      "Anyone can read, nobody can write. Use for reference data only. Existing same-name policy is dropped first.",
    sql: `${prefix}GRANT SELECT ON ${t} TO anon, authenticated;
GRANT ALL ON ${t} TO service_role;
DROP POLICY IF EXISTS "public_read_${table}" ON ${t};
CREATE POLICY "public_read_${table}" ON ${t} FOR SELECT TO anon, authenticated USING (true);`,
  };

  return owners ? [lockdown, owners, publicRead] : [lockdown, publicRead];
}

const ApplyInput = z.object({
  accessToken: z.string().min(20).optional(),
  projectRef: z.string().regex(/^[a-z0-9]{20}$/),
  findingId: z.string().min(1).max(120),
  fixOptionId: z.string().min(1).max(120),
});

function friendlyPgError(raw: string): string {
  // Postgres 42710: duplicate_object — policy already exists.
  if (/42710/.test(raw) || /already exists/i.test(raw)) {
    const m = raw.match(/policy "([^"]+)"/i);
    const name = m?.[1];
    return name
      ? `A policy named "${name}" already exists on this table. Drop it first (DROP POLICY "${name}" ON …) or pick a different fix strategy, then retry.`
      : `That policy already exists on the table. Drop the existing policy first or pick a different fix strategy, then retry.`;
  }
  return raw;
}

type ApplySupabaseFixResult =
  | { ok: true; plan: string; limit: number; used: number; remaining: number }
  | {
      ok: false;
      error: string;
      plan?: string;
      limit?: number;
      used?: number;
      reason?: string;
    };

export const applySupabaseFix = createServerFn({ method: "POST" })
  .middleware([
    requireSupabaseAuth,
    createIpFixRateLimitMiddleware(), // separate bucket: fixes must not drain scan slots
  ])
  .inputValidator((input) => ApplyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { runWithAiFix, aiFixDeniedMessage } = await import("./ai-fix-quota.functions");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // SECURITY (fixes scan finding H2): the executed SQL is resolved
    // server-side from the caller's latest saved scan — the same pattern as
    // applyMcpFix. Client-supplied SQL is never executed, so the "apply this
    // fix" surface can no longer be driven to run arbitrary SQL.
    const { data: saved } = await (supabaseAdmin as any)
      .from("scan_results")
      .select("findings")
      .eq("user_id", context.userId)
      .eq("provider", "supabase")
      .eq("project_ref", data.projectRef)
      .order("scanned_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const storedFinding = ((saved?.findings as any[]) ?? []).find(
      (item: any) => item?.id === data.findingId,
    );
    if (!storedFinding) {
      return {
        ok: false as const,
        error:
          "That finding is no longer in your latest scan. Re-run the scan and approve the fix again.",
      };
    }
    const option = (storedFinding.fixOptions ?? []).find(
      (item: any) => item?.id === data.fixOptionId,
    );
    if (!option || typeof option.sql !== "string" || !option.sql.trim()) {
      return {
        ok: false as const,
        error: "This strategy is advisory and requires manual policy review; no SQL was applied.",
        reason: "manual_review",
      };
    }
    const sql = option.sql;

    // The reservation is refunded automatically if runSql throws or times out.
    return runWithAiFix<ApplySupabaseFixResult>(context, "fix.supabase", {
      onDenied: (d) => ({
        ok: false as const,
        error: aiFixDeniedMessage(d),
        plan: d.plan,
        limit: d.limit,
        used: d.used,
        reason: d.reason,
      }),
      onError: (e: any) => ({
        ok: false as const,
        error: friendlyPgError(String(e?.message ?? e)),
      }),
      isFailure: (r) => !r.ok,
      run: async (gate) => {
        const accessToken = await resolveSupabaseToken(context.userId, data.accessToken);
        await runSql(accessToken, data.projectRef, sql);
        return {
          ok: true as const,
          plan: gate.plan,
          limit: gate.limit,
          used: gate.used,
          remaining: gate.remaining,
        };
      },
    });
  });
