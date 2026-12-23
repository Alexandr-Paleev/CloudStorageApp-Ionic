import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockRequest, mockResponse } from '../../libs/server/src/test-utils';

/**
 * A deployment without R2, as production is: every action answers 501, and
 * nothing is reported. It used to authenticate, claim an upload, fail on the
 * missing bucket name and send the failure to Sentry, for every call of any
 * session, a demo's included.
 */

const { authenticateUser, report, claimAfterCleaning } = vi.hoisted(() => ({
  authenticateUser: vi.fn(async () => 'user-1'),
  report: vi.fn(async () => undefined),
  claimAfterCleaning: vi.fn(async () => undefined),
}));

vi.mock('../../libs/server/src/auth', () => ({
  AuthError: class AuthError extends Error {},
  authenticateUser,
  supabase: {},
}));

vi.mock('../../libs/server/src/r2', () => ({
  isR2Configured: () => false,
  getS3Client: () => {
    throw new Error('R2 credentials are not configured');
  },
  getR2BucketName: () => {
    throw new Error('R2_BUCKET_NAME is not configured');
  },
}));

vi.mock('../../libs/server/src/report', () => ({ report }));

vi.mock('../../libs/server/src/quota', () => ({
  readQuota: async () => ({ limit: 1e9, used: 0, demo: false }),
  quotaRejection: () => null,
}));

vi.mock('../../libs/server/src/upload-claims', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../libs/server/src/upload-claims')>()),
  claimAfterCleaning,
}));

import handler from './[action]';

const KEY = 'users/user-1/1_a.pdf';

beforeEach(() => vi.clearAllMocks());

describe('r2 on a deployment without R2', () => {
  it.each([
    ['presign-upload', { fileName: 'a.pdf', size: 10 }],
    ['presign-download', { key: KEY }],
    ['delete', { key: KEY }],
    ['multipart-create', { fileName: 'a.pdf', size: 10 }],
    ['multipart-sign', { key: KEY, uploadId: 'u', partNumbers: [1] }],
    ['multipart-complete', { key: KEY, uploadId: 'u', parts: [{ partNumber: 1, etag: 'e' }] }],
    ['multipart-abort', { key: KEY, uploadId: 'u' }],
    ['confirm', { key: KEY, name: 'a.pdf', type: 'application/pdf' }],
  ])('%s answers 501 and reports nothing', async (action, body) => {
    const res = mockResponse();
    await handler(
      mockRequest({ query: { action }, body, headers: { authorization: 'Bearer t' } }),
      res
    );

    expect(res.statusCode).toBe(501);
    expect(res.body).toEqual({ message: 'R2 is not configured on the server' });
    expect(authenticateUser).not.toHaveBeenCalled();
    expect(claimAfterCleaning).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  it('still answers 404 for an action it does not have', async () => {
    const res = mockResponse();
    await handler(mockRequest({ query: { action: 'nope' } }), res);
    expect(res.statusCode).toBe(404);
  });
});
