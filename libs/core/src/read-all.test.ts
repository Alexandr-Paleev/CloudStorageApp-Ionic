import { describe, expect, it, vi } from 'vitest';
import { readAll } from './read-all';

/** A table behind PostgREST, which answers with `max` rows at most. */
const table = (size: number, max = 1000) =>
  vi.fn(async (from: number, to: number) => ({
    data: Array.from({ length: size }, (_, i) => i).slice(from, Math.min(to + 1, from + max)),
    error: null,
    count: size,
  }));

describe('readAll', () => {
  it.each([
    ['nothing', 0, 1000, 1],
    ['one page', 1000, 1000, 1],
    ['a row past the page', 1001, 1000, 2],
    ['a project whose pages are smaller', 250, 100, 3],
  ])('reads %s', async (_name, size, max, requests) => {
    const page = table(size, max);
    await expect(readAll(page)).resolves.toEqual(Array.from({ length: size }, (_, i) => i));
    expect(page).toHaveBeenCalledTimes(requests);
  });

  it('ends when the rows end, whatever the count said', async () => {
    const page = vi
      .fn()
      .mockResolvedValueOnce({ data: [1], error: null, count: 2 })
      .mockResolvedValueOnce({ data: [], error: null, count: 2 });
    await expect(readAll(page)).resolves.toEqual([1]);
  });

  it('throws what the database answered', async () => {
    const error = new Error('no');
    await expect(readAll(async () => ({ data: null, error, count: null }))).rejects.toBe(error);
  });
});
