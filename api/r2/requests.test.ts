import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockRequest, mockResponse } from '../../libs/server/src/test-utils';
import { resetRateLimits } from '../../libs/server/src/rate-limit';

const { authenticateUser, send } = vi.hoisted(() => ({
  authenticateUser: vi.fn(),
  send: vi.fn(),
}));

vi.mock('../../libs/server/src/auth', () => ({
  AuthError: class AuthError extends Error {},
  authenticateUser: (...args: unknown[]) => authenticateUser(...args),
  authenticate: async (...args: unknown[]) => ({
    id: await authenticateUser(...args),
    email: 'person@example.com',
  }),
  supabase: {},
}));

vi.mock('../../libs/server/src/r2', () => ({
  isR2Configured: () => true,
  getS3Client: () => ({ send }),
  getR2BucketName: () => 'bucket',
}));

import handler from './[action]';

const post = (action: string, body?: unknown) => mockRequest({ query: { action }, body });

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimits();
  authenticateUser.mockResolvedValue('user-1');
  send.mockResolvedValue({});
});

describe('r2: which action a segment names', () => {
  /* The actions were looked up in a plain object, where every object's own
     methods are found as well. `constructor` called Object(req, res, userId)
     and never answered: the function hung until Vercel stopped it. */
  it.each(['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf'])(
    'answers 404 to %s, which is no action, before it reads the token',
    async (name) => {
      const res = mockResponse();

      await handler(post(name, {}), res);

      expect(res.statusCode).toBe(404);
      expect(res.body).toEqual({ message: `Unknown action "${name}"` });
      expect(authenticateUser).not.toHaveBeenCalled();
    }
  );
});

describe('r2: a body that cannot be a request is refused with 400, not failed', () => {
  it.each([
    ['presign-upload', undefined],
    ['presign-download', undefined],
    ['delete', null],
    ['multipart-create', 'not an object'],
    ['multipart-sign', undefined],
    ['multipart-complete', []],
    ['multipart-abort', undefined],
    ['confirm', undefined],
  ])('%s with %j', async (action, body) => {
    const res = mockResponse();

    await handler(post(action, body), res);

    expect(res.statusCode).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses a key that is not text', async () => {
    const res = mockResponse();

    await handler(post('delete', { key: 42 }), res);

    expect(res.statusCode).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses parts with a hole in them rather than failing on it', async () => {
    const res = mockResponse();

    await handler(
      post('multipart-complete', {
        key: 'users/user-1/1_movie.mp4',
        uploadId: 'upload-1',
        parts: [{ partNumber: 1, etag: '"a"' }, null],
      }),
      res
    );

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: 'every part needs a partNumber and an etag' });
  });
});
