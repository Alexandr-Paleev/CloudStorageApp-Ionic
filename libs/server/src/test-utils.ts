import type { VercelRequest, VercelResponse } from './vercel';
import { vi } from 'vitest';

/**
 * Minimal stand-ins for the Vercel request/response pair.
 *
 * They live in libs/server rather than next to the specs because Vercel turns every
 * .ts file under api/ into its own serverless function, and the Hobby plan
 * allows twelve.
 */
export function mockRequest(overrides: Partial<VercelRequest> = {}): VercelRequest {
  return {
    method: 'POST',
    headers: { authorization: 'Bearer test-token' },
    body: {},
    query: {},
    ...overrides,
  } as VercelRequest;
}

/**
 * A request whose body can only be read as a stream.
 *
 * The Stripe webhook verifies its signature against the raw bytes, so it
 * consumes `req` with `for await` rather than touching `req.body`.
 */
export function mockRawRequest(
  raw: string | Buffer,
  overrides: Partial<VercelRequest> = {}
): VercelRequest {
  const buf = typeof raw === 'string' ? Buffer.from(raw) : raw;
  const req = mockRequest(overrides) as VercelRequest & {
    [Symbol.asyncIterator]: () => AsyncGenerator<Buffer>;
  };
  req[Symbol.asyncIterator] = async function* () {
    yield buf;
  };
  return req;
}

export interface MockResponse extends VercelResponse {
  /** Status passed to res.status(); 0 means the handler never answered */
  statusCode: number;
  /** Body passed to res.json() */
  body: unknown;
  /** Everything passed to res.write(), in order: a streamed answer */
  written: string[];
  /** True once the handler called res.end(), as Node's own flag is */
  writableEnded: boolean;
  /** The connection closing, as it does when the browser goes away */
  disconnect(): void;
}

export function mockResponse(): MockResponse {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
    written: [] as string[],
    write(chunk: string) {
      res.written.push(chunk);
      return true;
    },
    setHeader: vi.fn(),
    writableEnded: false,
    end: vi.fn(() => {
      res.writableEnded = true;
      res.closeListeners.forEach((listener) => listener());
    }),
    closeListeners: [] as (() => void)[],
    on(event: string, listener: () => void) {
      if (event === 'close') res.closeListeners.push(listener);
      return res;
    },
    disconnect() {
      res.closeListeners.forEach((listener) => listener());
    },
  };
  return res as unknown as MockResponse;
}

/**
 * Stands in for the Supabase client, resolving whatever the table is mapped to.
 *
 * Query builders are chainable and thenable, so `.from(t).select().eq().limit()`
 * and `.from(t).select().eq().range()` both settle on the same canned answer —
 * the handlers only care about `{ data, error }` at the end of the chain.
 */
export type TableAnswer = {
  data?: unknown[] | null;
  error?: { message: string } | null;
  /** How many rows there are in all. The rows given, unless it says more. */
  count?: number;
};

/** `args` is present only when the call carried any — so a bare `.delete()`
 *  still matches `{ table, op }` exactly. */
export type RecordedCall = { table: string; op: string; args?: unknown[] };

export function mockSupabase(tables: Record<string, TableAnswer | TableAnswer[]>) {
  const calls: RecordedCall[] = [];
  const pending: Record<string, TableAnswer[]> = {};

  for (const [table, answer] of Object.entries(tables)) {
    pending[table] = Array.isArray(answer) ? [...answer] : [answer];
  }

  function answerFor(table: string): TableAnswer {
    const queue = pending[table];
    if (!queue || queue.length === 0) return { data: [], error: null };
    // Repeat the last answer once the queue runs dry: paged reads call the same
    // table twice and the second page is expected to come back short.
    const next = queue.length === 1 ? queue[0] : queue.shift();
    // The guard above proved the queue is not empty; the compiler cannot see
    // that through an index, and an empty answer is the right fallback anyway.
    return next ?? { data: [], error: null };
  }

  function builder(table: string) {
    // .single() unwraps to one row — or to PGRST116 when there is none. Keeping
    // that difference matters: a bare [] would read as truthy and let a "no
    // profile row" test pass while the handler took the happy path.
    // .maybeSingle() unwraps the same way but answers no row with null and no
    // error, as supabase-js does.
    let unwrap: 'rows' | 'single' | 'maybeSingle' = 'rows';

    const settled = () => {
      const answer = answerFor(table);
      const rows = answer.data ?? [];
      if (answer.error) return Promise.resolve({ data: null, error: answer.error });
      if (unwrap === 'rows') {
        return Promise.resolve({ data: rows, error: null, count: answer.count ?? rows.length });
      }
      if (rows.length > 0) return Promise.resolve({ data: rows[0], error: null });
      return Promise.resolve(
        unwrap === 'maybeSingle'
          ? { data: null, error: null }
          : { data: null, error: { code: 'PGRST116', message: 'no rows returned' } }
      );
    };

    const chain: Record<string, unknown> = {
      then: (...args: Parameters<Promise<unknown>['then']>) => settled().then(...args),
    };
    for (const method of ['select', 'limit', 'range', 'order', 'single', 'maybeSingle']) {
      chain[method] = () => {
        calls.push({ table, op: method });
        if (method === 'single' || method === 'maybeSingle') unwrap = method;
        return chain;
      };
    }
    // These keep their arguments, unlike the rest: `.eq(column, value)` and
    // `.is(column, null)` are what make a write conditional, `.in(column,
    // values)` what narrows a read, and a test has to see on which column, and
    // against what.
    for (const method of ['eq', 'is', 'in']) {
      chain[method] = (...args: unknown[]) => {
        calls.push({ table, op: method, args });
        return chain;
      };
    }
    return chain;
  }

  return {
    calls,
    client: {
      from: (table: string) => {
        const api: Record<string, unknown> = {};
        for (const op of ['select', 'insert', 'update', 'upsert', 'delete']) {
          api[op] = (...args: unknown[]) => {
            calls.push(args.length > 0 ? { table, op, args } : { table, op });
            return builder(table);
          };
        }
        return api;
      },
    },
  };
}
