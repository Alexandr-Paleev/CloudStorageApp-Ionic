import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Vercel's Hobby plan deploys at most twelve serverless functions, and all
 * twelve are taken (ADR 0008). Until now only Vercel refused a thirteenth,
 * when it deployed the pushed branch, in a check `main` does not require. So
 * this counts them the way `.vercelignore` says Vercel does, every `.ts`
 * under `api/` except the `*.test.ts` it never deploys, and fails in `check`,
 * which `main` does require.
 */
const LIMIT = 12;

const root = fileURLToPath(new URL('..', import.meta.url));

/** The functions among `paths` (relative to the repository, with "/"). */
function functionsIn(paths: readonly string[]): string[] {
  return paths
    .filter((p) => p.startsWith('api/') && p.endsWith('.ts') && !p.endsWith('.test.ts'))
    .sort();
}

/** Why `paths` cannot be deployed on the Hobby plan, or nothing. */
function overLimit(paths: readonly string[]): string | undefined {
  const functions = functionsIn(paths);
  if (functions.length <= LIMIT) return undefined;
  return (
    `api/ holds ${functions.length} functions, and Vercel's Hobby plan deploys ${LIMIT}. ` +
    'A new route joins an existing function as an action (ADR 0008):\n' +
    functions.join('\n')
  );
}

/** Every file and folder under `api/`, as paths relative to the repository. */
function apiFiles(): string[] {
  return readdirSync(join(root, 'api'), { recursive: true, encoding: 'utf8' }).map(
    (p) => `api/${p.split(sep).join('/')}`
  );
}

describe('the functions Vercel deploys', () => {
  it('are no more than the twelve of the Hobby plan', () => {
    const files = apiFiles();
    // A walk that found nothing would pass for no reason.
    expect(functionsIn(files)).toContain('api/share.ts');
    expect(overLimit(files)).toBeUndefined();
  });

  it('are counted as .vercelignore counts them, and a thirteenth is refused', () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `api/route-${i}.ts`);
    const notFunctions = ['api/route-0.test.ts', 'api/nested/[action].test.ts', 'libs/x.ts'];
    expect(overLimit([...twelve, ...notFunctions])).toBeUndefined();
    expect(overLimit([...twelve, 'api/nested/[action].ts'])).toMatch(/13 functions.*ADR 0008/s);
  });
});
