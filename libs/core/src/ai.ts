/**
 * The numbers and the plain functions behind semantic search.
 *
 * Everything here is decided in one place for the same reason `libs/core/src/tiers.ts`
 * exists: these values are spelled out in three others — the CHECK
 * constraints in `migrations/011_add_file_embeddings.sql`, the API function
 * that writes the rows, and the eval that scores the result — and a copy that
 * drifts does not throw. It either rejects a row the model wrote, or scores a
 * run against a setup that is no longer the one shipping.
 *
 * Nothing in this file calls out to anything. That is deliberate: what is left
 * is the part worth testing without a network.
 */

import { isHostedProvider } from './stored-path';

/**
 * What writes the sentence.
 *
 * A caption is a short, literal task, so it runs at low effort — the model is
 * being asked what is in a picture, not to reason about it. On this model
 * thinking cannot be turned off at all; effort is the lever that makes it
 * cheap, and its default here is medium, so describe.ts asks for low by name.
 *
 * Opus 5.5 rather than Opus 5, which it succeeds: newer, and cheaper per token
 * ($4 and $20 per million in and out, against $5 and $25, as Anthropic listed
 * them on 2026-10-06). Whether a smaller model writes sentences that search as
 * well is a question for the eval, not for this file.
 */
export const SUMMARY_MODEL = 'claude-opus-5-5';

/**
 * What turns the sentence into a vector.
 *
 * Anthropic does not publish an embedding model and points at Voyage, which is
 * what this uses. The dimension is the model's default and is written into the
 * `vector(1024)` column: vectors from two models are not comparable, so
 * changing this constant is a new column and a backfill, never an ALTER.
 */
export const EMBEDDING_MODEL = 'voyage-4';
export const EMBEDDING_DIMENSIONS = 1024;

/** Mirrors `CHECK (char_length(summary) BETWEEN 1 AND 500)` in migrations/011. */
export const MAX_SUMMARY_CHARS = 500;
/** Mirrors `CHECK (cardinality(tags) <= 12)` in migrations/011. */
export const MAX_TAGS = 12;
/** No constraint behind this one — a forty-character tag is already a sentence. */
export const MAX_TAG_CHARS = 40;

/** One dashboard page, so a smart search and an ordinary one feel the same. */
export const SEARCH_RESULTS = 15;

/**
 * How close is close enough, for a model the eval has not measured.
 *
 * A cosine similarity has no natural cut-off: every file in the account is
 * some distance from every query, so without a floor the tenth result is
 * whatever happened to be least unlike it. Where the cut-off sits belongs to
 * the model, not to the search: at 0.25 Voyage leaves out 73% of the pairs in
 * the eval, and `bge-m3` only 9%, too few ever to return fewer than all
 * fifteen (evals/README.md).
 */
export const SEARCH_MIN_SIMILARITY = 0.25;

/**
 * The floor of each model the eval in evals/ has measured, by the name the
 * vectors carry. Voyage's is the first guess, which the eval kept. At
 * `bge-m3`'s, every score in the eval is what it was at 0.25, and about as
 * many results are shown as Voyage shows; 0.50 starts to lose what was asked
 * for (ADR 0016).
 */
export const SEARCH_FLOORS: Readonly<Record<string, number>> = {
  'voyage-4': 0.25,
  '@cf/baai/bge-m3': 0.4,
};

/**
 * How alike two files must be, by the mean of their pieces' vectors
 * (`meanVector`, migration 029), for an answer that cites one to name the
 * other. In the eval (evals/README.md, "Files alike"), on both models, two
 * versions of one CV are 0.86 to 0.88 alike and two months of one bill 0.95 to
 * 0.96, and no other pair of the seventeen files passes 0.73. A model nobody
 * measured has no floor, and its answers name no file as alike.
 */
export const SIMILAR_FILES_FLOORS: Readonly<Record<string, number>> = {
  'voyage-4': 0.8,
  '@cf/baai/bge-m3': 0.8,
};

/** The floor above which this model's files count as alike; null if unmeasured. */
export function similarFilesFloor(model: string): number | null {
  // Own keys only, as searchFloor.
  const own = Object.prototype.hasOwnProperty.call(SIMILAR_FILES_FLOORS, model);
  return (own ? SIMILAR_FILES_FLOORS[model] : undefined) ?? null;
}

/**
 * The pieces a question is answered from (ADR 0019, chunks.ts): at most this
 * many characters each, the size the eval chose over 800, 1,200 and 1,600, and
 * the overlap it measured them with, 15% of it.
 */
export const CHUNK_SIZE = 400;
export const CHUNK_OVERLAP = 60;

/**
 * The pieces kept of one file: 80,000 characters, some twenty-five pages. A
 * piece costs a vector to make and a row to keep, and a question reads a
 * handful of them; a file longer than this is indexed as far as this goes.
 * The CHECK on `file_chunks.chunk_index` (migration 022) is this number.
 */
export const MAX_PIECES_PER_FILE = 200;

/** The floor a search with this model's vectors uses. */
export function searchFloor(model: string): number {
  // Own keys only: a name such as "constructor" must not find Object's.
  const own = Object.prototype.hasOwnProperty.call(SEARCH_FLOORS, model);
  return (own ? SEARCH_FLOORS[model] : undefined) ?? SEARCH_MIN_SIMILARITY;
}

/**
 * The ceiling on an image sent to a model as bytes rather than as a link.
 *
 * Lower than MAX_DESCRIBE_BYTES on purpose. Workers AI takes the picture as
 * base64 inside a JSON body, so the function holds the bytes and a third
 * again as text at once, and a body that size is slow to send on every
 * description.
 */
export const MAX_VISION_BYTES = 3 * 1024 * 1024;

/** Bytes the indexer will pull into memory to describe one file. */
export const MAX_DESCRIBE_BYTES = 8 * 1024 * 1024;

/** How much of a text file is enough to describe it. */
export const TEXT_SAMPLE_BYTES = 8 * 1024;

/**
 * A provider this deployment has no key for.
 *
 * Its own error class because the answer is 501 rather than 500: the client
 * cannot see the server's variables, so it will keep offering a feature that
 * was never configured, and a 500 would be retried twice on the way to the
 * same answer. Same reasoning as the Cloudinary route.
 */
export class ProviderNotConfigured extends Error {}

export interface IndexableFile {
  name: string;
  /** MIME type as recorded on the row. The browser sends '' when it cannot tell. */
  type: string;
  size: number;
  storage_type: string;
}

/** How a file should be shown to the model, or why it will not be. */
export type IndexPlan = { kind: 'image' | 'pdf' | 'text' } | { kind: 'skip'; reason: string };

/**
 * Decides what can be described, and says why when nothing can.
 *
 * The refusals are as much a part of the feature as the successes: a file that
 * is not in the index is one a smart search will never return, and "why is my
 * PowerPoint not found" deserves an answer better than silence.
 */
export function planFor(file: IndexableFile): IndexPlan {
  /* The providers whose bytes this deployment holds, and so can reach with its
     own credentials (stored-path.ts). */
  if (!isHostedProvider(file.storage_type)) {
    // Google Drive and Dropbox files live in the user's own cloud, reached
    // with their OAuth grant while they are connected. This app holds no
    // standing authority to read them later, which is the same reason
    // libs/server/src/account-erase.ts cannot delete them.
    return { kind: 'skip', reason: `${file.storage_type} files stay in the user's own cloud` };
  }

  if (file.size > MAX_DESCRIBE_BYTES) {
    return { kind: 'skip', reason: 'file is too large to describe' };
  }

  const type = file.type.toLowerCase();

  if (type.startsWith('image/')) {
    // SVG is an image to the browser and a script to everything else; it is
    // also the one image type the model is not sent as an image.
    if (type === 'image/svg+xml') return { kind: 'text' };
    return { kind: 'image' };
  }
  if (type === 'application/pdf') return { kind: 'pdf' };
  if (type.startsWith('text/') || type === 'application/json') return { kind: 'text' };

  return { kind: 'skip', reason: `nothing to read in a ${file.type || 'file of unknown type'}` };
}

/**
 * Trims a summary to what the column will accept, at a word boundary.
 *
 * The constraint in 011 would reject an over-long one outright, which would
 * lose a whole indexing run to a model in a talkative mood. Cutting mid-word
 * would be worse than either: the result is read by a person and embedded as
 * text, and half a word is noise in both.
 */
export function clampSummary(text: string): string {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= MAX_SUMMARY_CHARS) return trimmed;

  const cut = trimmed.slice(0, MAX_SUMMARY_CHARS);
  const lastSpace = cut.lastIndexOf(' ');
  // A summary with no space in 500 characters is not prose; take the hard cut.
  return (lastSpace > MAX_SUMMARY_CHARS / 2 ? cut.slice(0, lastSpace) : cut).trim();
}

/**
 * Normalises what the model called the file.
 *
 * Case and duplicates matter here beyond tidiness: the tags are embedded along
 * with the summary, so "Invoice" and "invoice" in one list is the same word
 * twice, and the vector tilts towards whatever the model repeated.
 */
export function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  for (const value of raw) {
    if (typeof value !== 'string') continue;
    const tag = value.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, MAX_TAG_CHARS);
    if (tag) seen.add(tag);
    if (seen.size >= MAX_TAGS) break;
  }
  return [...seen];
}

/**
 * A vector as Postgres reads it.
 *
 * pgvector's input format is `[0.1,0.2]` — square brackets, no spaces — which
 * is what JSON.stringify of an array of numbers produces exactly.
 *
 * Measured against production rather than assumed, because the guess written
 * here first was wrong: PostgREST accepts a raw JSON array for a `vector`
 * parameter too, and both spellings return the same row. The literal stays
 * anyway — it is the format the type itself documents, it is the same string
 * on the way in and on the way out, and it does not depend on PostgREST
 * continuing to be clever about a type it knows nothing about.
 */
export function toVectorLiteral(vector: number[]): string {
  return JSON.stringify(vector);
}

/**
 * The mean of vectors of one length, place by place: what pgvector's `avg`
 * gives, so a file indexed now and one filled in by migration 029 compare
 * alike. Null for none.
 */
export function meanVector(vectors: readonly (readonly number[])[]): number[] | null {
  const first = vectors[0];
  if (!first) return null;
  const sum = new Array<number>(first.length).fill(0);
  for (const vector of vectors) {
    if (vector.length !== first.length) throw new Error('Vectors of different lengths');
    for (let i = 0; i < vector.length; i++) sum[i]! += vector[i]!;
  }
  return sum.map((value) => value / vectors.length);
}

/**
 * The text that actually becomes the vector.
 *
 * The file name is included, and first: it is the one piece of the row the
 * user wrote themselves, and `holiday-prague.jpg` carries intent that no
 * description of the pixels will recover. The summary and the tags follow
 * because they are what makes a camera filename findable at all.
 */
export function embeddingInput(file: { name: string }, summary: string, tags: string[]): string {
  const parts = [file.name, summary];
  if (tags.length > 0) parts.push(tags.join(', '));
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join('\n');
}
