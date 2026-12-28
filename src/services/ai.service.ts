import { supabase } from '../supabase/supabase.config';
import { apiUrl } from '../utils/api.utils';
import { HttpError, httpErrorFrom } from '../utils/http.utils';
import { SEARCH_RESULTS, searchFloor, toVectorLiteral } from '@cloud-storage/core/ai';
import type { FileMetadata } from '../schemas/file.schema';
import { yearsAhead, type Day, type Piece } from '../utils/dates-ahead';
import * as Sentry from '../observability/sentry';

/**
 * The browser's half of semantic search.
 *
 * Only the two steps that need a secret go through `/api/ai/*` — describing a
 * file and turning a query into a vector. The search itself is a query this
 * session makes against its own rows, exactly as the dashboard's ordinary
 * listing does, so what a caller can see is decided by RLS in the database
 * rather than by a server route remembering to forward a token.
 */

export interface SmartResult extends FileMetadata {
  /** The sentence a model wrote about the file, shown under the result. */
  summary: string;
  tags: string[];
  /** 1 is identical, 0 is unrelated. Kept for the eval more than for the UI. */
  similarity: number;
}

/** A file of the account's that the index does not have. */
export interface UnindexedFile {
  id: string;
  name: string;
}

/** A file the route would not index, and the reason it gave. */
export interface IndexSkip {
  fileId: string;
  reason: string;
}

/** One piece an answer was read from, numbered as the answer cites it. */
export interface AnswerSource {
  n: number;
  fileId: string;
  fileName: string;
  /** When the file was added: the upload's date, not the document's. */
  addedAt: string | null;
  chunkIndex: number;
  content: string;
}

/** One of the person's files alike a file the answer read (migration 029):
 *  an old and a new version of one document, two months of one bill. */
export interface SimilarFile {
  /** The file the answer read. */
  fileId: string;
  similarId: string;
  similarName: string;
  similarAddedAt: string;
  similarity: number;
}

/** One line of the answer as `/api/ai/ask` streams it (ADR 0019). */
export type AnswerEvent =
  | { type: 'sources'; model: string; sources: AnswerSource[] }
  | { type: 'text'; text: string }
  | { type: 'alike'; files: SimilarFile[] }
  | { type: 'done'; empty?: boolean }
  | { type: 'error'; message: string };

export interface SmartMatches {
  files: SmartResult[];
  /** The model that embedded the query, and so the only one whose rows it
   *  was compared with. Absent when nothing was asked. */
  model?: string;
}

/** Rows asked for at a time. PostgREST answers with at most its max-rows
 *  setting, 1000 unless the project changed it, whatever range is asked. */
const PAGE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>;

/**
 * Every row of a query, a page at a time.
 *
 * Both reads above used to take one answer as all there was: past a thousand
 * files, the rest were never compared, and indexed files read as missing and
 * were offered again, each one a paid request at a model provider. Each page
 * starts after the rows that came, rather than after the rows asked for, so a
 * project with a smaller max-rows is read through all the same; the count
 * says when to stop, and an account of a few files is one request. The query
 * is ordered, because pages of an unordered query can repeat and skip rows.
 */
async function readAll<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error, count } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data?.length || count === null || rows.length >= count) return rows;
  }
}

async function authHeaders(): Promise<Record<string, string>> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return {
    'Content-Type': 'application/json',
    ...(session?.access_token && { Authorization: `Bearer ${session.access_token}` }),
  };
}

/**
 * The lines of a streamed answer, each as it arrives.
 *
 * A line can arrive in two chunks, and a character in two as well: the
 * decoder keeps the half of a character, and the buffer the half of a line.
 */
export async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<AnswerEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = done ? '' : (lines.pop() ?? '');
      for (const line of lines) if (line.trim()) yield JSON.parse(line) as AnswerEvent;
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}

const aiService = {
  /**
   * The model this deployment indexes with, which is what "indexed" means
   * (`unindexedFiles`). Costs no budget: the route asks no model.
   */
  async indexModel(): Promise<string> {
    const response = await fetch(apiUrl('/api/ai/model'), {
      method: 'POST',
      headers: await authHeaders(),
    });
    if (!response.ok) throw await httpErrorFrom(response, 'Failed to read the index model');
    const { model } = (await response.json()) as { model: string };
    return model;
  },

  /**
   * A question asked of the account's own files, answered as it is written.
   *
   * Every line goes to `onEvent` as it arrives: the sources first, then the
   * words. A refusal before the answer begins (a spent limit, a question too
   * long, no model on this deployment) is thrown, as from any other route;
   * once it has begun, a failure is an `error` line. `signal` stops it, here
   * and on the server, which stops the model in turn.
   */
  async ask(
    question: string,
    onEvent: (event: AnswerEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const response = await fetch(apiUrl('/api/ai/ask'), {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ question }),
      signal,
    });
    if (!response.ok) throw await httpErrorFrom(response, 'Failed to ask the question');
    if (!response.body) throw new Error('The answer came without a body');

    for await (const event of readLines(response.body)) onEvent(event);
  },

  /**
   * Describes one file and stores its vector.
   *
   * Answers rather than throws when a file cannot be described — a ZIP or a
   * file in someone's own Drive is a normal outcome, not a failure.
   */
  async indexFile(fileId: string): Promise<{ indexed: boolean; reason?: string }> {
    const response = await fetch(apiUrl('/api/ai/index'), {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ fileId }),
    });

    if (!response.ok) throw await httpErrorFrom(response, 'Failed to index the file');
    return response.json();
  },

  /**
   * Files this account has that the index does not, as `model` sees it.
   *
   * A file is indexed when it has its first piece (`file_chunks`, ADR 0019):
   * the index route writes a file's sentence and then its pieces, every
   * indexed file has at least one, and a file described before the pieces
   * existed is offered again so that it gets them. The route then cuts it
   * without describing it twice.
   *
   * Two reads and a subtraction in the browser rather than a view or an RPC:
   * an account holds tens of files, both tables are already readable by their
   * owner, and a database object exists forever once it is written.
   *
   * A row another model made counts as missing. `match_files` compares only
   * rows of the query's own model, so after the server changes backend such a
   * file is one the search cannot return, and offering it again is the only
   * way it comes back: the index route replaces the row, keyed by the file.
   */
  async unindexedFiles(userId: string, model: string): Promise<UnindexedFile[]> {
    const [files, indexed] = await Promise.all([
      readAll<UnindexedFile>((from, to) =>
        supabase
          .from('files')
          .select('id, name', { count: 'exact' })
          .eq('user_id', userId)
          .order('id')
          .range(from, to)
      ),
      readAll<{ file_id: string }>((from, to) =>
        supabase
          .from('file_chunks')
          .select('file_id', { count: 'exact' })
          .eq('user_id', userId)
          .eq('embedding_model', model)
          .eq('chunk_index', 0)
          .order('file_id')
          .range(from, to)
      ),
    ]);

    const done = new Set(indexed.map((row) => row.file_id));
    return files.filter((file) => !done.has(file.id));
  },

  /**
   * The pieces of this account's files that name a year from now on, for
   * utils/dates-ahead to find the dates in. Read under the account's own
   * session, and only what is indexed has pieces.
   */
  async piecesWithDates(userId: string, from: Day): Promise<Piece[]> {
    type Row = { file_id: string; content: string; files: { name: string } };
    const rows = await readAll<Row>(
      (first, last) =>
        supabase
          .from('file_chunks')
          .select('file_id, content, files!inner(name)', { count: 'exact' })
          .eq('user_id', userId)
          .filter('content', 'match', yearsAhead(from))
          .order('file_id')
          .order('chunk_index')
          /* One file for a piece; without the schema's types the client
             takes any embedded table for a list. */
          .range(first, last) as unknown as Page<Row>
    );
    return rows.map((row) => ({
      fileId: row.file_id,
      fileName: row.files.name,
      content: row.content,
    }));
  },

  /**
   * Indexes a list of files, one at a time.
   *
   * Sequential on purpose. Every call spends a request at a model provider
   * with a rate limit of its own, and a `Promise.all` over a folder of
   * photographs is the shape of request that gets an account throttled. A
   * file that fails is counted and skipped rather than stopping the run.
   *
   * A refusal to go on is the exception, and it does stop the run: the
   * route's 429 says that the day's budget, or the minute's, is spent, and
   * every file after this one would be told the same. `stopped` is what the
   * route said.
   *
   * `skips` are the files the route would not index, with its reason: a ZIP,
   * a scan with no text, a picture too large. They are the same next time,
   * so the dashboard lists them rather than offering them again.
   */
  async indexMany(
    fileIds: string[],
    onProgress?: (done: number, total: number) => void
  ): Promise<{
    indexed: number;
    skipped: number;
    failed: number;
    skips: IndexSkip[];
    stopped?: string;
  }> {
    const result = { indexed: 0, skipped: 0, failed: 0, skips: [] as IndexSkip[] };

    for (const [i, fileId] of fileIds.entries()) {
      try {
        const outcome = await this.indexFile(fileId);
        if (outcome.indexed) result.indexed += 1;
        else {
          result.skipped += 1;
          result.skips.push({ fileId, reason: outcome.reason ?? 'it cannot be read' });
        }
      } catch (error) {
        if (error instanceof HttpError && error.status === 429) {
          return { ...result, stopped: error.message };
        }
        result.failed += 1;
        Sentry.captureException(error, { tags: { context: 'ai.indexMany' } });
      }
      onProgress?.(i + 1, fileIds.length);
    }

    return result;
  },

  /**
   * Files that mean what the query means, nearest first, and the model that
   * found them.
   */
  async smartSearch(query: string): Promise<SmartMatches> {
    const text = query.trim();
    if (!text) return { files: [] };

    const response = await fetch(apiUrl('/api/ai/embed'), {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ text }),
    });

    if (!response.ok) throw await httpErrorFrom(response, 'Failed to understand the search');

    const { embedding, model } = (await response.json()) as { embedding: number[]; model: string };

    const { data, error } = await supabase.rpc('match_files', {
      query_embedding: toVectorLiteral(embedding),
      /* Which model made this vector, so the database compares it only with
         rows made by the same one. Two models place the same sentence in
         different places, and a distance measured across them ranks nonsense
         first. It travels with the vector rather than being configured here
         because the server picks the backend, not the browser. */
      model_name: model,
      match_count: SEARCH_RESULTS,
      /* The floor travels the same way: it belongs to the model, and 0.25,
         Voyage's, cuts almost nothing from bge-m3 (ADR 0016). */
      min_similarity: searchFloor(model),
    });

    if (error) {
      /* Deploy order, as in libs/server/src/quota.ts: the function arrives with
         migrations/011, and PostgREST's own words for its absence name
         neither the function nor the file that creates it. */
      if (/match_files/.test(error.message) || error.code === 'PGRST202') {
        throw new Error(
          'Smart search is not set up on this database — apply migrations/011_add_file_embeddings.sql'
        );
      }
      Sentry.captureException(error, { tags: { context: 'ai.smartSearch' } });
      throw error;
    }

    return { files: (data || []) as SmartResult[], model };
  },
};

export default aiService;
