import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

const { rpc, report } = vi.hoisted(() => ({ rpc: vi.fn(), report: vi.fn() }));

vi.mock('./auth', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));
vi.mock('./report', () => ({ report: (...args: unknown[]) => report(...args) }));

import { DEMO_COUNTS, countDemo } from './demo-count';

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ data: null, error: null });
  vi.stubEnv('VERCEL_ENV', 'production');
});

afterEach(() => vi.unstubAllEnvs());

describe('countDemo', () => {
  it('adds one to the day through count_demo', async () => {
    await countDemo('opened');
    await countDemo('asked');

    expect(rpc.mock.calls).toEqual([
      ['count_demo', { p_what: 'opened' }],
      ['count_demo', { p_what: 'asked' }],
    ]);
    expect(report).not.toHaveBeenCalled();
  });

  /* The e2e suite opens demo accounts against the production database from
     a dev server: counted, every CI run would be a visitor. */
  it('counts nothing off the production deployment', async () => {
    for (const env of [undefined, 'preview', 'development']) {
      if (env === undefined) delete process.env.VERCEL_ENV;
      else vi.stubEnv('VERCEL_ENV', env);
      await countDemo('opened');
    }

    expect(rpc).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  /* Before migrations/033 reaches production the function does not exist:
     the demo and the answer must go out all the same. */
  it('reports a refused count as a warning and does not throw', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'function count_demo does not exist' } });

    await expect(countDemo('opened')).resolves.toBeUndefined();

    expect(report).toHaveBeenCalledWith(expect.any(Error), {
      route: 'demo/session',
      level: 'warning',
    });
  });

  it('reports a failed request as a warning and does not throw', async () => {
    rpc.mockRejectedValue(new Error('connection reset'));

    await expect(countDemo('asked')).resolves.toBeUndefined();

    expect(report).toHaveBeenCalledWith(expect.any(Error), { route: 'ai/ask', level: 'warning' });
  });
});

describe('the counts in the database (033)', () => {
  const sql = readFileSync(
    new URL('../../../migrations/033_count_demo_days.sql', import.meta.url),
    'utf8'
  );

  /* A count the function does not know raises 22023, which countDemo would
     only report: the code and the migration name the same two. */
  it('are the counts the code asks for', () => {
    const named = [...sql.matchAll(/p_what = '([a-z]+)'/g)].map((match) => match[1]);
    expect(named).toEqual([...DEMO_COUNTS]);
    for (const what of DEMO_COUNTS) {
      expect(sql).toMatch(new RegExp(`INSERT INTO public\\.demo_days AS d \\(day, ${what}\\)`));
    }
  });

  it('are written by the server alone, and hold no account', () => {
    expect(sql).toContain(
      'REVOKE ALL ON public.demo_days FROM PUBLIC, anon, authenticated, service_role;'
    );
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.count_demo(TEXT) FROM PUBLIC, anon, authenticated;'
    );
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.count_demo(TEXT) TO service_role;');
    const table = /CREATE TABLE IF NOT EXISTS public\.demo_days \(([\s\S]*?)\n\);/.exec(sql)?.[1];
    expect(table).toBeDefined();
    expect(table).not.toMatch(/user|account|subject|email/i);
  });
});
