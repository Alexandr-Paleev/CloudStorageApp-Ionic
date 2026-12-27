import { describe, it, expect, beforeEach, vi } from 'vitest';

const { from } = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock('../supabase/supabase.config', () => ({ supabase: { from } }));
vi.mock('../observability/sentry', () => ({ captureException: vi.fn() }));

import { validateAndSanitizeName } from '../schemas/file.schema';
import { MAX_NAME_LENGTH } from '@cloud-storage/core/file-rules';
import supabaseService from './supabase.service';

/* Made here rather than typed, so an editor that composes characters on save
   cannot turn the two forms into one. */
const composed = 'Счёт за май, résumé.pdf'.normalize('NFC');
const decomposed = composed.normalize('NFD');

/** The chain getFiles builds; every search it sends lands in `ilike`. */
function listing() {
  const ilike = vi.fn();
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => void) => resolve({ data: [], error: null }),
  };
  for (const step of ['select', 'eq', 'is', 'order']) chain[step] = () => chain;
  chain.ilike = ilike.mockReturnValue(chain);
  from.mockReturnValue(chain);
  return ilike;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('a name in either form of Unicode', () => {
  it('has two forms to begin with', () => {
    expect(decomposed).not.toBe(composed);
  });

  it('is written composed, whichever way it arrived', () => {
    expect(validateAndSanitizeName(decomposed)).toBe(composed);
    expect(validateAndSanitizeName(composed)).toBe(composed);
  });

  it('is measured as it is written, not as it arrived', () => {
    const atLimit = 'ё'.normalize('NFC').repeat(MAX_NAME_LENGTH);

    expect(validateAndSanitizeName(atLimit.normalize('NFD'))).toBe(atLimit);
  });

  it('is searched for composed, whichever way it was typed or pasted', async () => {
    const ilike = listing();

    await supabaseService.getFiles('user-1', { search: decomposed });
    await supabaseService.getFiles('user-1', { search: composed });

    expect(ilike.mock.calls).toEqual([
      ['name', `%${composed}%`],
      ['name', `%${composed}%`],
    ]);
  });
});
