import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockRequest, mockResponse } from '../../libs/server/src/test-utils';

const { FakeAuthError, authenticateUser, signedUrl } = vi.hoisted(() => ({
  FakeAuthError: class FakeAuthError extends Error {},
  authenticateUser: vi.fn(),
  signedUrl: vi.fn(),
}));

vi.mock('../../libs/server/src/auth', () => ({
  AuthError: FakeAuthError,
  authenticateUser: (...args: unknown[]) => authenticateUser(...args),
  supabase: {},
}));

vi.mock('../../libs/server/src/r2', () => ({
  isR2Configured: () => true,
  getS3Client: () => ({}),
  getR2BucketName: () => 'bucket',
}));

/* Claims (ADR 0021) are the database's: stood in for here, and tested in
   libs/server/src/upload-claims.test.ts. */
const claims = vi.hoisted(() => ({
  claimAfterCleaning: vi.fn(async (..._args: unknown[]) => undefined),
  settleUploads: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('../../libs/server/src/upload-claims', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../libs/server/src/upload-claims')>()),
  claimAfterCleaning: (...args: unknown[]) => claims.claimAfterCleaning(...args),
  settleUploads: (...args: unknown[]) => claims.settleUploads(...args),
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: (...args: unknown[]) => signedUrl(...args),
}));

import handler from './[action]';

const ask = (body: Record<string, unknown>) =>
  mockRequest({ query: { action: 'presign-download' }, body });

beforeEach(() => {
  vi.clearAllMocks();
  authenticateUser.mockResolvedValue('user-1');
  signedUrl.mockResolvedValue('https://r2.example/signed');
});

describe('r2 presign-download', () => {
  it('refuses anything but POST', async () => {
    const res = mockResponse();
    await handler(mockRequest({ method: 'GET', query: { action: 'presign-download' } }), res);
    expect(res.statusCode).toBe(405);
  });

  it('answers 401 when the caller is not authenticated', async () => {
    authenticateUser.mockRejectedValue(new FakeAuthError('no token'));
    const res = mockResponse();
    await handler(ask({ key: 'users/user-1/a.pdf' }), res);

    expect(res.statusCode).toBe(401);
    expect(signedUrl).not.toHaveBeenCalled();
  });

  it('requires a key', async () => {
    const res = mockResponse();
    await handler(ask({}), res);
    expect(res.statusCode).toBe(400);
  });

  it('signs a URL for the caller own object', async () => {
    const res = mockResponse();
    await handler(ask({ key: 'users/user-1/a.pdf' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ url: 'https://r2.example/signed' });
  });

  it('refuses to sign somebody else object', async () => {
    // A signed URL needs no further authentication, so handing one out for
    // another user's key would be a straight read of their file.
    const res = mockResponse();
    await handler(ask({ key: 'users/user-2/private.pdf' }), res);

    expect(res.statusCode).toBe(403);
    expect(signedUrl).not.toHaveBeenCalled();
  });

  it('is not fooled by a prefix that merely starts the same', async () => {
    const res = mockResponse();
    await handler(ask({ key: 'users/user-10/private.pdf' }), res);
    expect(res.statusCode).toBe(403);
  });

  /* Nothing in the app asked for another lifetime, and one taken from the
     request let a caller ask for a week, the longest SigV4 allows. */
  it.each([undefined, 60, 604800])(
    'signs for an hour, whatever the caller asks (%s)',
    async (asked) => {
      await handler(ask({ key: 'users/user-1/a.pdf', expiresIn: asked }), mockResponse());
      expect(signedUrl).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
        expiresIn: 3600,
      });
    }
  );

  it('reports a signing failure as 500', async () => {
    signedUrl.mockRejectedValue(new Error('credentials missing'));
    const res = mockResponse();
    await handler(ask({ key: 'users/user-1/a.pdf' }), res);
    expect(res.statusCode).toBe(500);
  });
});
