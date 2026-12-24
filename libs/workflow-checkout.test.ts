import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * `actions/checkout` leaves its token in the git config unless told not to,
 * for every step after it: `npm ci` runs every dependency's install script,
 * and `check` in ci.yml holds `contents: write` for its badges step. A
 * dependency gone bad could read it there and push with it. No step here
 * pushes with the checkout's token (the badges step brings its own), so
 * every checkout says `persist-credentials: false`, under its `with:`.
 */
const RULE = 'every actions/checkout sets persist-credentials: false';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = join(root, '.github', 'workflows');

/** The lines under `lines[at]`, up to the next one not indented past `indent`. */
function under(lines: string[], at: number, indent: number): string[] {
  let end = at + 1;
  while (end < lines.length) {
    const next = lines[end] ?? '';
    if (next.trim() !== '' && next.search(/\S/) <= indent) break;
    end++;
  }
  return lines.slice(at + 1, end);
}

/** Each checkout step of `yaml`, by its line, with whether it keeps no token. */
function checkouts(yaml: string): { line: number; persists: boolean }[] {
  const lines = yaml.split('\n');
  return lines.flatMap((text, i) => {
    const step = /^(\s*)- uses: actions\/checkout@/.exec(text);
    if (!step) return [];
    const indent = (step[1] ?? '').length;
    const body = under(lines, i, indent);
    const at = body.findIndex(
      (l) => /^\s*with:\s*(#.*)?$/.test(l) && l.search(/\S/) === indent + 2
    );
    const options = at < 0 ? [] : under(body, at, indent + 2);
    const off = options.some((l) => /^\s*persist-credentials: false\b/.test(l));
    return [{ line: i + 1, persists: !off }];
  });
}

/** What `yaml` (named `file`) leaves out of the rule, one line per step. */
function persistedTokens(file: string, yaml: string): string[] {
  return checkouts(yaml)
    .filter((c) => c.persists)
    .map((c) => `${file}:${c.line} leaves the token in the git config (${RULE})`);
}

describe("a workflow's checkout", () => {
  it('leaves no token behind for the steps after it', () => {
    const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
    const found = files.flatMap((f) => checkouts(readFileSync(join(dir, f), 'utf8')));
    // A reader that found no checkout would pass for no reason: five on 2026-12-24.
    expect(found.length).toBeGreaterThanOrEqual(5);
    expect(files.flatMap((f) => persistedTokens(f, readFileSync(join(dir, f), 'utf8')))).toEqual(
      []
    );
  });

  it('refuses a checkout without it, and reads only its own step', () => {
    const yaml = [
      'jobs:',
      '  a:',
      '    steps:',
      '      - uses: actions/checkout@abc # v7',
      '        with:',
      '          fetch-depth: 0',
      '',
      '      - uses: actions/setup-node@def',
      '        with:',
      '          persist-credentials: false',
      '      - uses: actions/checkout@abc # v7',
      '        with:',
      '          # a comment',
      '          persist-credentials: false',
      '      - uses: actions/checkout@abc # v7',
      '      - uses: actions/checkout@abc # v7',
      '        env:',
      '          persist-credentials: false',
    ].join('\n');
    expect(persistedTokens('w.yml', yaml)).toEqual([
      `w.yml:4 leaves the token in the git config (${RULE})`,
      `w.yml:15 leaves the token in the git config (${RULE})`,
      `w.yml:16 leaves the token in the git config (${RULE})`,
    ]);
  });
});
