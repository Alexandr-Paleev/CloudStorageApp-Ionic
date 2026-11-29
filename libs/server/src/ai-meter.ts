import { AsyncLocalStorage } from 'node:async_hooks';
import type { AiAction } from './ai-budget';
import { report } from './report';

/**
 * What one AI call cost and how long it took (stage 4, migration 026).
 *
 * A route opens a meter for the call and marks its steps; the backends add
 * what the provider reported, with `reportUsage`, from wherever the call
 * reaches them: Workers AI the neurons of each request, Claude and Voyage
 * their tokens. The meter travels with the call in an AsyncLocalStorage, so
 * `AiBackend` keeps its shape and a backend never needs to be told which
 * call it is part of.
 *
 * `record_ai_call` writes the row. Nothing about the account goes into it:
 * the id is passed only for the day's counters in `ai_usage`, which already
 * hold it (017).
 */

export type AiSurface = 'app' | 'mcp';

/** How a call ended. `budget` is a refusal of the day's limit, `refused` the
 *  model's, `skip` a file indexing will not take, `empty` a question with no
 *  pieces to read. */
export type CallOutcome = 'ok' | 'empty' | 'skip' | 'budget' | 'refused' | 'aborted' | 'error';

export interface Usage {
  neurons?: number;
  inputTokens?: number;
  outputTokens?: number;
}

/** The row `record_ai_call` writes, as numbers the database's checks take. */
export interface CallRecord {
  action: AiAction;
  surface: AiSurface;
  backend: string;
  outcome: CallOutcome;
  totalMs: number;
  steps: Record<string, number>;
  neurons: number;
  inputTokens: number;
  outputTokens: number;
}

const ms = (value: number) => Math.max(0, Math.round(value));
const count = (value: number | undefined) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

export class Meter {
  outcome: CallOutcome = 'ok';
  private readonly started: number;
  private readonly steps: Record<string, number> = {};
  private neurons = 0;
  private inputTokens = 0;
  private outputTokens = 0;
  private ended: number | undefined;

  constructor(
    readonly action: AiAction,
    readonly surface: AiSurface,
    readonly backend: string,
    private readonly now: () => number = () => performance.now()
  ) {
    this.started = now();
  }

  /** Times `work` as a step; a step taken twice adds up. */
  async step<T>(name: string, work: () => Promise<T>): Promise<T> {
    const start = this.now();
    try {
      return await work();
    } finally {
      this.steps[name] = (this.steps[name] ?? 0) + ms(this.now() - start);
    }
  }

  /** Marks a moment since the call began, once: the first word of an answer. */
  mark(name: string): void {
    if (!(name in this.steps)) this.steps[name] = ms(this.now() - this.started);
  }

  add(usage: Usage): void {
    this.neurons += count(usage.neurons);
    this.inputTokens += Math.round(count(usage.inputTokens));
    this.outputTokens += Math.round(count(usage.outputTokens));
  }

  /** Stops the clock; the time a record takes to write is not the call's. */
  end(): void {
    this.ended ??= this.now();
  }

  record(): CallRecord {
    return {
      action: this.action,
      surface: this.surface,
      backend: this.backend,
      outcome: this.outcome,
      totalMs: ms((this.ended ?? this.now()) - this.started),
      steps: { ...this.steps },
      neurons: this.neurons,
      inputTokens: this.inputTokens,
      outputTokens: this.outputTokens,
    };
  }
}

/** Which backend a call runs on, as `ai_calls.backend` records it: Workers
 *  AI's models are all named `@cf/…`, and the paid path is Claude's. */
export function backendOf(backend: { embeddingModel: string }): string {
  return backend.embeddingModel.startsWith('@cf/') ? 'workers-ai' : 'claude';
}

const current = new AsyncLocalStorage<Meter>();

/** Runs `work` with `meter` as the call the backends report to. */
export function withMeter<T>(meter: Meter, work: () => T): T {
  return current.run(meter, work);
}

/** What a provider reported for a request, added to the call it is part of.
 *  Outside a metered call (a script, a test) it goes nowhere. */
export function reportUsage(usage: Usage): void {
  current.getStore()?.add(usage);
}

/** How the call this code runs in ended, when it is not 'ok'. */
export function setOutcome(outcome: CallOutcome): void {
  const meter = current.getStore();
  if (meter) meter.outcome = outcome;
}

/** The moment the first word of an answer came: what a person waits for. */
export function markFirstWord(): void {
  current.getStore()?.mark('first_word');
}

/** The step of the call this code runs in, or the work alone outside one. */
export function step<T>(name: string, work: () => Promise<T>): Promise<T> {
  const meter = current.getStore();
  return meter ? meter.step(name, work) : work();
}

/**
 * Writes the call. Never throws: a record that cannot be written is a
 * warning in Sentry, and the answer it describes goes out as it would have.
 */
export async function recordCall(userId: string, meter: Meter): Promise<void> {
  meter.end();
  const call = meter.record();
  try {
    /* Loaded here, not at the top: auth.ts creates its client on import and
       needs the server's variables, and every backend imports this module. */
    const { supabase } = await import('./auth');
    const { error } = await supabase.rpc('record_ai_call', {
      p_user: userId,
      p_action: call.action,
      p_surface: call.surface,
      p_backend: call.backend,
      p_outcome: call.outcome,
      p_total_ms: call.totalMs,
      p_steps: call.steps,
      p_neurons: call.neurons,
      p_input_tokens: call.inputTokens,
      p_output_tokens: call.outputTokens,
    });
    if (error) throw new Error(`Could not record an AI call: ${error.message}`);
  } catch (error) {
    await report(error, { route: `ai/${call.action}`, level: 'warning' });
  }
}

/**
 * Holds the end of a response until the call is recorded.
 *
 * Vercel may stop a function once its response has ended, so a write after
 * that can be lost; a write before every place a route ends its response
 * would be one more thing each of them must remember. `res.json` ends
 * through `res.end` too, so one hook covers every exit. A 429 that no route
 * named an outcome for is the budget, a 5xx an error; any other 4xx is a
 * request refused before a model was asked, and is not recorded.
 */
export function recordBeforeEnd(
  res: { end: (...args: never[]) => unknown; statusCode: number },
  userId: string,
  meter: Meter
): void {
  const end = res.end.bind(res) as (...args: unknown[]) => unknown;
  let held = false;
  res.end = ((...args: unknown[]) => {
    if (held) return res;
    held = true;
    /* A request refused for what it asked (no question, someone else's
       file) reached no model, and is not a failure of the service. */
    if (res.statusCode >= 400 && res.statusCode < 500 && res.statusCode !== 429) {
      end(...args);
      return res;
    }
    if (meter.outcome === 'ok' && res.statusCode >= 400) {
      meter.outcome = res.statusCode === 429 ? 'budget' : 'error';
    }
    meter.end();
    void recordCall(userId, meter).finally(() => end(...args));
    return res;
  }) as typeof res.end;
}
