import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/* Vercel's Preview environment holds the server's keys, and a build runs the
   install scripts of every package with them. A Dependabot branch brings
   packages nobody has read yet: CI builds it without the keys, and Vercel
   does not build it at all. */
const config = JSON.parse(
  readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8')
) as { git?: { deploymentEnabled?: Record<string, boolean> } };

describe('preview deployments', () => {
  it('are not made of a Dependabot branch', () => {
    const rules = config.git?.deploymentEnabled ?? {};
    expect(rules['dependabot/**']).toBe(false);
    /* A branch that matches any rule saying true is deployed after all. */
    expect(Object.entries(rules).filter(([, deploy]) => deploy)).toEqual([]);
  });
});
