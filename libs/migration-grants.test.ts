import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * AGENTS.md: "A new table's grants are written in its migration." The
 * project's default privileges still give a new table in `public` every right
 * for `anon` and `authenticated`, and only Supabase's `ensure_rls` trigger,
 * which turns RLS on, keeps it closed. So the migration that creates a table
 * revokes everything from `PUBLIC`, `anon` and `authenticated`, and names
 * `service_role`, which gets no right from a migration otherwise.
 *
 * 016 granted the tables that existed then to `service_role`; from 017 on
 * every table's migration writes its own grants, as 017, 022, 026, 027 and 033
 * do. This holds the rule for those and for every migration after them.
 */
const FIRST = 17;
const RULE = "AGENTS.md: a new table's grants are written in its migration";

const root = fileURLToPath(new URL('..', import.meta.url));

/** The SQL's statements, without comments. Bodies of functions are cut too,
 *  which is fine: a table's grants are statements of their own. */
function statements(sql: string): string[] {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .split(';')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Tables the SQL creates in `public` (a name without a schema is public). */
function tablesCreated(sql: string): string[] {
  const created = /^CREATE TABLE (?:IF NOT EXISTS )?(?:(\w+)\.)?(\w+)/i;
  return statements(sql).flatMap((s) => {
    const [, schema = 'public', table] = created.exec(s) ?? [];
    return table && schema.toLowerCase() === 'public' ? [table.toLowerCase()] : [];
  });
}

/** Roles a REVOKE or GRANT on `public.<table>` names, in lower case. With
 *  `all`, only a REVOKE ALL counts: one of SELECT leaves the other rights. */
function rolesNamed(sql: string, table: string, verb: 'REVOKE' | 'GRANT', all = false): string[] {
  const rights = all ? 'ALL(?: PRIVILEGES)?' : '[\\w ,]+';
  const on = new RegExp(
    `^${verb} ${rights} ON (?:TABLE )?(?:public\\.)?${table} ${verb === 'REVOKE' ? 'FROM' : 'TO'} (.+)$`,
    'i'
  );
  return statements(sql).flatMap((s) => {
    const [, roles] = on.exec(s) ?? [];
    return roles ? roles.split(',').map((r) => r.trim().toLowerCase()) : [];
  });
}

/** What `file`'s SQL leaves out of the rule, one line per table, or nothing. */
function missingGrants(file: string, sql: string): string[] {
  return tablesCreated(sql).flatMap((table) => {
    const revokedAll = rolesNamed(sql, table, 'REVOKE', true);
    const revoked = rolesNamed(sql, table, 'REVOKE');
    const granted = rolesNamed(sql, table, 'GRANT');
    const problems: string[] = [];
    const notRevoked = ['public', 'anon', 'authenticated'].filter((r) => !revokedAll.includes(r));
    if (notRevoked.length > 0) {
      problems.push(
        `${file} creates public.${table} and does not revoke all from ${notRevoked.join(', ')}`
      );
    }
    if (!revoked.includes('service_role') && !granted.includes('service_role')) {
      problems.push(`${file} creates public.${table} and does not name service_role`);
    }
    return problems.map((p) => `${p} (${RULE})`);
  });
}

/** The migrations the rule holds, numbered FIRST and after. */
function migrations(): { file: string; sql: string }[] {
  const dir = join(root, 'migrations');
  return readdirSync(dir)
    .filter((f) => /^\d{3}_.*\.sql$/.test(f) && Number(f.slice(0, 3)) >= FIRST)
    .sort()
    .map((f) => ({ file: `migrations/${f}`, sql: readFileSync(join(dir, f), 'utf8') }));
}

describe("a new table's grants", () => {
  it('are written in the migration that creates it, from 017 on', () => {
    const all = migrations();
    // A reader that found no table would pass for no reason.
    expect(all.flatMap(({ sql }) => tablesCreated(sql))).toEqual(
      expect.arrayContaining(['ai_usage', 'file_chunks', 'ai_calls', 'upload_claims', 'demo_days'])
    );
    expect(all.flatMap(({ file, sql }) => missingGrants(file, sql))).toEqual([]);
  });

  it('refuse a table its migration leaves to the default privileges', () => {
    const file = 'migrations/099_example.sql';
    expect(missingGrants(file, 'CREATE TABLE public.t (id INT);')).toEqual([
      `${file} creates public.t and does not revoke all from public, anon, authenticated (${RULE})`,
      `${file} creates public.t and does not name service_role (${RULE})`,
    ]);
    expect(
      missingGrants(
        file,
        `CREATE TABLE public.t (id INT);
         REVOKE SELECT ON public.t FROM PUBLIC, anon, authenticated;
         GRANT ALL ON public.t TO service_role;`
      )
    ).toEqual([
      `${file} creates public.t and does not revoke all from public, anon, authenticated (${RULE})`,
    ]);
    expect(
      missingGrants(
        file,
        `CREATE TABLE IF NOT EXISTS t (id INT);
         -- REVOKE ALL ON public.t FROM PUBLIC, anon, authenticated;
         REVOKE ALL ON public.t FROM PUBLIC, authenticated;
         GRANT SELECT ON public.t TO service_role;`
      )
    ).toEqual([`${file} creates public.t and does not revoke all from anon (${RULE})`]);
    expect(
      missingGrants(
        file,
        `CREATE TABLE public.t (id INT);
         REVOKE ALL ON TABLE public.t FROM PUBLIC, anon, authenticated, service_role;
         CREATE TABLE private.u (id INT);`
      )
    ).toEqual([]);
  });
});
