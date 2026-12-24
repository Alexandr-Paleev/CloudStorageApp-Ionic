import { describe, expect, it } from 'vitest';
import { readMigrations, splitTop, statements, type Migration } from './migration-sql';

/**
 * AGENTS.md: a table that holds an account's id is erased with the account.
 * The database does it: every table in `public` with a `user_id` column has a
 * foreign key to `auth.users` that deletes with it, or one that deletes with a
 * table that has such a key (`file_chunks` and `file_embeddings` go with
 * `files`). An erase written in code alone missed `upload_claims` (027, put
 * right by 031) and left `files` and `folders` open to rows written for an
 * account already gone (036).
 *
 * The migrations are read in order: a table's columns and keys from CREATE
 * TABLE, then ALTER TABLE's ADD COLUMN, ADD FOREIGN KEY and DROP CONSTRAINT,
 * and DROP TABLE. A key without a name gets the one Postgres gives it,
 * `<table>_<columns>_fkey`. An account's id kept under another name is not
 * read: `ai_usage.subject` is erased by `forget_ai_usage` (028).
 *
 * A cascade from another table is trusted to delete the rows of the account
 * that table's row belongs to; it is not asked whether the key carries
 * `user_id`. `file_chunks`' does (022). `file_embeddings` goes with its file
 * by `file_id` alone, and its own `user_id` is the file's because only the
 * server writes it, from the file it read for that account: 0 of 21 rows
 * differed in production on 2026-12-24.
 */
const RULE = 'AGENTS.md: a table that holds an account id is erased with the account';

interface Key {
  references: string;
  cascades: boolean;
}

interface Table {
  file: string;
  columns: Set<string>;
  keys: Map<string, Key>;
}

const qualified = (name: string) =>
  (name.includes('.') ? name : `public.${name}`).toLowerCase().replace(/"/g, '');

const REFERENCES = /\bREFERENCES ((?:\w+\.)?\w+)/i;
const FOREIGN_KEY = /^(?:CONSTRAINT (\w+) )?FOREIGN KEY \(([^)]*)\)/i;
const CONSTRAINT_START = /^(?:CONSTRAINT|PRIMARY KEY|FOREIGN KEY|UNIQUE|CHECK|EXCLUDE)\b/i;

/** A column or a table constraint of `table`, as CREATE TABLE or ADD writes it. */
function readItem(name: string, table: Table, item: string): void {
  const [, target] = REFERENCES.exec(item) ?? [];
  const key = target && {
    references: qualified(target),
    cascades: /\bON DELETE CASCADE\b/i.test(item),
  };
  const short = name.replace(/^public\./, '');
  if (!CONSTRAINT_START.test(item)) {
    const column = item.split(/\s+/)[0]?.toLowerCase().replace(/"/g, '') ?? '';
    table.columns.add(column);
    if (key) table.keys.set(`${short}_${column}_fkey`, key);
    return;
  }
  const foreign = FOREIGN_KEY.exec(item);
  if (!key || !foreign) return;
  const [, given, columns = ''] = foreign;
  const named = columns.split(',').map((c) => c.trim().toLowerCase());
  table.keys.set(given?.toLowerCase() ?? `${short}_${named.join('_')}_fkey`, key);
}

/** Every table in `public` the migrations leave, with its columns and keys. */
function readTables(migrations: Migration[]): Map<string, Table> {
  const tables = new Map<string, Table>();
  for (const { file, sql } of migrations) {
    for (const s of statements(sql)) {
      const created = /^CREATE TABLE (IF NOT EXISTS )?((?:\w+\.)?\w+)\s*\(/i.exec(s);
      if (created?.[2]) {
        const name = qualified(created[2]);
        if (!name.startsWith('public.') || (created[1] && tables.has(name))) continue;
        const table: Table = { file, columns: new Set(), keys: new Map() };
        const body = s.slice(created[0].length, s.lastIndexOf(')'));
        for (const item of splitTop(body)) readItem(name, table, item);
        tables.set(name, table);
        continue;
      }
      const dropped = /^DROP TABLE (?:IF EXISTS )?(.+?)(?: CASCADE| RESTRICT)?$/i.exec(s);
      if (dropped?.[1]) {
        for (const name of splitTop(dropped[1])) tables.delete(qualified(name));
        continue;
      }
      const altered = /^ALTER TABLE (?:IF EXISTS )?(?:ONLY )?((?:\w+\.)?\w+) (.+)$/i.exec(s);
      const table = altered?.[1] && tables.get(qualified(altered[1]));
      if (!altered?.[1] || !altered[2] || !table) continue;
      for (const action of splitTop(altered[2])) {
        const add = /^ADD (?:COLUMN )?(?:IF NOT EXISTS )?(.+)$/i.exec(action);
        const drop = /^DROP CONSTRAINT (?:IF EXISTS )?(\w+)/i.exec(action);
        if (add?.[1]) readItem(qualified(altered[1]), table, add[1]);
        else if (drop?.[1]) table.keys.delete(drop[1].toLowerCase());
      }
    }
  }
  return tables;
}

/** What the migrations leave out of the rule, one line per table. */
function accountEraseGaps(migrations: Migration[]): string[] {
  const tables = readTables(migrations);
  const erased = new Set(['auth.users']);
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, { keys }] of tables) {
      if (erased.has(name)) continue;
      if ([...keys.values()].some((k) => k.cascades && erased.has(k.references))) {
        erased.add(name);
        grew = true;
      }
    }
  }
  return [...tables]
    .filter(([name, { columns }]) => columns.has('user_id') && !erased.has(name))
    .map(
      ([name, { file }]) =>
        `${name} (created in ${file}) holds user_id and is not deleted with the account (${RULE})`
    );
}

describe('a table that holds an account id', () => {
  it('is deleted with the account, by a key to auth.users or to a table that has one', () => {
    const all = readMigrations();
    const holding = [...readTables(all)].filter(([, t]) => t.columns.has('user_id'));
    // A reader that found no such table would pass for no reason: six on 2026-12-24.
    expect(holding.map(([name]) => name)).toEqual(
      expect.arrayContaining([
        'public.files',
        'public.folders',
        'public.file_chunks',
        'public.file_embeddings',
        'public.upload_claims',
        'public.dropbox_connections',
      ])
    );
    expect(accountEraseGaps(all)).toEqual([]);
  });

  it('refuses a table the account leaves behind', () => {
    const a = 'migrations/098_a.sql';
    const b = 'migrations/099_b.sql';
    const gap = (table: string, file = a) =>
      `public.${table} (created in ${file}) holds user_id and is not deleted with the account (${RULE})`;

    // No key at all, as upload_claims in 027.
    expect(
      accountEraseGaps([{ file: a, sql: 'CREATE TABLE public.t (user_id UUID NOT NULL);' }])
    ).toEqual([gap('t')]);

    // A key that does not delete with the account.
    expect(
      accountEraseGaps([
        { file: a, sql: 'CREATE TABLE public.t (user_id UUID REFERENCES auth.users (id));' },
      ])
    ).toEqual([gap('t')]);

    // A key dropped later, by the name Postgres gave it.
    expect(
      accountEraseGaps([
        {
          file: a,
          sql: 'CREATE TABLE public.t (user_id UUID REFERENCES auth.users (id) ON DELETE CASCADE);',
        },
        { file: b, sql: 'ALTER TABLE public.t DROP CONSTRAINT IF EXISTS t_user_id_fkey;' },
      ])
    ).toEqual([gap('t')]);

    // A cascade from a table that is not deleted itself.
    expect(
      accountEraseGaps([
        {
          file: a,
          sql: `CREATE TABLE public.parent (id UUID PRIMARY KEY, user_id UUID NOT NULL);
                CREATE TABLE public.child (
                  parent_id UUID NOT NULL, user_id UUID NOT NULL,
                  CONSTRAINT child_is_parents
                    FOREIGN KEY (parent_id, user_id) REFERENCES public.parent (id, user_id) ON DELETE CASCADE
                );`,
        },
      ])
    ).toEqual([gap('parent'), gap('child')]);
  });

  it('accepts a key added later, a cascade through another table, and other schemas', () => {
    const a = 'migrations/098_a.sql';
    const b = 'migrations/099_b.sql';
    expect(
      accountEraseGaps([
        {
          file: a,
          sql: `CREATE TABLE IF NOT EXISTS public.parent (id UUID PRIMARY KEY, user_id UUID NOT NULL);
                CREATE TABLE public.child (
                  parent_id UUID NOT NULL REFERENCES public.parent (id) ON DELETE CASCADE,
                  user_id UUID NOT NULL
                );
                CREATE TABLE private.elsewhere (user_id UUID NOT NULL);`,
        },
        // As 031 and 036 did.
        {
          file: b,
          sql: `ALTER TABLE public.parent DROP CONSTRAINT IF EXISTS parent_user_id_fkey;
                ALTER TABLE public.parent
                  ADD CONSTRAINT parent_user_id_fkey
                  FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;`,
        },
      ])
    ).toEqual([]);
  });
});
