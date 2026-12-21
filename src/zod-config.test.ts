import { describe, expect, it, vi } from 'vitest';
import * as z from 'zod/mini';
import { z as full } from 'zod';
import './zod-config';

describe('zod in the app', () => {
  it('compiles nothing, so the content policy has nothing to refuse', () => {
    const compile = vi.spyOn(globalThis, 'Function');
    try {
      expect(z.config().jitless).toBe(true);
      /* The full API's object, because it is the one that compiles: Mini's
         never does, and would pass here with or without the setting. The
         setting is zod's own, shared by both. */
      expect(full.object({ a: full.string(), b: full.number() }).parse({ a: 'x', b: 1 })).toEqual({
        a: 'x',
        b: 1,
      });
      expect(compile).not.toHaveBeenCalled();
    } finally {
      compile.mockRestore();
    }
  });
});
