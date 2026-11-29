import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpc, report } = vi.hoisted(() => ({ rpc: vi.fn(), report: vi.fn() }));
vi.mock('./auth', () => ({ supabase: { rpc } }));
vi.mock('./report', () => ({ report }));

import {
  Meter,
  backendOf,
  markFirstWord,
  recordBeforeEnd,
  recordCall,
  reportUsage,
  setOutcome,
  step,
  withMeter,
} from './ai-meter';

/** A clock that moves only when told to. */
function clock(start = 1000) {
  let now = start;
  return { now: () => now, tick: (ms: number) => (now += ms) };
}

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
  report.mockReset().mockResolvedValue(undefined);
});

describe('Meter', () => {
  it('times each step, adds a step taken twice, and marks a moment once', async () => {
    const t = clock();
    const meter = new Meter('ask', 'app', 'workers-ai', t.now);

    await meter.step('embed', async () => t.tick(40));
    await meter.step('match', async () => t.tick(60));
    meter.mark('first_word');
    meter.mark('first_word'); // the second word is not the first
    t.tick(5);
    await meter.step('embed', async () => t.tick(10));
    t.tick(900);
    meter.end();
    t.tick(70); // writing the record is not the call's time

    expect(meter.record()).toEqual({
      action: 'ask',
      surface: 'app',
      backend: 'workers-ai',
      outcome: 'ok',
      totalMs: 1015,
      steps: { embed: 50, match: 60, first_word: 100 },
      neurons: 0,
      inputTokens: 0,
      outputTokens: 0,
    });
  });

  it('times a step that throws, and lets the error through', async () => {
    const t = clock();
    const meter = new Meter('index', 'app', 'workers-ai', t.now);
    await expect(
      meter.step('describe', async () => {
        t.tick(30);
        throw new Error('model down');
      })
    ).rejects.toThrow('model down');
    expect(meter.record().steps).toEqual({ describe: 30 });
  });

  it('adds what the providers report, and nothing that is not a count', () => {
    const meter = new Meter('index', 'app', 'workers-ai');
    meter.add({ neurons: 0.0054, inputTokens: 5 });
    meter.add({ neurons: 0.41, inputTokens: 5, outputTokens: 5 });
    meter.add({ neurons: -3, inputTokens: Number.NaN, outputTokens: undefined });
    const { neurons, inputTokens, outputTokens } = meter.record();
    expect(neurons).toBeCloseTo(0.4154, 4);
    expect([inputTokens, outputTokens]).toEqual([10, 5]);
  });
});

describe('the call a backend reports to', () => {
  it('is the one the code runs in, across awaits', async () => {
    const meter = new Meter('ask', 'mcp', 'workers-ai');
    await withMeter(meter, async () => {
      await Promise.resolve();
      reportUsage({ neurons: 2, inputTokens: 100 });
      await step('model', async () => reportUsage({ neurons: 3, outputTokens: 20 }));
      markFirstWord();
      setOutcome('empty');
    });
    const call = meter.record();
    expect([call.neurons, call.inputTokens, call.outputTokens, call.outcome]).toEqual([
      5,
      100,
      20,
      'empty',
    ]);
    expect(Object.keys(call.steps).sort()).toEqual(['first_word', 'model']);
  });

  it('is none outside a metered call: a report goes nowhere, and a step only runs', async () => {
    expect(() => reportUsage({ neurons: 1 })).not.toThrow();
    expect(() => setOutcome('error')).not.toThrow();
    await expect(step('embed', async () => 'vector')).resolves.toBe('vector');
  });

  it('keeps two calls at once apart', async () => {
    const a = new Meter('ask', 'app', 'workers-ai');
    const b = new Meter('embed', 'app', 'workers-ai');
    await Promise.all([
      withMeter(a, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        reportUsage({ neurons: 1 });
      }),
      withMeter(b, async () => reportUsage({ neurons: 7 })),
    ]);
    expect([a.record().neurons, b.record().neurons]).toEqual([1, 7]);
  });
});

describe('backendOf', () => {
  it('names the path by its embedding model', () => {
    expect(backendOf({ embeddingModel: '@cf/baai/bge-m3' })).toBe('workers-ai');
    expect(backendOf({ embeddingModel: 'voyage-4' })).toBe('claude');
  });
});

describe('recordCall', () => {
  it('writes the call through record_ai_call, with the account only for the counters', async () => {
    const meter = new Meter('ask', 'app', 'workers-ai');
    meter.add({ neurons: 12.5, inputTokens: 900, outputTokens: 120 });
    await recordCall('user-1', meter);

    expect(rpc).toHaveBeenCalledWith('record_ai_call', {
      p_user: 'user-1',
      p_action: 'ask',
      p_surface: 'app',
      p_backend: 'workers-ai',
      p_outcome: 'ok',
      p_total_ms: expect.any(Number),
      p_steps: {},
      p_neurons: 12.5,
      p_input_tokens: 900,
      p_output_tokens: 120,
    });
  });

  it('never throws: a record that cannot be written is a warning', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { message: 'function record_ai_call does not exist' },
    });
    await expect(recordCall('user-1', new Meter('embed', 'app', 'workers-ai'))).resolves.toBe(
      undefined
    );
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/record_ai_call does not exist/) }),
      { route: 'ai/embed', level: 'warning' }
    );

    rpc.mockRejectedValue(new Error('network'));
    await expect(recordCall('user-1', new Meter('embed', 'app', 'workers-ai'))).resolves.toBe(
      undefined
    );
  });
});

describe('recordBeforeEnd', () => {
  function response(statusCode = 200) {
    const ended: unknown[][] = [];
    const res = { statusCode, end: (...args: unknown[]) => void ended.push(args) };
    return { res, ended };
  }

  it('ends the response only once the call is recorded, with what end was given', async () => {
    let written: () => void = () => {};
    rpc.mockReturnValue(new Promise((resolve) => (written = () => resolve({ error: null }))));
    const { res, ended } = response();
    recordBeforeEnd(res as never, 'user-1', new Meter('embed', 'app', 'workers-ai'));

    res.end('{"embedding":[]}');
    await vi.waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(ended).toEqual([]);

    written();
    await vi.waitFor(() => expect(ended).toEqual([['{"embedding":[]}']]));
  });

  it('ends a response once, however often end is called', async () => {
    const { res, ended } = response();
    recordBeforeEnd(res as never, 'user-1', new Meter('ask', 'app', 'workers-ai'));
    res.end();
    res.end();
    await vi.waitFor(() => expect(ended).toHaveLength(1));
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it.each([
    [429, 'budget'],
    [500, 'error'],
    [200, 'ok'],
  ])('reads a status of %i that no route named as %s', async (status, outcome) => {
    const { res } = response(status);
    recordBeforeEnd(res as never, 'user-1', new Meter('ask', 'app', 'workers-ai'));
    res.end();
    await vi.waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'record_ai_call',
        expect.objectContaining({ p_outcome: outcome })
      )
    );
  });

  it('records no request refused for what it asked, and still ends it', async () => {
    for (const status of [400, 403, 404]) {
      const { res, ended } = response(status);
      recordBeforeEnd(res as never, 'user-1', new Meter('ask', 'app', 'workers-ai'));
      res.end();
      expect(ended).toHaveLength(1);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it('keeps the outcome a route named', async () => {
    const meter = new Meter('index', 'app', 'workers-ai');
    meter.outcome = 'skip';
    const { res } = response(200);
    recordBeforeEnd(res as never, 'user-1', meter);
    res.end();
    await vi.waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'record_ai_call',
        expect.objectContaining({ p_outcome: 'skip' })
      )
    );
  });

  it('ends the response when the record cannot be written', async () => {
    rpc.mockRejectedValue(new Error('network'));
    const { res, ended } = response();
    recordBeforeEnd(res as never, 'user-1', new Meter('ask', 'app', 'workers-ai'));
    res.end();
    await vi.waitFor(() => expect(ended).toHaveLength(1));
  });
});
