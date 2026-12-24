import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

const root = fileURLToPath(new URL('..', import.meta.url));

const ROLES = ['public', 'anon', 'authenticated'] as const;
type Role = (typeof ROLES)[number];
const isRole = (r: string): r is Role => (ROLES as readonly string[]).includes(r);

interface Fn {
  name: string;
  file: string;
  held: Partial<Record<Role, 'revoked' | 'granted'>>;
}

/** The SQL's statements, comments dropped. A `;` in a string, a quoted name
 *  or a dollar-quoted body does not end one. A backslash escape in an `E'…'`
 *  string is not read: no migration writes one. */
function statements(sql: string): string[] {
  const dollar = /\$\w*\$/y;
  const out: string[] = [];
  let cur = '';
  let i = 0;
  while (i < sql.length) {
    dollar.lastIndex = i;
    const tag = dollar.exec(sql)?.[0];
    const quote =
      tag ?? (sql.charAt(i) === "'" || sql.charAt(i) === '"' ? sql.charAt(i) : undefined);
    if (sql.startsWith('--', i)) {
      const end = sql.indexOf('\n', i);
      i = end === -1 ? sql.length : end;
    } else if (sql.startsWith('/*', i)) {
      const end = sql.indexOf('*/', i + 2);
      i = end === -1 ? sql.length : end + 2;
      cur += ' ';
    } else if (quote) {
      const end = sql.indexOf(quote, i + quote.length);
      const stop = end === -1 ? sql.length : end + quote.length;
      cur += sql.slice(i, stop);
      i = stop;
    } else if (sql.charAt(i) === ';') {
      out.push(cur);
      cur = '';
      i++;
    } else {
      cur += sql.charAt(i);
      i++;
    }
  }
  out.push(cur);
  return out.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** A list split at its top-level commas: `a(1, 2), b` is two parts. */
function splitTop(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of list) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Short names Postgres gives the same type, and words that begin a type of
 *  more than one word (so they are not an argument's name). */
const ALIASES: Record<string, string> = {
  int: 'integer',
  int4: 'integer',
  int8: 'bigint',
  int2: 'smallint',
  bool: 'boolean',
  float8: 'double precision',
  float4: 'real',
  decimal: 'numeric',
  varchar: 'character varying',
  timestamptz: 'timestamp with time zone',
};
const MULTI_WORD = new Set(['double', 'character', 'timestamp', 'time', 'bit', 'interval']);

/** The argument types that tell a function from its overloads, written one
 *  way: `(n vector(3), m INT DEFAULT 1)` and `(vector, integer)` agree. */
function signature(args: string): string {
  return splitTop(args)
    .flatMap((arg) => {
      let words = arg
        .replace(/\s+(?:DEFAULT\b|=).*$/is, '')
        .split(/\s+/)
        .filter(Boolean);
      const mode = words[0]?.toLowerCase() ?? '';
      if (mode === 'out') return [];
      if (['in', 'inout', 'variadic'].includes(mode)) words = words.slice(1);
      if (words.length > 1 && !MULTI_WORD.has(words[0]?.toLowerCase() ?? '')) {
        words = words.slice(1);
      }
      const type = words
        .join(' ')
        .toLowerCase()
        .replace(/\([^)]*\)/g, '')
        .replace(/^\w+\./, '');
      const [, base = type, array = ''] = /^(.*?)((?:\[\])*)$/.exec(type) ?? [];
      return [(ALIASES[base] ?? base) + array];
    })
    .join(',');
}

/** The functions in `public` a list such as `public.f(UUID[], INT), g` names,
 *  each with its signature when the list gives its arguments. */
function refs(list: string): { name: string; sig?: string }[] {
  return splitTop(list).flatMap((ref) => {
    const [, schema = 'public', name, args] =
      /^(?:(\w+)\.)?(\w+)\s*(?:\((.*)\))?$/s.exec(ref) ?? [];
    if (!name || schema.toLowerCase() !== 'public') return [];
    return [{ name: name.toLowerCase(), sig: args === undefined ? undefined : signature(args) }];
  });
}

/** What is between the parenthesis at `open` and the one that closes it. */
function inParens(s: string, open: number): string {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s.charAt(i) === '(') depth++;
    if (s.charAt(i) === ')' && --depth === 0) return s.slice(open + 1, i);
  }
  return s.slice(open + 1);
}

const CREATE = /^CREATE (?:OR REPLACE )?FUNCTION ((?:\w+\.)?\w+)\s*(?=\()/i;
const DROP = /^DROP FUNCTION (?:IF EXISTS )?(.+?)(?: CASCADE| RESTRICT)?$/i;
const PRIVILEGE =
  /^(REVOKE|GRANT) (?:ALL(?: PRIVILEGES)?|EXECUTE) ON FUNCTION (.+) (?:FROM|TO) (.+?)(?: CASCADE| RESTRICT)?$/i;

/** Every function in `public` the migrations leave, keyed by name and
 *  signature, with who holds EXECUTE. A reference without arguments means
 *  every function of that name. */
function readFunctions(migrations: { file: string; sql: string }[]): Map<string, Fn> {
  const fns = new Map<string, Fn>();
  const named = (ref: { name: string; sig?: string }) =>
    [...fns].filter(([key, fn]) =>
      ref.sig === undefined ? fn.name === ref.name : key === `${ref.name}(${ref.sig})`
    );
  for (const { file, sql } of migrations) {
    for (const s of statements(sql)) {
      const head = CREATE.exec(s);
      if (head?.[1]) {
        for (const { name, sig } of refs(`${head[1]}(${inParens(s, head[0].length)})`)) {
          const key = `${name}(${sig ?? ''})`;
          if (!fns.has(key)) fns.set(key, { name, file, held: {} });
        }
        continue;
      }
      const [, dropped] = DROP.exec(s) ?? [];
      if (dropped) {
        for (const ref of refs(dropped)) for (const [key] of named(ref)) fns.delete(key);
        continue;
      }
      const [, verb, list, roles] = PRIVILEGE.exec(s) ?? [];
      if (!verb || !list || !roles) continue;
      for (const ref of refs(list)) {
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
function functionGrantGaps(migrations: { file: string; sql: string }[]): string[] {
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

/** Every migration, in the order they are applied. */
function migrations(): { file: string; sql: string }[] {
  const dir = join(root, 'migrations');
  return readdirSync(dir)
    .filter((f) => /^\d{3}_.*\.sql$/.test(f))
    .sort()
    .map((f) => ({ file: `migrations/${f}`, sql: readFileSync(join(dir, f), 'utf8') }));
}

describe("a function's EXECUTE", () => {
  it('is revoked from PUBLIC and anon by name, and decided for authenticated', () => {
    const all = migrations();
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
