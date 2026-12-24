import { describe, expect, it } from 'vitest';
import {
  createdFunction,
  functionRefs,
  keyOf,
  readMigrations,
  refersTo,
  statements,
  withoutBodies,
  type Migration,
} from './migration-sql';

/**
 * AGENTS.md: every function pins its `search_path`. Unpinned, a function
 * resolves names through the caller's path, and a `SECURITY DEFINER` one can
 * be made to run against a shadow with its owner's rights (009, and Supabase's
 * linter: `function_search_path_mutable`). A path that names schemas ends with
 * `pg_temp`: left off, a temporary schema any session can write is searched
 * first.
 *
 * The migrations are read in order. The path is set in a function's
 * definition, after its body or before it, or by `ALTER FUNCTION … SET` later,
 * as 009 did for the two of 001. A `CREATE OR REPLACE` that leaves the `SET`
 * out takes it away, and so does `ALTER FUNCTION … RESET`.
 */
const RULE = 'AGENTS.md: every function pins its search_path';

interface Fn {
  file: string;
  path?: string;
}

const PATH =
  /\bSET search_path\s*(?:=|TO)\s*((?:'[^']*'|"[^"]*"|\w+)(?:\s*,\s*(?:'[^']*'|"[^"]*"|\w+))*)/i;
const ALTER =
  /^ALTER FUNCTION (.+?) (?:SET search_path\s*(?:=|TO)\s*(.+)|(RESET (?:search_path|ALL)))$/i;
const DROP = /^DROP FUNCTION (?:IF EXISTS )?(.+?)(?: CASCADE| RESTRICT)?$/i;

/** Every function in `public` the migrations leave, with its pinned path. */
function readPaths(migrations: Migration[]): Map<string, Fn> {
  const fns = new Map<string, Fn>();
  const named = (list: string) =>
    functionRefs(list).flatMap((ref) => [...fns.keys()].filter((key) => refersTo(ref, key)));
  for (const { file, sql } of migrations) {
    for (const s of statements(sql)) {
      const created = createdFunction(s);
      if (created) {
        // A definition replaces the last one whole, its settings included.
        fns.set(keyOf(created), { file, path: PATH.exec(withoutBodies(s))?.[1] });
        continue;
      }
      const [, dropped] = DROP.exec(s) ?? [];
      if (dropped) {
        for (const key of named(dropped)) fns.delete(key);
        continue;
      }
      const [, list, path, reset] = ALTER.exec(s) ?? [];
      if (!list || (!path && !reset)) continue;
      for (const key of named(list)) {
        const fn = fns.get(key);
        if (fn) fn.path = reset ? undefined : path;
      }
    }
  }
  return fns;
}

/** What the migrations leave out of the rule, one line per function. */
function searchPathGaps(migrations: Migration[]): string[] {
  return [...readPaths(migrations)].flatMap(([key, { file, path }]) => {
    if (path === undefined) {
      return [`public.${key} (defined in ${file}) does not pin its search_path (${RULE})`];
    }
    const schemas = path.split(',').map((p) => p.trim().replace(/^['"]|['"]$/g, ''));
    const empty = schemas.length === 1 && schemas[0] === '';
    if (empty || schemas[schemas.length - 1]?.toLowerCase() === 'pg_temp') return [];
    return [
      `public.${key} (defined in ${file}) pins a search_path that does not end with pg_temp: ${path} (${RULE})`,
    ];
  });
}

describe("a function's search_path", () => {
  it('is pinned for every function the migrations leave', () => {
    const all = readMigrations();
    const fns = readPaths(all);
    // A reader that found no function would pass for no reason: 24 on 2026-12-24.
    expect(fns.size).toBeGreaterThanOrEqual(24);
    expect([...fns.keys()]).toEqual(
      expect.arrayContaining([
        'handle_new_user()',
        'weigh_stored_file()',
        'match_files(vector,text,integer,real)',
        'hold_account_rows()',
      ])
    );
    expect(searchPathGaps(all)).toEqual([]);
  });

  it('refuses a function that leaves it to the caller', () => {
    const a = 'migrations/098_a.sql';
    const b = 'migrations/099_b.sql';
    const pinned = `CREATE FUNCTION public.f() RETURNS INT LANGUAGE sql
                    SET search_path = public, pg_temp AS $$ SELECT 1; $$;`;
    const unpinned =
      'CREATE OR REPLACE FUNCTION public.f() RETURNS INT LANGUAGE sql AS $$ SELECT 1; $$;';
    const gap = (file: string) =>
      `public.f() (defined in ${file}) does not pin its search_path (${RULE})`;

    expect(searchPathGaps([{ file: a, sql: unpinned }])).toEqual([gap(a)]);

    // A replacement without SET takes the pin away.
    expect(
      searchPathGaps([
        { file: a, sql: pinned },
        { file: b, sql: unpinned },
      ])
    ).toEqual([gap(b)]);

    // So does RESET.
    expect(
      searchPathGaps([
        { file: a, sql: pinned },
        { file: b, sql: 'ALTER FUNCTION public.f() RESET search_path;' },
      ])
    ).toEqual([gap(a)]);

    // A SET in the body, or in a comment, is not the function's own.
    expect(
      searchPathGaps([
        {
          file: a,
          sql: `-- SET search_path = ''
                CREATE FUNCTION public.f() RETURNS VOID LANGUAGE plpgsql AS $body$
                BEGIN
                  SET search_path = public, pg_temp;
                END $body$;`,
        },
      ])
    ).toEqual([gap(a)]);

    // Nor is one in a body written as a string.
    expect(
      searchPathGaps([
        {
          file: a,
          sql: `CREATE FUNCTION public.f() RETURNS VOID LANGUAGE plpgsql AS '
                BEGIN
                  SET search_path = public, pg_temp; RAISE NOTICE ''done'';
                END';`,
        },
      ])
    ).toEqual([gap(a)]);

    // pg_temp first is searched first.
    expect(
      searchPathGaps([
        {
          file: a,
          sql: 'CREATE FUNCTION public.f() RETURNS INT LANGUAGE sql SET search_path TO pg_temp, public AS $$ SELECT 1; $$;',
        },
      ])
    ).toEqual([
      `public.f() (defined in ${a}) pins a search_path that does not end with pg_temp: pg_temp, public (${RULE})`,
    ]);

    // An overload is a function of its own.
    expect(
      searchPathGaps([
        {
          file: a,
          sql: `CREATE FUNCTION public.f(n INT) RETURNS INT LANGUAGE sql SET search_path = '' AS $$ SELECT 1; $$;
                CREATE FUNCTION public.f(n TEXT) RETURNS INT LANGUAGE sql AS $$ SELECT 1; $$;`,
        },
      ])
    ).toEqual([`public.f(text) (defined in ${a}) does not pin its search_path (${RULE})`]);
  });

  it('accepts a pin after the body, an empty path, and a later ALTER', () => {
    const a = 'migrations/098_a.sql';
    const b = 'migrations/099_b.sql';
    expect(
      searchPathGaps([
        {
          file: a,
          sql: `CREATE FUNCTION public.f() RETURNS TRIGGER AS $$ BEGIN RETURN NEW; END $$
                LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';
                CREATE FUNCTION public.g() RETURNS INT LANGUAGE sql AS $$ SELECT 1; $$;
                CREATE FUNCTION private.h() RETURNS INT LANGUAGE sql AS $$ SELECT 1; $$;`,
        },
        // As 009 did for the two functions of 001.
        { file: b, sql: 'ALTER FUNCTION public.g() SET search_path = public, pg_temp;' },
      ])
    ).toEqual([]);
  });
});
