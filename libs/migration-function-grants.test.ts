import { describe, expect, it } from 'vitest';
import {
  createdFunction,
  functionRefs,
  keyOf,
  readMigrations,
  refersTo,
  statements,
  type FunctionRef,
  type Migration,
} from './migration-sql';

/**
 * AGENTS.md: "A new function gets `EXECUTE` for `anon` and `authenticated`
 * the same way, and `REVOKE … FROM PUBLIC` does not take it back: name the
 * roles." So after the last migration every function in `public` has
 * `EXECUTE` revoked from `PUBLIC` and from `anon` by name, and `authenticated`
 * named in a REVOKE or a GRANT: whether it may call the function is decided,
 * not inherited.
 *
 * The migrations are read in order, because a later one may close what an
 * earlier one left open: 020 left `weigh_stored_file` to `anon` and
 * `authenticated`, and 031 took it back. `CREATE OR REPLACE` keeps a
 * function's grants; `DROP FUNCTION` forgets them. A function is its name and
 * its argument types, as in Postgres: an overload is another function, with
 * the defaults of its own. A REVOKE on `ALL FUNCTIONS IN SCHEMA` is not read:
 * no migration uses one.
 */
const RULE = "AGENTS.md: a new function's EXECUTE is revoked from the roles by name";

const ROLES = ['public', 'anon', 'authenticated'] as const;
type Role = (typeof ROLES)[number];
const isRole = (r: string): r is Role => (ROLES as readonly string[]).includes(r);

interface Fn {
  name: string;
  file: string;
  held: Partial<Record<Role, 'revoked' | 'granted'>>;
}

const DROP = /^DROP FUNCTION (?:IF EXISTS )?(.+?)(?: CASCADE| RESTRICT)?$/i;
const PRIVILEGE =
  /^(REVOKE|GRANT) (?:ALL(?: PRIVILEGES)?|EXECUTE) ON FUNCTION (.+) (?:FROM|TO) (.+?)(?: CASCADE| RESTRICT)?$/i;

/** Every function in `public` the migrations leave, keyed by name and
 *  signature, with who holds EXECUTE. A reference without arguments means
 *  every function of that name. */
function readFunctions(migrations: Migration[]): Map<string, Fn> {
  const fns = new Map<string, Fn>();
  const named = (ref: FunctionRef) => [...fns].filter(([key]) => refersTo(ref, key));
  for (const { file, sql } of migrations) {
    for (const s of statements(sql)) {
      const created = createdFunction(s);
      if (created) {
        // CREATE OR REPLACE keeps what was granted on the function it replaces.
        const key = keyOf(created);
        if (!fns.has(key)) fns.set(key, { name: created.name, file, held: {} });
        continue;
      }
      const [, dropped] = DROP.exec(s) ?? [];
      if (dropped) {
        for (const ref of functionRefs(dropped)) for (const [key] of named(ref)) fns.delete(key);
        continue;
      }
      const [, verb, list, roles] = PRIVILEGE.exec(s) ?? [];
      if (!verb || !list || !roles) continue;
      for (const ref of functionRefs(list)) {
        for (const [, fn] of named(ref)) {
          for (const role of roles.split(',').map((r) => r.trim().toLowerCase())) {
            if (isRole(role)) {
              fn.held[role] = verb.toUpperCase() === 'REVOKE' ? 'revoked' : 'granted';
            }
          }
        }
      }
    }
  }
  return fns;
}

/** What the migrations leave out of the rule, one line per problem. */
function functionGrantGaps(migrations: Migration[]): string[] {
  return [...readFunctions(migrations)].flatMap(([key, { file, held }]) => {
    const problems: string[] = [];
    const open = (['public', 'anon'] as const).filter((r) => held[r] !== 'revoked');
    if (open.length > 0) {
      problems.push(
        `public.${key} (created in ${file}) can still be executed by ${open.join(', ')}`
      );
    }
    if (!held.authenticated) {
      problems.push(`public.${key} (created in ${file}) names authenticated in no REVOKE or GRANT`);
    }
    return problems.map((p) => `${p} (${RULE})`);
  });
}

describe("a function's EXECUTE", () => {
  it('is revoked from PUBLIC and anon by name, and decided for authenticated', () => {
    const all = readMigrations();
    const fns = readFunctions(all);
    // A reader that found no function would pass for no reason: 24 on 2026-12-24.
    expect(fns.size).toBeGreaterThanOrEqual(24);
    expect([...fns.values()].map((fn) => fn.name)).toEqual(
      expect.arrayContaining([
        'handle_new_user',
        'weigh_stored_file',
        'similar_files',
        'hold_account_rows',
        'upload_is_claimed',
      ])
    );
    expect(functionGrantGaps(all)).toEqual([]);
  });

  it('refuses a function the migrations leave to the defaults', () => {
    const a = 'migrations/098_a.sql';
    const b = 'migrations/099_b.sql';
    const create = 'CREATE FUNCTION public.f() RETURNS INT LANGUAGE sql AS $$ SELECT 1; $$;';
    const closed = 'REVOKE ALL ON FUNCTION public.f() FROM PUBLIC, anon, authenticated;';

    // Only PUBLIC: anon and authenticated keep what Supabase gave them.
    expect(
      functionGrantGaps([
        { file: a, sql: `${create} REVOKE ALL ON FUNCTION public.f() FROM PUBLIC;` },
      ])
    ).toEqual([
      `public.f() (created in ${a}) can still be executed by anon (${RULE})`,
      `public.f() (created in ${a}) names authenticated in no REVOKE or GRANT (${RULE})`,
    ]);

    // A later GRANT opens it again.
    expect(
      functionGrantGaps([
        { file: a, sql: `${create} ${closed}` },
        { file: b, sql: 'GRANT EXECUTE ON FUNCTION public.f() TO anon;' },
      ])
    ).toEqual([`public.f() (created in ${a}) can still be executed by anon (${RULE})`]);

    // DROP and CREATE again: the new function has the defaults.
    expect(
      functionGrantGaps([
        { file: a, sql: `${create} ${closed}` },
        { file: b, sql: `DROP FUNCTION IF EXISTS public.f(); ${create}` },
      ])
    ).toEqual([
      `public.f() (created in ${b}) can still be executed by public, anon (${RULE})`,
      `public.f() (created in ${b}) names authenticated in no REVOKE or GRANT (${RULE})`,
    ]);

    // An overload is a function of its own: f(TEXT) does not inherit what was
    // revoked on f(INT), and INT and INTEGER are one type.
    expect(
      functionGrantGaps([
        {
          file: a,
          sql: `CREATE FUNCTION public.f(n INT DEFAULT 0) RETURNS INT LANGUAGE sql AS $$ SELECT 1; $$;
                REVOKE ALL ON FUNCTION public.f(INTEGER) FROM PUBLIC, anon, authenticated;`,
        },
        {
          file: b,
          sql: `CREATE FUNCTION public.f(n TEXT) RETURNS INT LANGUAGE sql AS $$ SELECT 1; $$;
                REVOKE ALL ON FUNCTION public.f(TEXT) FROM PUBLIC;`,
        },
      ])
    ).toEqual([
      `public.f(text) (created in ${b}) can still be executed by anon (${RULE})`,
      `public.f(text) (created in ${b}) names authenticated in no REVOKE or GRANT (${RULE})`,
    ]);
  });

  it('reads what a later migration closes, and only statements', () => {
    const a = 'migrations/098_a.sql';
    const b = 'migrations/099_b.sql';

    // As 020 and 031: left open, closed later.
    expect(
      functionGrantGaps([
        {
          file: a,
          sql: `CREATE OR REPLACE FUNCTION f() RETURNS INT LANGUAGE sql AS $$ SELECT 1; $$;
                REVOKE ALL ON FUNCTION public.f() FROM PUBLIC;
                CREATE FUNCTION private.g() RETURNS INT LANGUAGE sql AS $$ SELECT 1; $$;`,
        },
        {
          file: b,
          sql: `REVOKE EXECUTE ON FUNCTION public.f() FROM anon;
                GRANT EXECUTE ON FUNCTION public.f() TO authenticated;`,
        },
      ])
    ).toEqual([]);

    // A REVOKE in a body, a comment or a string is not a statement.
    expect(
      functionGrantGaps([
        {
          file: a,
          sql: `CREATE FUNCTION public.f(n vector(3)) RETURNS TEXT LANGUAGE plpgsql AS $body$
                BEGIN
                  EXECUTE 'REVOKE ALL ON FUNCTION public.f(vector) FROM anon';
                  RETURN 'a;b';
                END $body$;
                -- REVOKE ALL ON FUNCTION public.f(vector) FROM PUBLIC, anon, authenticated;
                /* REVOKE ALL ON FUNCTION public.f(vector) FROM anon; */
                COMMENT ON FUNCTION public.f(vector) IS 'Not granted; REVOKE ALL ON FUNCTION public.f(vector) FROM anon';
                REVOKE ALL ON FUNCTION public.f(vector) FROM PUBLIC, authenticated;`,
        },
      ])
    ).toEqual([`public.f(vector) (created in ${a}) can still be executed by anon (${RULE})`]);
  });
});
