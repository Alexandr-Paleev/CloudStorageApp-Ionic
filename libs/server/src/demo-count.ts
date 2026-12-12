/**
 * The day's count of demo accounts opened, and of questions they ask
 * (migrations/033). Nothing else can say whether anyone opens the demo: an
 * account and its AI counters are erased within a day, Supabase does not
 * write the Auth log to the database, and the analytics start only after a
 * visitor says yes.
 */

import { report } from './report';

/** What count_demo() counts; migrations/033 names the same two. */
export const DEMO_COUNTS = ['opened', 'asked'] as const;
export type DemoCount = (typeof DEMO_COUNTS)[number];

/**
 * Adds one to the day's count, on the production deployment alone: the e2e
 * suite opens demo accounts against the same database from a dev server
 * (e2e/demo.spec.ts), and a preview is not the site anyone visits. Never
 * throws: a count that cannot be written is a warning in Sentry, and the
 * demo or the answer goes out as it would have.
 */
export async function countDemo(what: DemoCount): Promise<void> {
  if (process.env.VERCEL_ENV !== 'production') return;
  try {
    /* Loaded here, not at the top, as ai-meter.ts does: auth.ts creates its
       client on import and needs the server's variables. */
    const { supabase } = await import('./auth');
    const { error } = await supabase.rpc('count_demo', { p_what: what });
    if (error) throw new Error(`Could not count a demo ${what}: ${error.message}`);
  } catch (error) {
    await report(error, {
      route: what === 'opened' ? 'demo/session' : 'ai/ask',
      level: 'warning',
    });
  }
}
