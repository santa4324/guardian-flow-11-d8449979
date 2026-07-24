import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export type SupabaseFinding = {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  kind: "rls_disabled" | "rls_no_policies" | "missing_grants";
  schema: string;
  table: string;
  message: string;
  ownerColumn: string | null;
  fixOptions: { id: string; label: string; description: string; sql: string }[];
};

// We use Supabase's Management API (HTTP) instead of the postgres library because
// porsager/postgres needs raw TCP semantics that Cloudflare Workers' node:net shim
// can't provide reliably — the worker crashes and the RPC returns undefined.
//
// Management API: https://api.supabase.com/v1/projects/{ref}/database/query
// Auth: Bearer <Supabase Personal Access Token>  (sbp_...)
const ConnInput = z.object({
  accessToken: z
    .string()
    .min(20, "Paste a Supabase personal access token (starts with sbp_)")
    .refine((v) => v.startsWith("sbp_"), {
      message: "Expected a Supabase personal access token starting with sbp_",
    }),
  projectRef: z
    .string()
    .regex(/^[a-z0-9]{20}$/, "Project ref is the 20-char id from your project URL"),
});

async function runSql<T = any>(
  accessToken: string,
  projectRef: string,
  query: string,
): Promise<T[]> {
  const r = await fetch(
    `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query }),
    },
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

export const scanSupabase = createServerFn({ method: "POST" })
  .inputValidator((input) => ConnInput.parse(input))
  .handler(async ({ data }) => {
    const tables = await runSql<{
      schemaname: string;
      tablename: string;
      rls_enabled: boolean;
    }>(
      data.accessToken,
      data.projectRef,
      `select n.nspname as schemaname,
              c.relname as tablename,
              c.relrowsecurity as rls_enabled
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where c.relkind = 'r' and n.nspname = 'public'
       order by c.relname`,
    );

    const policies = await runSql<{
      schemaname: string;
      tablename: string;
      cnt: number;
    }>(
      data.accessToken,
      data.projectRef,
      `select schemaname, tablename, count(*)::int as cnt
       from pg_policies where schemaname = 'public'
       group by schemaname, tablename`,
    );
    const policyMap = new Map(
      policies.map((p) => [`${p.schemaname}.${p.tablename}`, p.cnt]),
    );

    const ownerCols = await runSql<{
      table_name: string;
      column_name: string;
    }>(
      data.accessToken,
      data.projectRef,
      `select table_name, column_name
       from information_schema.columns
       where table_schema = 'public'
         and column_name in ('user_id','owner_id','created_by','profile_id')`,
    );
    const ownerMap = new Map<string, string>();
    for (const c of ownerCols) {
      if (!ownerMap.has(c.table_name)) ownerMap.set(c.table_name, c.column_name);
    }

    const findings: SupabaseFinding[] = [];
    let idx = 0;
    for (const t of tables) {
      const fq = `${t.schemaname}.${t.tablename}`;
      const policyCount = policyMap.get(fq) ?? 0;
      const owner = ownerMap.get(t.tablename) ?? null;

      if (!t.rls_enabled) {
        idx++;
        findings.push({
          id: `RLS-${String(idx).padStart(3, "0")}`,
          severity: "critical",
          kind: "rls_disabled",
          schema: t.schemaname,
          table: t.tablename,
          ownerColumn: owner,
          message: `Row-Level Security is OFF on ${fq} — anyone with the anon key can read/write every row.`,
          fixOptions: buildFixOptions(t.tablename, owner, "disabled"),
        });
      } else if (policyCount === 0) {
        idx++;
        findings.push({
          id: `RLS-${String(idx).padStart(3, "0")}`,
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

    return { findings, scannedTables: tables.length };
  });

function buildFixOptions(
  table: string,
  owner: string | null,
  kind: "disabled" | "no_policies",
): SupabaseFinding["fixOptions"] {
  const t = `public."${table}"`;
  const enableRls = `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`;
  const prefix = kind === "disabled" ? `${enableRls}\n` : "";

  const lockdown = {
    id: "lockdown",
    label: "Lockdown (deny all)",
    description: "Enable RLS with no policies. Safest. Reads/writes blocked until you add policies.",
    sql: enableRls,
  };

  const grants = `GRANT SELECT, INSERT, UPDATE, DELETE ON ${t} TO authenticated;\nGRANT ALL ON ${t} TO service_role;`;

  const owners = owner
    ? {
        id: "owner",
        label: `Owner-only (auth.uid() = ${owner})`,
        description: `Adds 4 policies scoped to ${owner}. Users only see/modify their own rows.`,
        sql: `${prefix}${grants}
CREATE POLICY "owner_select_${table}" ON ${t} FOR SELECT TO authenticated USING (auth.uid() = ${owner});
CREATE POLICY "owner_insert_${table}" ON ${t} FOR INSERT TO authenticated WITH CHECK (auth.uid() = ${owner});
CREATE POLICY "owner_update_${table}" ON ${t} FOR UPDATE TO authenticated USING (auth.uid() = ${owner}) WITH CHECK (auth.uid() = ${owner});
CREATE POLICY "owner_delete_${table}" ON ${t} FOR DELETE TO authenticated USING (auth.uid() = ${owner});`,
      }
    : null;

  const publicRead = {
    id: "public_read",
    label: "Public read-only",
    description: "Anyone can read, nobody can write. Use for reference data only.",
    sql: `${prefix}GRANT SELECT ON ${t} TO anon, authenticated;
GRANT ALL ON ${t} TO service_role;
CREATE POLICY "public_read_${table}" ON ${t} FOR SELECT TO anon, authenticated USING (true);`,
  };

  return owners ? [lockdown, owners, publicRead] : [lockdown, publicRead];
}

const ApplyInput = z.object({
  accessToken: z.string().min(20),
  projectRef: z.string().regex(/^[a-z0-9]{20}$/),
  sql: z.string().min(1).max(10000),
});

export const applySupabaseFix = createServerFn({ method: "POST" })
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
        plan: gate.plan,
        limit: gate.limit,
        used: gate.used,
        reason: gate.reason,
      };
    }
    try {
      await runSql(data.accessToken, data.projectRef, data.sql);
      return { ok: true as const, plan: gate.plan, limit: gate.limit, used: gate.used, remaining: gate.remaining };
    } catch (e: any) {
      return { ok: false as const, error: String(e?.message ?? e) };
    }
  });
