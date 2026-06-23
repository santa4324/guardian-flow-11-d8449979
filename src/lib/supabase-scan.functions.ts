import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type SupabaseFinding = {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  kind: "rls_disabled" | "rls_no_policies" | "missing_grants";
  schema: string;
  table: string;
  message: string;
  ownerColumn: string | null;
  // SQL options the user can pick from
  fixOptions: { id: string; label: string; description: string; sql: string }[];
};

const ConnInput = z.object({
  connectionString: z
    .string()
    .min(20)
    .refine((v) => v.startsWith("postgres://") || v.startsWith("postgresql://"), {
      message: "Must be a postgres:// connection string",
    }),
});

function friendlyPgError(e: any): Error {
  const code = e?.code;
  const msg = String(e?.message ?? e ?? "");
  if (code === "28P01" || /password authentication failed/i.test(msg)) {
    return new Error(
      "Postgres rejected the password. Copy a fresh connection string from Supabase → Project Settings → Database → Connection string (URI), and replace [YOUR-PASSWORD] with your actual database password.",
    );
  }
  if (code === "ENOTFOUND" || /getaddrinfo|ENOTFOUND/i.test(msg)) {
    return new Error("Could not resolve the database host. Double-check the connection string copied from Supabase.");
  }
  if (code === "ETIMEDOUT" || /timeout/i.test(msg)) {
    return new Error("Timed out reaching the database. Use the pooled connection string (port 6543) from Supabase if direct 5432 is blocked.");
  }
  return new Error(msg || "Database connection failed.");
}

async function withClient<T>(connectionString: string, fn: (sql: any) => Promise<T>): Promise<T> {
  const postgres = (await import("postgres")).default;
  const sql = postgres(connectionString, {
    ssl: "require",
    max: 1,
    idle_timeout: 5,
    connect_timeout: 10,
    prepare: false,
    onnotice: () => {},
  });
  try {
    return await fn(sql);
  } catch (e) {
    throw friendlyPgError(e);
  } finally {
    try { await sql.end({ timeout: 2 }); } catch { /* ignore */ }
  }
}

export const scanSupabase = createServerFn({ method: "POST" })
  .inputValidator((input) => ConnInput.parse(input))
  .handler(async ({ data }) => {
    return withClient(data.connectionString, async (sql) => {
      // Find all base tables in public schema with rls status
      const tables: { schemaname: string; tablename: string; rls_enabled: boolean }[] = await sql`
        select n.nspname as schemaname,
               c.relname as tablename,
               c.relrowsecurity as rls_enabled
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where c.relkind = 'r'
          and n.nspname = 'public'
        order by c.relname
      `;

      // Get policy counts per table
      const policies: { schemaname: string; tablename: string; cnt: number }[] = await sql`
        select schemaname, tablename, count(*)::int as cnt
        from pg_policies
        where schemaname = 'public'
        group by schemaname, tablename
      `;
      const policyMap = new Map(
        policies.map((p) => [`${p.schemaname}.${p.tablename}`, p.cnt]),
      );

      // For each public table, look for owner column candidates
      const ownerCols: { table_name: string; column_name: string }[] = await sql`
        select table_name, column_name
        from information_schema.columns
        where table_schema = 'public'
          and column_name in ('user_id', 'owner_id', 'created_by', 'profile_id')
      `;
      const ownerMap = new Map<string, string>();
      for (const c of ownerCols) {
        if (!ownerMap.has(c.table_name)) ownerMap.set(c.table_name, c.column_name);
      }

      const findings: SupabaseFinding[] = [];
      let idx = 0;

      for (const t of tables) {
        const fq = `${t.schemaname}.${t.tablename}`;
        const key = `${t.schemaname}.${t.tablename}`;
        const policyCount = policyMap.get(key) ?? 0;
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
  connectionString: z.string().min(20),
  sql: z.string().min(1).max(10000),
});

export const applySupabaseFix = createServerFn({ method: "POST" })
  .inputValidator((input) => ApplyInput.parse(input))
  .handler(async ({ data }) => {
    return withClient(data.connectionString, async (sql) => {
      try {
        await sql.begin(async (tx: any) => {
          await tx.unsafe(data.sql);
        });
        return { ok: true as const };
      } catch (e: any) {
        return { ok: false as const, error: String(e?.message ?? e) };
      }
    });
  });
