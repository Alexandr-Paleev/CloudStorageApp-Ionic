import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Reads the SQL in `migrations/` for the tests that hold its rules:
 * statements, and the functions they name, told apart by name and argument
 * types as Postgres tells them apart. Not a parser: it reads what these
 * migrations write, and the tests that use it check that it found what is
 * there.
 */

export interface Migration {
  file: string;
  sql: string;
}

/** A function in `public`, with its argument types when the SQL gives them. */
export interface FunctionRef {
  name: string;
  sig?: string;
}

const root = fileURLToPath(new URL('..', import.meta.url));

/** Every migration, in the order they are applied. */
export function readMigrations(): Migration[] {
  const dir = join(root, 'migrations');
  return readdirSync(dir)
    .filter((f) => /^\d{3}_.*\.sql$/.test(f))
    .sort()
    .map((f) => ({ file: `migrations/${f}`, sql: readFileSync(join(dir, f), 'utf8') }));
}

/** The SQL's statements, comments dropped, each on one line. A `;` in a
 *  string, a quoted name or a dollar-quoted body does not end one. A
 *  backslash escape in an `E'…'` string is not read: no migration writes one. */
export function statements(sql: string): string[] {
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

/** A statement with its bodies taken out, dollar-quoted or written as a
 *  string after `AS`: what a function's body says is not what its
 *  definition says. */
export function withoutBodies(statement: string): string {
  return statement
    .replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, '$$$$')
    .replace(/\bAS\s+'(?:[^']|'')*'/gi, 'AS $$$$');
}

/** A list split at its top-level commas: `a(1, 2), b` is two parts. */
export function splitTop(list: string): string[] {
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
export function signature(args: string): string {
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

/** The functions in `public` a list such as `public.f(UUID[], INT), g` names. */
export function functionRefs(list: string): FunctionRef[] {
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

const CREATE_FUNCTION = /^CREATE (?:OR REPLACE )?FUNCTION ((?:\w+\.)?\w+)\s*(?=\()/i;

/** The function in `public` a `CREATE [OR REPLACE] FUNCTION` defines. */
export function createdFunction(statement: string): Required<FunctionRef> | undefined {
  const head = CREATE_FUNCTION.exec(statement);
  if (!head?.[1]) return undefined;
  const [ref] = functionRefs(`${head[1]}(${inParens(statement, head[0].length)})`);
  return ref ? { name: ref.name, sig: ref.sig ?? '' } : undefined;
}

/** How the tests name a function: `name(type,type)`. */
export const keyOf = (fn: Required<FunctionRef>): string => `${fn.name}(${fn.sig})`;

/** Whether a reference names the function under `key`: with no arguments
 *  given, it names every function of that name. */
export const refersTo = (ref: FunctionRef, key: string): boolean =>
  ref.sig === undefined ? key.startsWith(`${ref.name}(`) : key === `${ref.name}(${ref.sig})`;
