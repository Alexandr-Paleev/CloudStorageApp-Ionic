import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockRequest, mockResponse } from '../../libs/server/src/test-utils';
import { resetRateLimits } from '../../libs/server/src/rate-limit';

const { authenticateUser, destroy, resource } = vi.hoisted(() => ({
  authenticateUser: vi.fn(),
  destroy: vi.fn(),
  resource: vi.fn(),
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

vi.mock('cloudinary', () => ({
  v2: {
    config: vi.fn(),
    uploader: { destroy },
    api: { resource },
    utils: { api_sign_request: () => 'the-signature' },
  },
}));

import handler from './[action]';

const post = (action: string, body?: unknown) => mockRequest({ query: { action }, body });

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimits();
  authenticateUser.mockResolvedValue('user-1');
  process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
  process.env.CLOUDINARY_API_KEY = 'test-key';
  process.env.CLOUDINARY_API_SECRET = 'test-secret';
});

/* A POST with no JSON reaches a function with `undefined` for a body, and
   every action took its fields straight off it: a TypeError, answered 500 and
   reported as a failure, for what was the caller's mistake. */
describe('cloudinary: a body that cannot be a request is refused with 400, not failed', () => {
  it.each([
    ['sign', undefined, 'fileName is required'],
    ['sign', { fileName: 42, size: 1 }, 'fileName is required'],
    ['confirm', undefined, 'publicId is required'],
    ['confirm', { publicId: ['users/user-1/a'] }, 'publicId is required'],
    ['delete', null, 'publicId is required'],
  ])('%s with %j', async (action, body, message) => {
    const res = mockResponse();

    await handler(post(action, body), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message });
    expect(destroy).not.toHaveBeenCalled();
    expect(resource).not.toHaveBeenCalled();
  });
});
