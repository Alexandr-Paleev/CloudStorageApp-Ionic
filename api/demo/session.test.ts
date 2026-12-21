import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mockRequest, mockResponse } from '../../libs/server/src/test-utils';
import {
  DEMO_ADDRESS_PATTERN,
  DEMO_LIVE_LIMIT,
  DEMO_RATE_LIMIT,
  DEMO_SEED,
  DEMO_SWEEP_LIMIT,
  DEMO_SWEEP_PAGE_SIZE,
  DEMO_SWEEP_PAGES,
  DEMO_TTL_MS,
} from '../../libs/server/src/demo';

const APP_URL = 'https://app.example';

const { admin, storage, table, providers, report, rpc, later } = vi.hoisted(() => ({
  report: vi.fn(),
  /* What the route hands waitUntil, to run once the visitor has the answer. */
  later: [] as Promise<unknown>[],
  /* The erase forgets the account's AI counters (028), and a served session
     is counted (033). */
  rpc: vi.fn(async (_name: string, _args?: unknown) => ({ data: null, error: null }) as unknown),
  /* What configuredProviders() hands the sweep. Empty by default, which is a
     deployment with neither R2 nor Cloudinary configured. */
  providers: { current: {} as Record<string, unknown> },
  admin: {
    createUser: vi.fn(),
    listUsers: vi.fn(),
    deleteUser: vi.fn(),
  },
  storage: {
    upload: vi.fn(),
    createSignedUrl: vi.fn(),
    list: vi.fn(),
    remove: vi.fn(),
  },
  table: {
    calls: [] as { table: string; op: string; args?: unknown[] }[],
    folderId: 'folder-1' as string | null,
    /* The Stripe customer on every profile the erase reads: by default, an
       account that never opened a checkout. */
    customer: null as string | null,
    /* How many demo profiles the route counts after a refusal. */
    demoCount: 0,
    /* The oldest demo profile, which the route reads to make room. */
    oldest: null as { id: string; created_at: string } | null,
  },
}));

vi.mock('../../libs/server/src/auth', () => ({
  supabase: {
    auth: { admin },
    rpc: (name: string, args?: unknown) => rpc(name, args),
    storage: { from: () => storage },
    from: (name: string) => ({
      insert: (args: unknown) => {
        table.calls.push({ table: name, op: 'insert', args: [args] });
        return {
          select: () => ({
            single: () => Promise.resolve({ data: { id: table.folderId }, error: null }),
          }),
          then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null }),
        };
      },
      delete: () => ({
        eq: (column: string, value: unknown) => {
          table.calls.push({ table: name, op: 'delete', args: [column, value] });
          return Promise.resolve({ data: null, error: null });
        },
      }),
      select: (_columns?: string, options?: { count?: string }) => ({
        eq: () => ({
          limit: () =>
            Promise.resolve({ data: [{ stripe_customer_id: table.customer }], error: null }),
        }),
        // Asked for a count, the number of demo profiles; asked for rows, the
        // oldest of them.
        filter: (...args: unknown[]) => {
          if (options?.count) {
            table.calls.push({ table: name, op: 'count', args });
            return Promise.resolve({ count: table.demoCount, error: null });
          }
          return {
            order: (...order: unknown[]) => ({
              limit: () => {
                table.calls.push({ table: name, op: 'oldest', args: [...args, ...order] });
                return Promise.resolve({ data: table.oldest ? [table.oldest] : [], error: null });
              },
            }),
          };
        },
      }),
    }),
  },
}));

vi.mock('../../libs/server/src/erase-providers', () => ({
  configuredProviders: () => providers.current,
}));

vi.mock('../../libs/server/src/report', () => ({
  report: (...args: unknown[]) => report(...args),
}));

vi.mock('@vercel/functions', () => ({
  waitUntil: (promise: Promise<unknown>) => {
    later.push(promise);
  },
}));

import route from './session';

/** The route, and then what it left to run after the answer: the sweep, which
 *  most tests below read. */
async function handler(...args: Parameters<typeof route>) {
  await route(...args);
  await Promise.all(later.splice(0));
}

/** Each test uses its own address: the limiter lives in module scope and the
 *  module is imported once, so counts would otherwise leak between tests. */
let ipCounter = 0;
const post = (headers: Record<string, string> = {}) =>
  mockRequest({
    method: 'POST',
    headers: {
      origin: APP_URL,
      'x-forwarded-for': `198.51.100.${++ipCounter}`,
      ...headers,
    },
  });

const tick = (ms: number) => new Promise((done) => setTimeout(done, ms));

function seedableFetch() {
  return vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.startsWith(`${APP_URL}/demo/`)) {
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } as Response;
    }
    return {
      ok: true,
      json: async () => ({
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        expires_in: 3600,
      }),
    } as unknown as Response;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  later.length = 0;
  rpc.mockImplementation(async () => ({ data: null, error: null }));
  table.calls = [];
  table.folderId = 'folder-1';
  table.customer = null;
  table.demoCount = 0;
  table.oldest = null;
  providers.current = {};

  process.env.DEMO_ENABLED = 'true';
  process.env.SUPABASE_URL = 'https://supa.example';
  process.env.VITE_SUPABASE_ANON_KEY = 'anon-key';
  // getAppUrl takes an Origin only when it is this deployment's own address.
  process.env.VERCEL_PROJECT_PRODUCTION_URL = 'app.example';

  admin.createUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  admin.listUsers.mockResolvedValue({ data: { users: [] }, error: null });
  admin.deleteUser.mockResolvedValue({ data: null, error: null });
  storage.upload.mockResolvedValue({ data: { path: 'p' }, error: null });
  storage.createSignedUrl.mockResolvedValue({
    data: { signedUrl: 'https://supa.example/signed' },
    error: null,
  });
  storage.list.mockResolvedValue({ data: [], error: null });
  storage.remove.mockResolvedValue({ data: null, error: null });

  vi.stubGlobal('fetch', seedableFetch());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('POST /api/demo/session', () => {
  it('returns a session the browser can adopt', async () => {
    const res = mockResponse();
    await handler(post(), res);

    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({
      access_token: 'access-1',
      refresh_token: 'refresh-1',
      expires_in: 3600,
    });
  });

  it('creates a confirmed account, so the visitor never sees a verification mail', async () => {
    await handler(post(), mockResponse());

    expect(admin.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email_confirm: true, email: expect.stringMatching(/^demo-/) })
    );
  });

  it('seeds a folder and the root files the dashboard shows', async () => {
    await handler(post(), mockResponse());

    const folders = table.calls.filter((c) => c.table === 'folders' && c.op === 'insert');
    const files = table.calls.filter((c) => c.table === 'files' && c.op === 'insert');

    expect(folders).toHaveLength(1);
    expect(files.length).toBeGreaterThan(1);
    expect(files.some((c) => (c.args?.[0] as { folder_id?: string }).folder_id === null)).toBe(
      true
    );
    expect(
      files.some((c) => (c.args?.[0] as { folder_id?: string }).folder_id === 'folder-1')
    ).toBe(true);
  });

  it('records the real byte length, so the storage meter is not fiction', async () => {
    await handler(post(), mockResponse());

    const file = table.calls.find((c) => c.table === 'files')?.args?.[0] as { size: number };
    expect(file.size).toBe(3);
  });

  it.each(['capacitor://localhost', 'https://elsewhere.example'])(
    'seeds from this deployment, not from the Origin %s',
    async (origin) => {
      // A shell sends its own origin, and a plain request can claim any. The
      // assets used to be fetched from whichever it was.
      await handler(post({ origin }), mockResponse());

      const seeded = vi
        .mocked(fetch)
        .mock.calls.map(([input]) => String(input))
        .filter((url) => url.includes('/demo/'));

      expect(seeded.length).toBeGreaterThan(0);
      expect(seeded.every((url) => url.startsWith(`${APP_URL}/demo/`))).toBe(true);
    }
  );

  describe('the search index the seed comes with', () => {
    const INDEX_URL = `${APP_URL}/demo/search-index.json`;
    const entry = {
      summary: 'A sample electricity bill.',
      tags: ['electricity', 'bill'],
      summary_model: '@cf/mistralai/mistral-small-3.1-24b-instruct',
      embedding: [0.5, -0.25],
      pieces: [
        { content: 'Importe total a pagar: 86,40 euros.', embedding: [0.1, 0.2] },
        { content: 'Fecha de cargo: 15 de abril.', embedding: [0.3, 0.4] },
      ],
    };

    /** The seed assets as before, and an index made with `model`. */
    function withIndex(model: string) {
      const base = seedableFetch();
      const fetchMock = vi.fn(async (input: string | URL) => {
        if (String(input) === INDEX_URL) {
          return {
            ok: true,
            json: async () => ({ model, files: { 'electricity-bill-march-2026.txt': entry } }),
          } as unknown as Response;
        }
        return base(input);
      });
      vi.stubGlobal('fetch', fetchMock);
      return fetchMock;
    }

    beforeEach(() => {
      // The free path, which embeds with bge-m3.
      process.env.CLOUDFLARE_AI_TOKEN = 'cf-test';
      process.env.CLOUDFLARE_ACCOUNT_ID = 'abc123';
      delete process.env.ANTHROPIC_API_KEY;
      delete process.env.VOYAGE_API_KEY;
    });

    afterEach(() => {
      delete process.env.CLOUDFLARE_AI_TOKEN;
      delete process.env.CLOUDFLARE_ACCOUNT_ID;
    });

    it('writes the row of each indexed file, under the model that made it', async () => {
      // /api/ai/index refuses demo accounts, so without these rows a demo
      // search would find nothing.
      withIndex('@cf/baai/bge-m3');

      await handler(post(), mockResponse());

      const rows = table.calls.filter((c) => c.table === 'file_embeddings' && c.op === 'insert');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.args?.[0]).toMatchObject({
        file_id: 'folder-1',
        user_id: 'user-1',
        summary: entry.summary,
        tags: entry.tags,
        summary_model: entry.summary_model,
        embedding: '[0.5,-0.25]',
        embedding_model: '@cf/baai/bge-m3',
      });
    });

    it('fetches the index while the account is being made, not after', async () => {
      const events: string[] = [];
      const fetchMock = withIndex('@cf/baai/bge-m3');
      const base = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (input: string | URL) => {
        if (String(input) === INDEX_URL) events.push('index');
        return base(input);
      });
      admin.createUser.mockImplementation(async () => {
        await tick(10);
        events.push('created');
        return { data: { user: { id: 'user-1' } }, error: null };
      });

      await handler(post(), mockResponse());

      expect(events).toEqual(['index', 'created']);
    });

    /* The pieces a question is answered from (ADR 0019): a demo cannot index,
       so without them a demo's questions would have nothing to read. */
    it('writes the pieces of each indexed file, in order, under the model', async () => {
      withIndex('@cf/baai/bge-m3');

      await handler(post(), mockResponse());

      const inserts = table.calls.filter((c) => c.table === 'file_chunks' && c.op === 'insert');
      expect(inserts).toHaveLength(1);
      expect(inserts[0]!.args?.[0]).toEqual([
        {
          file_id: 'folder-1',
          chunk_index: 0,
          user_id: 'user-1',
          content: 'Importe total a pagar: 86,40 euros.',
          embedding: '[0.1,0.2]',
          embedding_model: '@cf/baai/bge-m3',
        },
        {
          file_id: 'folder-1',
          chunk_index: 1,
          user_id: 'user-1',
          content: 'Fecha de cargo: 15 de abril.',
          embedding: '[0.3,0.4]',
          embedding_model: '@cf/baai/bge-m3',
        },
      ]);
    });

    it('writes none when this deployment searches with another model', async () => {
      withIndex('voyage-4');

      await handler(post(), mockResponse());

      expect(table.calls.filter((c) => c.table === 'file_embeddings')).toHaveLength(0);
      expect(table.calls.filter((c) => c.table === 'file_chunks')).toHaveLength(0);
      expect(table.calls.filter((c) => c.table === 'files').length).toBeGreaterThan(1);
    });

    it('does not even fetch the index when there is no model to search with', async () => {
      delete process.env.CLOUDFLARE_AI_TOKEN;
      const fetchMock = withIndex('@cf/baai/bge-m3');

      const res = mockResponse();
      await handler(post(), res);

      expect(res.statusCode).toBe(201);
      expect(fetchMock.mock.calls.map(([input]) => String(input))).not.toContain(INDEX_URL);
      expect(table.calls.filter((c) => c.table === 'file_embeddings')).toHaveLength(0);
    });
  });

  it('still hands over a session when a seed asset is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.startsWith(`${APP_URL}/demo/`)) return { ok: false } as Response;
        return {
          ok: true,
          json: async () => ({ access_token: 'access-1', refresh_token: 'refresh-1' }),
        } as unknown as Response;
      })
    );

    const res = mockResponse();
    await handler(post(), res);

    expect(res.statusCode).toBe(201);
    expect(table.calls.filter((c) => c.table === 'files')).toHaveLength(0);
  });

  it('sweeps expired demo accounts and leaves everything else alone', async () => {
    const old = new Date(Date.now() - DEMO_TTL_MS - 1000).toISOString();
    const fresh = new Date().toISOString();
    admin.listUsers.mockResolvedValue({
      data: {
        users: [
          { id: 'stale', email: 'demo-1-a@example.com', created_at: old },
          { id: 'young', email: 'demo-2-b@example.com', created_at: fresh },
          { id: 'real', email: 'someone@example.com', created_at: old },
          { id: 'e2e', email: 'e2e-1@example.com', created_at: old },
          // A person whose address begins like a demo's, at a domain they can confirm.
          { id: 'person', email: 'demo-anna@company.com', created_at: old },
        ],
      },
      error: null,
    });

    await handler(post(), mockResponse());

    expect(admin.deleteUser).toHaveBeenCalledTimes(1);
    expect(admin.deleteUser).toHaveBeenCalledWith('stale');
  });

  it('removes an expired account rows-first, so nothing is orphaned', async () => {
    admin.listUsers.mockResolvedValue({
      data: {
        users: [
          {
            id: 'stale',
            email: 'demo-1-a@example.com',
            created_at: new Date(Date.now() - DEMO_TTL_MS - 1000).toISOString(),
          },
        ],
      },
      error: null,
    });
    storage.list.mockResolvedValue({ data: [{ name: '1_a.png' }], error: null });

    await handler(post(), mockResponse());

    expect(storage.remove).toHaveBeenCalledWith(['stale/1_a.png']);
    const deletions = table.calls.filter((c) => c.op === 'delete').map((c) => c.table);
    expect(deletions).toEqual(['files', 'folders']);
  });

  it('erases an expired account from R2 and Cloudinary too, not only Supabase Storage', async () => {
    // Images go to Cloudinary by default. The sweep used to stop at Supabase
    // Storage, so every image a visitor uploaded outlived the account.
    const eraseR2 = vi.fn().mockResolvedValue(undefined);
    const eraseCloudinary = vi.fn().mockResolvedValue(undefined);
    providers.current = { eraseR2, eraseCloudinary };
    admin.listUsers.mockResolvedValue({
      data: {
        users: [
          {
            id: 'stale',
            email: 'demo-1-a@example.com',
            created_at: new Date(Date.now() - DEMO_TTL_MS - 1000).toISOString(),
          },
        ],
      },
      error: null,
    });

    await handler(post(), mockResponse());

    expect(eraseR2).toHaveBeenCalledWith('stale');
    expect(eraseCloudinary).toHaveBeenCalledWith('stale');
    expect(admin.deleteUser).toHaveBeenCalledWith('stale');
  });

  /* The demo hands every visitor a test-mode checkout. Closing the customer
     lived in DELETE /api/account alone, so the sweep erased accounts that had
     opened one and left their customers in Stripe. */
  it('closes an expired account\u2019s Stripe customer before erasing it', async () => {
    const closeBilling = vi.fn().mockResolvedValue(undefined);
    providers.current = { closeBilling };
    table.customer = 'cus_demo';
    admin.listUsers.mockResolvedValue({
      data: {
        users: [
          {
            id: 'stale',
            email: 'demo-1-a@example.com',
            created_at: new Date(Date.now() - DEMO_TTL_MS - 1000).toISOString(),
          },
        ],
      },
      error: null,
    });

    await handler(post(), mockResponse());

    expect(closeBilling).toHaveBeenCalledWith('cus_demo');
    expect(closeBilling.mock.invocationCallOrder[0]!).toBeLessThan(
      admin.deleteUser.mock.invocationCallOrder[0]!
    );
  });

  it('keeps sweeping when one expired account will not go', async () => {
    const old = new Date(Date.now() - DEMO_TTL_MS - 1000).toISOString();
    admin.listUsers.mockResolvedValue({
      data: {
        users: [
          { id: 'stuck', email: 'demo-1-a@example.com', created_at: old },
          { id: 'stale', email: 'demo-2-b@example.com', created_at: old },
        ],
      },
      error: null,
    });
    admin.deleteUser
      .mockResolvedValueOnce({ data: null, error: { message: 'user not found' } })
      .mockResolvedValueOnce({ data: null, error: null });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = mockResponse();
    await handler(post(), res);

    expect(admin.deleteUser).toHaveBeenCalledWith('stuck');
    expect(admin.deleteUser).toHaveBeenCalledWith('stale');
    expect(res.statusCode).toBe(201);
  });

  describe('reading the accounts a page at a time', () => {
    const old = () => new Date(Date.now() - DEMO_TTL_MS - 1000).toISOString();

    /** A full page of accounts the sweep must leave alone. */
    const people = (page: number) =>
      Array.from({ length: DEMO_SWEEP_PAGE_SIZE }, (_, i) => ({
        id: `person-${page}-${i}`,
        email: `person-${page}-${i}@company.com`,
        created_at: new Date().toISOString(),
      }));

    /* The admin API answers newest first. The sweep read the first page only,
       so a demo account with two hundred newer accounts in front of it was
       never looked at again. */
    it('finds an expired account past the first page', async () => {
      admin.listUsers.mockImplementation(async ({ page }: { page: number }) => ({
        data: {
          users:
            page < 3
              ? people(page)
              : [{ id: 'stale', email: 'demo-1-a@example.com', created_at: old() }],
        },
        error: null,
      }));

      await handler(post(), mockResponse());

      expect(admin.listUsers.mock.calls.map(([args]) => args)).toEqual([
        { page: 1, perPage: DEMO_SWEEP_PAGE_SIZE },
        { page: 2, perPage: DEMO_SWEEP_PAGE_SIZE },
        { page: 3, perPage: DEMO_SWEEP_PAGE_SIZE },
      ]);
      expect(admin.deleteUser).toHaveBeenCalledWith('stale');
    });

    it('stops reading once it has as many as it will erase', async () => {
      admin.listUsers.mockImplementation(async ({ page }: { page: number }) => ({
        data: {
          users: Array.from({ length: DEMO_SWEEP_PAGE_SIZE }, (_, i) => ({
            id: `stale-${page}-${i}`,
            email: `demo-${page}${i}-a@example.com`,
            created_at: old(),
          })),
        },
        error: null,
      }));

      await handler(post(), mockResponse());

      expect(admin.listUsers).toHaveBeenCalledTimes(1);
      expect(admin.deleteUser).toHaveBeenCalledTimes(DEMO_SWEEP_LIMIT);
    });

    /* The function is held while it reads. Newest first, an account expires near
       the front, so the bound costs nothing until two thousand accounts are made
       in a day. */
    it('gives up after DEMO_SWEEP_PAGES full pages', async () => {
      admin.listUsers.mockImplementation(async ({ page }: { page: number }) => ({
        data: { users: people(page) },
        error: null,
      }));

      const res = mockResponse();
      await handler(post(), res);

      expect(admin.listUsers).toHaveBeenCalledTimes(DEMO_SWEEP_PAGES);
      expect(admin.deleteUser).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(201);
    });

    it('erases what it found before a page failed', async () => {
      admin.listUsers
        .mockResolvedValueOnce({
          data: {
            users: [
              ...people(1).slice(1),
              { id: 'stale', email: 'demo-1-a@example.com', created_at: old() },
            ],
          },
          error: null,
        })
        .mockResolvedValueOnce({ data: { users: [] }, error: { message: 'admin API hiccup' } });

      await handler(post(), mockResponse());

      expect(admin.listUsers).toHaveBeenCalledTimes(2);
      expect(admin.deleteUser).toHaveBeenCalledWith('stale');
    });
  });

  /* The only record that anyone opened the demo: the account goes within a
     day, and its AI counters with it (migrations/033). */
  it('counts a served session, once', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    await handler(post(), mockResponse());

    expect(rpc.mock.calls.filter(([name]) => name === 'count_demo')).toEqual([
      ['count_demo', { p_what: 'opened' }],
    ]);
  });

  /* Awaited, the count cost the visitor a round trip to the database. Slowed
     here: awaited, it comes before the answer; left to no one, it is still
     running when what waitUntil holds is done. */
  it('answers before the count is written, and hands the count to waitUntil', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const events: string[] = [];
    rpc.mockImplementation(async (name: string) => {
      if (name === 'count_demo') {
        await new Promise((resolve) => setTimeout(resolve, 20));
        events.push('counted');
      }
      return { data: null, error: null };
    });
    const res = mockResponse();
    const json = res.json.bind(res);
    res.json = (payload: unknown) => {
      events.push('answered');
      return json(payload);
    };

    await route(post(), res);

    expect(res.statusCode).toBe(201);
    expect(events).toEqual(['answered']);

    await Promise.all(later);
    expect(events).toEqual(['answered', 'counted']);
  });

  it('serves the visitor when the count cannot be written', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    rpc.mockImplementation(async (name: string) =>
      name === 'count_demo'
        ? { data: null, error: { message: 'function count_demo does not exist' } }
        : { data: null, error: null }
    );

    const res = mockResponse();
    await handler(post(), res);

    expect(res.statusCode).toBe(201);
    expect(report).toHaveBeenCalledWith(expect.any(Error), {
      route: 'demo/session',
      level: 'warning',
    });
  });

  /* Swallowed, so that the visitor is served, but not in silence: a sweep
     that cannot list the accounts erases nothing, day after day, and the
     first sign would otherwise be a full demo. */
  it('serves the visitor even when the sweep fails, and reports it', async () => {
    admin.listUsers.mockRejectedValue(new Error('admin API down'));

    const res = mockResponse();
    await handler(post(), res);

    expect(res.statusCode).toBe(201);
    expect(report).toHaveBeenCalledWith(expect.any(Error), {
      route: 'demo/sweep',
      level: 'warning',
    });
  });

  it('reports a sweep the admin API refuses to list for', async () => {
    admin.listUsers.mockResolvedValue({ data: { users: [] }, error: new Error('not allowed') });

    const res = mockResponse();
    await handler(post(), res);

    expect(res.statusCode).toBe(201);
    expect(report).toHaveBeenCalledWith(expect.any(Error), {
      route: 'demo/sweep',
      level: 'warning',
    });
  });

  it('refuses one session past the limit from the same address within the hour', async () => {
    const ip = '203.0.113.77';
    for (let i = 0; i < DEMO_RATE_LIMIT; i++) {
      const res = mockResponse();
      await handler(
        mockRequest({ method: 'POST', headers: { origin: APP_URL, 'x-forwarded-for': ip } }),
        res
      );
      expect(res.statusCode).toBe(201);
    }

    const res = mockResponse();
    await handler(
      mockRequest({ method: 'POST', headers: { origin: APP_URL, 'x-forwarded-for': ip } }),
      res
    );
    expect(res.statusCode).toBe(429);
  });

  it('looks like a route that does not exist when the demo is switched off', async () => {
    delete process.env.DEMO_ENABLED;

    const res = mockResponse();
    await handler(post(), res);

    expect(res.statusCode).toBe(404);
    expect(admin.createUser).not.toHaveBeenCalled();
  });

  it('rejects anything but POST', async () => {
    const res = mockResponse();
    await handler(mockRequest({ method: 'GET' }), res);

    expect(res.statusCode).toBe(405);
    expect(res.setHeader).toHaveBeenCalledWith('Allow', 'POST');
  });

  it('answers 500 without leaking the reason when the account cannot be created', async () => {
    admin.createUser.mockResolvedValue({ data: null, error: { message: 'quota exceeded' } });
    table.demoCount = DEMO_LIVE_LIMIT - 1;
    // Old enough to give its place up, and still not taken: the demo is not full.
    table.oldest = {
      id: 'demo-old',
      created_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
    };

    const res = mockResponse();
    await handler(post(), res);

    expect(res.statusCode).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('quota exceeded');
    expect(admin.deleteUser).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalledWith('count_demo', expect.anything());
  });

  it('says the demo is full when the database holds as many demo accounts as it allows', async () => {
    // What the admin API makes of the refusal in migrations/019.
    admin.createUser.mockResolvedValue({
      data: null,
      error: { message: 'Database error creating new user' },
    });
    table.demoCount = DEMO_LIVE_LIMIT;

    const res = mockResponse();
    await handler(post(), res);

    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({
      message: 'The demo is full right now. Try again later, or create an account.',
    });
    expect(table.calls).toContainEqual({
      table: 'profiles',
      op: 'count',
      args: ['email', 'match', DEMO_ADDRESS_PATTERN],
    });
  });

  /* Twenty places, a day each, and an address may open twenty an hour: one
     script could hold every place for the day. A place held for an hour goes
     to whoever asks next. */
  describe('when the demo is full', () => {
    const FULL = { data: null, error: { message: 'Database error creating new user' } };
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

    beforeEach(() => {
      table.demoCount = DEMO_LIVE_LIMIT;
    });

    it('erases the oldest demo account once it is an hour old, and opens the session in its place', async () => {
      table.oldest = { id: 'demo-old', created_at: minutesAgo(61) };
      admin.createUser
        .mockResolvedValueOnce(FULL)
        .mockResolvedValueOnce({ data: { user: { id: 'user-2' } }, error: null });

      const res = mockResponse();
      await handler(post(), res);

      expect(res.statusCode).toBe(201);
      expect(admin.deleteUser).toHaveBeenCalledWith('demo-old');
      expect(admin.createUser).toHaveBeenCalledTimes(2);
      // Only a demo account, the oldest first.
      expect(table.calls).toContainEqual({
        table: 'profiles',
        op: 'oldest',
        args: ['email', 'match', DEMO_ADDRESS_PATTERN, 'created_at', { ascending: true }],
      });
    });

    it('leaves a demo account younger than an hour where it is, and says the demo is full', async () => {
      table.oldest = { id: 'demo-recent', created_at: minutesAgo(59) };
      admin.createUser.mockResolvedValue(FULL);

      const res = mockResponse();
      await handler(post(), res);

      expect(res.statusCode).toBe(503);
      expect(admin.deleteUser).not.toHaveBeenCalled();
      expect(admin.createUser).toHaveBeenCalledTimes(1);
    });

    it('says the demo is full when the account that would make room will not go, and reports it', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      table.oldest = { id: 'demo-old', created_at: minutesAgo(120) };
      admin.createUser.mockResolvedValue(FULL);
      admin.deleteUser.mockResolvedValue({ data: null, error: { message: 'User not found' } });

      const res = mockResponse();
      await handler(post(), res);

      expect(res.statusCode).toBe(503);
      expect(admin.createUser).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledWith(expect.any(Error), {
        route: 'demo/session',
        userId: 'demo-old',
        level: 'warning',
      });
    });

    /* Another request's sweep, after its answer, can free a place between
       this one's refusal and its count: this request's own sweep then finds
       nothing to erase, and it answered 500 with a place free. */
    it('asks again when a place came free after the refusal, by another request', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      table.demoCount = DEMO_LIVE_LIMIT - 1;
      admin.createUser
        .mockResolvedValueOnce(FULL)
        .mockResolvedValue({ data: { user: { id: 'user-2' } }, error: null });

      const res = mockResponse();
      await handler(post(), res);

      expect(res.statusCode).toBe(201);
      expect(admin.createUser).toHaveBeenCalledTimes(2);
      expect(report).not.toHaveBeenCalled();
    });

    it('says the demo is full when another visitor took the place it made', async () => {
      table.oldest = { id: 'demo-old', created_at: minutesAgo(120) };
      admin.createUser.mockResolvedValue(FULL);

      const res = mockResponse();
      await handler(post(), res);

      expect(res.statusCode).toBe(503);
      expect(admin.deleteUser).toHaveBeenCalledWith('demo-old');
      expect(admin.createUser).toHaveBeenCalledTimes(2);
    });
  });

  /* Measured on production on 14.12.2026: 7.2 seconds before the visitor had
     a session, 2 to 4.5 of them the seed's files written one after another,
     and the sweep ahead of everything. What can run at once now does, and
     the sweep runs after the answer. */
  describe('what the visitor waits for', () => {
    const expired = (id: string) => ({
      id,
      email: `demo-${id.length}-${id}@example.com`,
      created_at: new Date(Date.now() - DEMO_TTL_MS - 1000).toISOString(),
    });

    /** Counts calls in flight at once, each held a few milliseconds. */
    function overlap<T>(answer: T) {
      const seen = { now: 0, most: 0 };
      const fn = async () => {
        seen.most = Math.max(seen.most, ++seen.now);
        await tick(5);
        seen.now--;
        return answer;
      };
      return { seen, fn };
    }

    it('writes every seed file at once, not one after another', async () => {
      const { seen, fn } = overlap({ data: { path: 'p' }, error: null });
      storage.upload.mockImplementation(fn);

      await handler(post(), mockResponse());

      expect(seen.most).toBe(DEMO_SEED.length);
    });

    it('dates the rows in the seed\u2019s order, so the dashboard lists them as before', async () => {
      // The first file lands last: the order must not be the order of arrival.
      storage.upload.mockImplementation(async (path: string) => {
        await tick(path.includes(DEMO_SEED[0]!.name) ? 20 : 1);
        return { data: { path }, error: null };
      });

      await handler(post(), mockResponse());

      const rows = table.calls
        .filter((c) => c.table === 'files' && c.op === 'insert')
        .map((c) => c.args?.[0] as { name: string; created_at?: string });
      const dates = DEMO_SEED.map((item) => rows.find((r) => r.name === item.name)?.created_at);
      expect(dates.every((d) => typeof d === 'string')).toBe(true);
      expect([...dates].sort()).toEqual(dates);
      expect(new Set(dates).size).toBe(DEMO_SEED.length);
    });

    it('erases the expired accounts at once', async () => {
      admin.listUsers.mockResolvedValue({
        data: { users: [expired('a'), expired('bb'), expired('ccc')] },
        error: null,
      });
      const { seen, fn } = overlap({ data: null, error: null });
      admin.deleteUser.mockImplementation(fn);

      await handler(post(), mockResponse());

      expect(admin.deleteUser).toHaveBeenCalledTimes(3);
      expect(seen.most).toBe(3);
    });

    /* Beside the visitor's own work it was not free: the session measured
       after the first change erased expired accounts and took as long as one
       that erased none. */
    it('answers before the sweep reads a single account, and hands it to waitUntil', async () => {
      const events: string[] = [];
      admin.listUsers.mockImplementation(async () => {
        events.push('listed');
        return { data: { users: [expired('a')] }, error: null };
      });
      admin.deleteUser.mockImplementation(async () => {
        events.push('erased');
        return { data: null, error: null };
      });
      const res = mockResponse();
      const json = res.json.bind(res);
      res.json = (payload: unknown) => {
        events.push('answered');
        return json(payload);
      };

      await route(post(), res);

      expect(res.statusCode).toBe(201);
      expect(events).toEqual(['answered', 'listed']);
      // The day's count, then the sweep.
      expect(later).toHaveLength(2);

      await Promise.all(later);
      expect(events).toEqual(['answered', 'listed', 'erased']);
    });

    it.each([
      [
        'the account cannot be signed in',
        () => {
          vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL) =>
              String(input).startsWith(`${APP_URL}/demo/`)
                ? ({ ok: false } as Response)
                : ({
                    ok: true,
                    json: async () => ({ error: 'invalid_grant' }),
                  } as unknown as Response)
            )
          );
        },
      ],
      [
        'the address is not this deployment\u2019s and none is set',
        () => {
          delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
        },
      ],
    ])('sweeps after the answer when %s too', async (_case, arrange) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      arrange();
      admin.listUsers.mockResolvedValue({ data: { users: [expired('a')] }, error: null });

      const res = mockResponse();
      await handler(post(), res);

      expect(res.statusCode).toBe(500);
      expect(admin.deleteUser).toHaveBeenCalledWith('a');
    });

    it('asks for the account again when the sweep freed a place it was refused for', async () => {
      table.demoCount = DEMO_LIVE_LIMIT;
      admin.listUsers.mockImplementation(async () => {
        await tick(10);
        return { data: { users: [expired('a')] }, error: null };
      });
      admin.createUser
        .mockResolvedValueOnce({
          data: null,
          error: { message: 'Database error creating new user' },
        })
        .mockResolvedValueOnce({ data: { user: { id: 'user-2' } }, error: null });

      const res = mockResponse();
      await handler(post(), res);

      expect(res.statusCode).toBe(201);
      expect(admin.deleteUser).toHaveBeenCalledWith('a');
      expect(admin.createUser).toHaveBeenCalledTimes(2);
      // The place came from the sweep: nothing younger was taken for it.
      expect(table.calls.some((c) => c.op === 'oldest')).toBe(false);
    });

    it('sweeps once when a refusal has swept already, the full demo\u2019s answer included', async () => {
      table.demoCount = DEMO_LIVE_LIMIT;
      admin.createUser.mockResolvedValue({
        data: null,
        error: { message: 'Database error creating new user' },
      });

      const res = mockResponse();
      await route(post(), res);

      expect(res.statusCode).toBe(503);
      expect(admin.listUsers).toHaveBeenCalledTimes(1);
      expect(later).toHaveLength(0);
    });
  });
});
