import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  DEMO_ADDRESS_PATTERN,
  DEMO_EMAIL_PREFIX,
  DEMO_EVICT_AFTER_MS,
  DEMO_LIVE_LIMIT,
  DEMO_SEED,
  DEMO_STORAGE_LIMIT,
  DEMO_TTL_MS,
  demoEmail,
  demoPassword,
  demoStoragePath,
  givesUpItsPlace,
  isDemoEmail,
  isExpiredDemoUser,
} from './demo';
import { CHUNK_SIZE, EMBEDDING_DIMENSIONS, MAX_PIECES_PER_FILE, planFor } from '../../core/src/ai';
import { CF_EMBEDDING_MODEL, CF_TEXT_MODEL, CF_VISION_MODEL } from './cloudflare-ai';
import type { DemoSearchIndex } from './demo-search-index';
import { piecesOf } from './pieces';
import { decodeText } from './decode-text';

describe('demoEmail', () => {
  it('carries the prefix the sweep looks for', () => {
    expect(demoEmail(1_700_000_000_000, () => 0.5)).toMatch(new RegExp(`^${DEMO_EMAIL_PREFIX}`));
  });

  it('does not collide when two visitors arrive in the same millisecond', () => {
    const values = new Set([
      demoEmail(1_700_000_000_000, () => 0.111111),
      demoEmail(1_700_000_000_000, () => 0.999999),
    ]);
    expect(values.size).toBe(2);
  });
});

describe('demoPassword', () => {
  it('is long enough that Supabase accepts it', () => {
    expect(demoPassword().length).toBeGreaterThanOrEqual(12);
  });

  it('has every kind of character a password policy can ask for', () => {
    const password = demoPassword();
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[0-9]/);
    expect(password).toMatch(/[^A-Za-z0-9]/);
  });

  it('does not come from Math.random', () => {
    const random = vi.spyOn(Math, 'random');
    try {
      demoPassword();
      expect(random).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
    }
  });
});

/* Which addresses it takes is libs/core/src/demo-address.test.ts. */
describe('isDemoEmail', () => {
  it('recognises every address the demo makes', () => {
    for (const random of [() => 0.5, () => 0.123456789, Math.random]) {
      expect(isDemoEmail(demoEmail(Date.now(), random))).toBe(true);
    }
  });
});

describe('isExpiredDemoUser', () => {
  const now = Date.parse('2026-08-31T12:00:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it('sweeps a demo account past its lifetime', () => {
    const user = { email: 'demo-1-a@example.com', created_at: ago(DEMO_TTL_MS + 1000) };
    expect(isExpiredDemoUser(user, now)).toBe(true);
  });

  it('leaves a demo account that is still young', () => {
    const user = { email: 'demo-1-a@example.com', created_at: ago(DEMO_TTL_MS - 1000) };
    expect(isExpiredDemoUser(user, now)).toBe(false);
  });

  it('never touches a real account, however old', () => {
    const user = { email: 'someone@example.com', created_at: ago(DEMO_TTL_MS * 365) };
    expect(isExpiredDemoUser(user, now)).toBe(false);
  });

  it('never touches a real account whose name happens to begin like a demo', () => {
    const user = { email: 'demo-anna@company.com', created_at: ago(DEMO_TTL_MS * 2) };
    expect(isExpiredDemoUser(user, now)).toBe(false);
  });

  it('leaves a row whose created_at is missing or unparsable', () => {
    expect(isExpiredDemoUser({ email: 'demo-1-a@example.com' }, now)).toBe(false);
    expect(isExpiredDemoUser({ email: 'demo-1-a@example.com', created_at: 'nope' }, now)).toBe(
      false
    );
  });
});

describe('givesUpItsPlace', () => {
  const now = Date.parse('2026-11-05T12:00:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it('gives a place held for more than an hour to a visitor who finds the demo full', () => {
    expect(givesUpItsPlace(ago(DEMO_EVICT_AFTER_MS + 1000), now)).toBe(true);
  });

  it('keeps a place held for less, which is a demo likely still in use', () => {
    expect(givesUpItsPlace(ago(DEMO_EVICT_AFTER_MS - 1000), now)).toBe(false);
  });

  it('keeps a place whose time cannot be read', () => {
    expect(givesUpItsPlace('nope', now)).toBe(false);
  });

  /* Shorter than the sweep's day, or nothing would ever be taken; at least
     the hour a demo needs, or a visitor would lose one in use. */
  it('is an hour, between a demo in use and the sweep', () => {
    expect(DEMO_EVICT_AFTER_MS).toBe(60 * 60 * 1000);
    expect(DEMO_EVICT_AFTER_MS).toBeLessThan(DEMO_TTL_MS);
  });
});

describe('demoStoragePath', () => {
  it('puts the owner in the first segment, which is what migration 006 checks', () => {
    expect(demoStoragePath('user-1', 'a.png', 111)).toBe('user-1/111_a.png');
  });

  it('replaces the characters supabase-storage.service.ts replaces', () => {
    expect(demoStoragePath('user-1', 'Welcome to Cloud Storage.pdf', 111)).toBe(
      'user-1/111_Welcome_to_Cloud_Storage.pdf'
    );
  });
});

describe('DEMO_SEED', () => {
  it('shows files on the dashboard and proves folder scoping', () => {
    expect(DEMO_SEED.some((f) => f.location === 'root')).toBe(true);
    expect(DEMO_SEED.some((f) => f.location === 'folder')).toBe(true);
  });

  it('names assets that exist under public/demo', async () => {
    const { existsSync } = await import('node:fs');
    for (const item of DEMO_SEED) {
      expect(existsSync(new URL(`../../../public/demo/${item.asset}`, import.meta.url))).toBe(true);
    }
  });

  it('comes indexed by the models the free path runs, every file it can read', () => {
    /* public/demo/search-index.json is made by libs/server/scripts/demo-search-index.ts.
       A change of the free path's models, or of the seed, without running it
       again would seed rows the search cannot use, or none for a new file. */
    const index = JSON.parse(
      readFileSync(new URL('../../../public/demo/search-index.json', import.meta.url), 'utf8')
    ) as DemoSearchIndex;

    expect(index.model).toBe(CF_EMBEDDING_MODEL);
    const readable = DEMO_SEED.filter((item) => {
      const plan = planFor({
        name: item.name,
        type: item.type,
        size: 1,
        storage_type: 'supabase_storage',
      });
      // A PDF too: the free path reads one's text with toMarkdown (ADR 0019).
      return plan.kind !== 'skip';
    }).map((item) => item.asset);
    expect(Object.keys(index.files).sort()).toEqual([...readable].sort());

    for (const file of Object.values(index.files)) {
      expect(file.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
      expect(file.summary.length).toBeGreaterThan(0);
      expect([CF_TEXT_MODEL, CF_VISION_MODEL]).toContain(file.summary_model);
      // A caption read wrong keeps its tags in the sentence and has none.
      expect(file.summary).not.toMatch(/\btags\s*:/i);
      expect(file.tags.length).toBeGreaterThan(0);
    }
  });

  /* The pieces a question is answered from (ADR 0019), cut as /api/ai/index
     cuts a file: a text file's from its text, a picture's from its
     description. A PDF's text comes from toMarkdown, which this test cannot
     call, so its pieces are held to the limits only. */
  it('comes with each file cut into pieces as /api/ai/index cuts it', () => {
    const index = JSON.parse(
      readFileSync(new URL('../../../public/demo/search-index.json', import.meta.url), 'utf8')
    ) as DemoSearchIndex;

    for (const item of DEMO_SEED) {
      const file = index.files[item.asset];
      if (!file) continue;
      expect(file.pieces.length).toBeGreaterThan(0);
      expect(file.pieces.length).toBeLessThanOrEqual(MAX_PIECES_PER_FILE);
      for (const piece of file.pieces) {
        expect(piece.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
        expect([...piece.content].length).toBeLessThanOrEqual(CHUNK_SIZE);
      }

      const plan = planFor({
        name: item.name,
        type: item.type,
        size: 1,
        storage_type: 'supabase_storage',
      });
      const contents = file.pieces.map((piece) => piece.content);
      if (plan.kind === 'text') {
        const bytes = readFileSync(new URL(`../../../public/demo/${item.asset}`, import.meta.url));
        expect(contents).toEqual(piecesOf(decodeText(bytes), file.summary));
      }
      if (plan.kind === 'image') expect(contents).toEqual(piecesOf(null, file.summary));
    }
  });
});

/* SQL cannot import a constant: migration 019 writes both limits and the
   address a second time, and this is what notices when they stop agreeing. */
describe('what the database holds demo accounts to', () => {
  const migration = readFileSync(
    new URL('../../../migrations/019_hold_demo_storage.sql', import.meta.url),
    'utf8'
  );

  it('stores DEMO_STORAGE_LIMIT, 10 MB, in each', () => {
    expect(DEMO_STORAGE_LIMIT).toBe(10 * 1024 * 1024);
    expect(migration).toContain(`LEAST(NEW.storage_limit, ${DEMO_STORAGE_LIMIT})`);
    expect(migration).toContain(`SET storage_limit = ${DEMO_STORAGE_LIMIT}`);
  });

  /* The route tells a full demo from any other refusal by counting again,
     so its count and the trigger's have to agree on both the number and
     the accounts. */
  it('lets DEMO_LIVE_LIMIT, 20, exist at once', () => {
    expect(DEMO_LIVE_LIMIT).toBe(20);
    expect(migration).toContain(`>= ${DEMO_LIVE_LIMIT} THEN`);
  });

  /* Postgres reads `~` with the same syntax for everything this pattern
     uses, so the trigger's pattern is run here as it is written there. */
  it('reaches the accounts isDemoEmail calls demo accounts, and no other', () => {
    const patterns = [...migration.matchAll(/email ~ '([^']+)'/g)].map((match) => match[1]);
    // Two triggers' WHEN, the count, and the update of the accounts there are.
    expect(patterns).toHaveLength(4);
    expect(new Set(patterns).size).toBe(1);
    expect(patterns[0]).toBe(DEMO_ADDRESS_PATTERN);

    const database = new RegExp(patterns[0] ?? '');
    for (const address of [
      demoEmail(),
      'demo-1700000000-ab12@example.com',
      'demo-1700000000-@example.com',
      'demo-anna@company.com',
      'demo-1700000000-AB12@example.com',
      'demo-1700000000-ab12@example.com.evil.net',
      'e2e-1700000000-ab12@example.com',
      'person@company.com',
    ]) {
      expect(database.test(address), address).toBe(isDemoEmail(address));
    }
  });

  /* Migration 032 holds the bucket itself, row or no row: each account's
     folder to its limit, and all of it to a ceiling under the 1 GB the whole
     organization has on Supabase's free plan. Every demo account there can
     be, full, has to fit under that ceiling, or anyone could fill the bucket
     without signing in. */
  it('cannot fill the Storage bucket, all of them together', () => {
    const bucket = readFileSync(
      new URL('../../../migrations/032_hold_the_storage_bucket.sql', import.meta.url),
      'utf8'
    );
    const megabytes = /v_ceiling CONSTANT BIGINT := (\d+) \* 1024 \* 1024;/.exec(bucket)?.[1];
    const ceiling = Number(megabytes) * 1024 * 1024;
    expect(ceiling).toBeLessThan(1_000_000_000);
    expect(DEMO_LIVE_LIMIT * DEMO_STORAGE_LIMIT).toBeLessThan(ceiling);

    /* Storage hands a 42501 to the browser with its own text, unless the
       text mentions row-level security: then it says only that. */
    const refusals = [...bucket.matchAll(/RAISE EXCEPTION '([^']+)'\s+USING ERRCODE = '42501'/g)];
    expect(refusals).toHaveLength(2);
    for (const [, message] of refusals) expect(message).not.toMatch(/row-level security/);
  });
});
