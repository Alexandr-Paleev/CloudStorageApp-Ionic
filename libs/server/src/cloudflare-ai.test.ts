import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EMBEDDING_DIMENSIONS, MAX_VISION_BYTES } from '../../core/src/ai';
import {
  CF_ANSWER_MODEL,
  answer,
  describeFile,
  embed,
  embedMany,
  parseCaption,
  readEventStream,
  usageOf,
} from './cloudflare-ai';
import { Meter, withMeter } from './ai-meter';

const VECTOR = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.01);

function answers(body: unknown, ok = true) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok,
      status: ok ? 200 : 500,
      json: async () => body,
      text: async () => JSON.stringify(body),
    })
  );
}

beforeEach(() => {
  process.env.CLOUDFLARE_AI_TOKEN = 'cf-test';
  process.env.CLOUDFLARE_ACCOUNT_ID = 'abc123';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseCaption', () => {
  it('reads the sentence and the tags out of two lines of prose', () => {
    // No structured output on this backend, so the answer is read rather than
    // trusted.
    expect(parseCaption('A hotel invoice from Prague.\nTags: invoice, hotel, prague')).toEqual({
      summary: 'A hotel invoice from Prague.',
      tags: ['invoice', 'hotel', 'prague'],
    });
  });

  it('keeps the sentence when the model forgot the tags', () => {
    expect(parseCaption('A photograph of two people.')).toEqual({
      summary: 'A photograph of two people.',
      tags: [],
    });
  });

  it('never lets the tag line end up in the sentence', () => {
    const { summary } = parseCaption('Tags: a, b\nA scanned receipt.');
    expect(summary).toBe('A scanned receipt.');
  });

  it('reads the tags out of the sentence when the two lines came as one', () => {
    expect(
      parseCaption('A mock electricity bill for March 2026. Tags: electricity bill, march 2026')
    ).toEqual({
      summary: 'A mock electricity bill for March 2026.',
      tags: ['electricity bill', 'march 2026'],
    });
  });

  it('keeps a sentence that only starts with the word', () => {
    expect(parseCaption('Tags: a, b')).toEqual({ summary: '', tags: ['a', 'b'] });
    expect(parseCaption('Price tags on a shelf.\nTags: shop')).toEqual({
      summary: 'Price tags on a shelf.',
      tags: ['shop'],
    });
  });
});

describe('embed', () => {
  it('returns the vector Workers AI produced', async () => {
    answers({ success: true, result: { data: [VECTOR] } });
    await expect(embed('hotel invoice')).resolves.toEqual(VECTOR);
  });

  it('refuses a width the column cannot hold', async () => {
    answers({ success: true, result: { data: [[0.1, 0.2]] } });
    await expect(embed('x')).rejects.toThrow(/2 dimensions/);
  });

  it('treats a 200 with success:false as the failure it is', async () => {
    // The REST API wraps everything, and a refusal arrives looking like an
    // answer to anything that only checks the status code.
    answers({ success: false, errors: [{ message: 'daily limit reached' }] });
    await expect(embed('x')).rejects.toThrow(/daily limit reached/);
  });
});

describe('describeFile, on an image', () => {
  it('refuses a picture too big to send in a request body', async () => {
    /* The bytes go into the JSON body as base64, so a large image costs more
       than its own size in memory. The size on the `files` row is written by
       the browser, so it cannot be the thing that stops it. */
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => String(MAX_VISION_BYTES * 2) },
        arrayBuffer: async () => new ArrayBuffer(8),
      })
    );

    await expect(
      describeFile('huge.png', {
        kind: 'image',
        url: 'https://cdn.test/huge.png',
        mediaType: 'image/png',
      })
    ).rejects.toThrow(/too large/);
  });
});

describe('describeFile, on a picture', () => {
  it('sends the picture as a data URI to a model Cloudflare still serves', async () => {
    // llava-1.5-7b, the model before, answers 410 since Cloudflare retired it
    // on 2026-11-20; its schema took the bytes as an array of numbers.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => '3' },
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          result: { response: 'A white cloud on a blue gradient.\nTags: cloud, logo, blue' },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const result = await describeFile('logo.png', {
      kind: 'image',
      url: 'https://cdn.test/logo.png',
      mediaType: 'image/png',
    });

    expect(result).toEqual({
      summary: 'A white cloud on a blue gradient.',
      tags: ['cloud', 'logo', 'blue'],
      model: '@cf/mistralai/mistral-small-3.1-24b-instruct',
    });
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toMatch(/\/ai\/run\/@cf\/mistralai\/mistral-small-3\.1-24b-instruct$/);
    const body = JSON.parse(String(init.body)) as {
      messages: { content: { type: string; image_url?: { url: string } }[] }[];
    };
    const parts = body.messages[1]!.content;
    expect(parts.find((part) => part.type === 'image_url')?.image_url?.url).toBe(
      'data:image/png;base64,AQID'
    );
    expect(body).not.toHaveProperty('image');
  });

  it('puts only a plain image type into the data URI', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => '1' },
        arrayBuffer: async () => new Uint8Array([0]).buffer,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true, result: { response: 'A picture.' } }),
      });
    vi.stubGlobal('fetch', fetchMock);

    await describeFile('x.png', {
      kind: 'image',
      url: 'https://cdn.test/x.png',
      mediaType: 'image/png;base64,QUFB,text/html',
    });

    const body = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body)) as {
      messages: { content: { image_url?: { url: string } }[] }[];
    };
    expect(
      body.messages[1]!.content[1]!.image_url!.url.startsWith('data:image/png;base64,AA')
    ).toBe(true);
  });
});

describe('describeFile, on a text file', () => {
  it('fences the name and the contents, and reads the answer leniently', async () => {
    // The branch every .txt and .svg takes, and the one that puts the file's
    // own words in front of a model.
    answers({ success: true, result: { response: 'A shopping list.\nTags: list, groceries' } });

    const result = await describeFile('list.txt', { kind: 'text', text: 'milk, bread' });

    expect(result).toMatchObject({ summary: 'A shopping list.', tags: ['list', 'groceries'] });

    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      RequestInit,
    ];
    const sent = (JSON.parse(String(init.body)) as { messages: { content: string }[] }).messages[1]!
      .content;
    expect(sent).toContain('--- file name ---');
    expect(sent).toContain('list.txt');
    expect(sent).toContain('--- file contents ---');
    expect(sent).toContain('milk, bread');
  });
});

describe('embedMany', () => {
  function workersAi() {
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      const { text } = JSON.parse(String(init.body)) as { text: string[] };
      const data = text.map((t) => VECTOR.map((v, i) => (i === 0 ? Number(t) : v)));
      return { ok: true, status: 200, json: async () => ({ success: true, result: { data } }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('sends the texts a hundred at a time and keeps their order', async () => {
    const fetchMock = workersAi();
    const texts = Array.from({ length: 150 }, (_, n) => String(n));

    const vectors = await embedMany(texts);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const sizes = fetchMock.mock.calls.map(
      ([, init]) =>
        (JSON.parse(String((init as RequestInit).body)) as { text: string[] }).text.length
    );
    expect(sizes).toEqual([100, 50]);
    expect(vectors.map((v) => v[0])).toEqual(texts.map(Number));
  });

  it('refuses an answer with fewer vectors than texts', async () => {
    answers({ success: true, result: { data: [VECTOR] } });
    await expect(embedMany(['a', 'b'])).rejects.toThrow(
      'Workers AI returned 1 embeddings for 2 texts'
    );
  });
});

describe('readEventStream', () => {
  const bytes = (...chunks: string[]) =>
    (async function* () {
      for (const chunk of chunks) yield new TextEncoder().encode(chunk);
    })();
  const read = async (stream: AsyncIterable<Uint8Array>) => {
    const out: string[] = [];
    for await (const text of readEventStream(stream)) out.push(text);
    return out;
  };

  const chunk = (content: string, prompt: number, completion: number, neurons: number) =>
    `data: ${JSON.stringify({
      choices: [{ index: 0, delta: { content } }],
      usage: { prompt_tokens: prompt, completion_tokens: completion, neurons },
      response: content,
    })}\n\n`;

  /* The shape of a real answer, 2026-12-29 (mistral-small): every event has its
     share of the cost, and the last one the sum of them all. Added up as they
     came, each answer was recorded at twice what it cost. */
  it('counts what the answer cost once, when its events carry shares and the last the sum', async () => {
    const meter = new Meter('ask', 'app', 'workers-ai');
    const text = await withMeter(meter, () =>
      read(
        bytes(
          chunk('Hi', 1024, 0, 32.75),
          chunk('.', 0, 2, 0.125),
          'data: {"choices":[],"usage":{"prompt_tokens":0,"completion_tokens":0,"neurons":0}}\n\n',
          'data: {"response":"","usage":{"prompt_tokens":1024,"completion_tokens":2,"neurons":32.875}}\n\n',
          'data: [DONE]\n\n'
        )
      )
    );
    expect(text).toEqual(['Hi', '.']);
    const { neurons, inputTokens, outputTokens } = meter.record();
    expect([neurons, inputTokens, outputTokens]).toEqual([32.875, 1024, 2]);
  });

  it('keeps what an answer stopped halfway has cost', async () => {
    const meter = new Meter('ask', 'app', 'workers-ai');
    await withMeter(meter, async () => {
      for await (const text of readEventStream(
        bytes(chunk('Hi', 1024, 0, 32.75), chunk('.', 0, 2, 0.125))
      )) {
        if (text === 'Hi') break;
      }
    });
    const { neurons, inputTokens, outputTokens } = meter.record();
    expect([neurons, inputTokens, outputTokens]).toEqual([32.75, 1024, 0]);
  });

  /* The last event of a real answer, 2026-11-29 (mistral-small, max_tokens 5). */
  it('reports what the answer cost, from its last event, to the call it is part of', async () => {
    const meter = new Meter('ask', 'app', 'workers-ai');
    const text = await withMeter(meter, () =>
      read(
        bytes(
          'data: {"response":"Hi"}\n\n',
          'data: {"response":"","usage":{"prompt_tokens":5,"completion_tokens":5,"total_tokens":10,"prompt_tokens_details":{"cached_tokens":0},"neurons":0.4118199981749058}}\n\n',
          'data: [DONE]\n\n'
        )
      )
    );
    expect(text).toEqual(['Hi']);
    const { neurons, inputTokens, outputTokens } = meter.record();
    expect([neurons, inputTokens, outputTokens]).toEqual([0.4118199981749058, 5, 5]);
  });

  it('reads the text of each event, until [DONE]', async () => {
    expect(
      await read(
        bytes(
          'data: {"response":"The rent"}\n\n',
          'data: {"response":" is 950."}\n\n',
          'data: [DONE]\n\n',
          'data: {"response":"after"}\n'
        )
      )
    ).toEqual(['The rent', ' is 950.']);
  });

  it('reads the shape of chat completions too', async () => {
    expect(await read(bytes('data: {"choices":[{"delta":{"content":"Hola"}}]}\n'))).toEqual([
      'Hola',
    ]);
  });

  /* The network cuts where it likes: a line may arrive in two chunks, and a
     character in two as well. */
  it('joins a line, and a character, split across chunks', async () => {
    const line = new TextEncoder().encode('data: {"response":"Ж"}\n');
    const cut = line.length - 4;
    const stream = (async function* () {
      yield line.slice(0, cut);
      yield line.slice(cut);
    })();
    expect(await read(stream)).toEqual(['Ж']);
  });

  it('passes over what is not a data line, or not JSON, or has no text', async () => {
    expect(
      await read(
        bytes(
          ': keep-alive\n',
          'event: ping\n',
          'data: not json\n',
          'data: {"p":"abc"}\n',
          'data: {"response":"ok"}\n'
        )
      )
    ).toEqual(['ok']);
  });
});

describe('answer', () => {
  it('streams from the free model, with the instruction as the system turn', async () => {
    const body = (async function* () {
      yield new TextEncoder().encode('data: {"response":"Yes [1]."}\ndata: [DONE]\n');
    })();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, body });
    vi.stubGlobal('fetch', fetchMock);

    const out: string[] = [];
    for await (const text of answer('SYSTEM', 'USER')) out.push(text);

    expect(out).toEqual(['Yes [1].']);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/abc123/ai/run/${CF_ANSWER_MODEL}`
    );
    expect(JSON.parse(String(init.body))).toEqual({
      messages: [
        { role: 'system', content: 'SYSTEM' },
        { role: 'user', content: 'USER' },
      ],
      max_tokens: 600,
      stream: true,
    });
  });

  it('stops the request when the person goes away', async () => {
    const body = (async function* () {
      yield new TextEncoder().encode('data: {"response":"Yes"}\n');
    })();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, body });
    vi.stubGlobal('fetch', fetchMock);
    const left = new AbortController();

    for await (const text of answer('S', 'U', left.signal)) void text;
    const { signal } = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(signal?.aborted).toBe(false);

    left.abort();
    expect(signal?.aborted).toBe(true);
  });

  it('says what Workers AI said when it refuses', async () => {
    answers({ errors: [{ message: 'Capacity temporarily exceeded' }] }, false);
    const run = async () => {
      for await (const text of answer('S', 'U')) void text;
    };
    await expect(run()).rejects.toThrow(/Workers AI answered 500: .*Capacity/);
  });
});

describe('usageOf', () => {
  /* Real answers, 2026-11-29: an embedding reports in `meta`, a chat in `usage`. */
  it('reads an embedding’s neurons and input tokens from its meta', () => {
    expect(
      usageOf({
        meta: {
          cost_metric_name_1: 'input_tokens',
          cost_metric_value_1: 5,
          cost_metric_name_2: null,
          cost_metric_value_2: null,
          neurons: 0.0053729396,
        },
        shape: [1, 1024],
      })
    ).toEqual({ neurons: 0.0053729396, inputTokens: 5, outputTokens: undefined });
  });

  it('reads a chat’s tokens and neurons from its usage', () => {
    expect(
      usageOf({ response: 'Hi', usage: { prompt_tokens: 5, completion_tokens: 5, neurons: 0.41 } })
    ).toEqual({ neurons: 0.41, inputTokens: 5, outputTokens: 5 });
  });

  it('reads nothing from an answer that says nothing about its cost', () => {
    expect(usageOf({ data: [] })).toEqual({
      neurons: undefined,
      inputTokens: undefined,
      outputTokens: undefined,
    });
  });
});

describe('a metered call', () => {
  it('is told the neurons of each embedding request', async () => {
    answers({
      success: true,
      result: {
        data: [VECTOR],
        meta: { neurons: 0.005, cost_metric_name_1: 'input_tokens', cost_metric_value_1: 5 },
      },
    });
    const meter = new Meter('embed', 'app', 'workers-ai');
    await withMeter(meter, () => embed('rent'));
    expect([meter.record().neurons, meter.record().inputTokens]).toEqual([0.005, 5]);
  });
});
