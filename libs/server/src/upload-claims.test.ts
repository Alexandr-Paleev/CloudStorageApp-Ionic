import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

const { rpc, report } = vi.hoisted(() => ({ rpc: vi.fn(), report: vi.fn() }));

vi.mock('./auth', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));

vi.mock('./report', () => ({
  report: (...args: unknown[]) => report(...args),
}));

import {
  DEMO_OPEN_UPLOADS,
  OPEN_UPLOADS,
  SIGNED_UPLOAD_LIFETIME_S,
  TooManyOpenUploads,
  claimAfterCleaning,
  claimUpload,
  openUploadsFor,
  settleUploads,
  staleUploads,
  uploadIsClaimed,
} from './upload-claims';

const options = { limit: OPEN_UPLOADS, lifetimeSeconds: SIGNED_UPLOAD_LIFETIME_S };

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockImplementation(async (name: string) => {
    if (name === 'claim_upload') return { data: [{ outcome: 'ok', retry_after: 0 }], error: null };
    if (name === 'stale_upload_claims') return { data: [], error: null };
    return { data: null, error: null };
  });
});

describe('claimUpload', () => {
  it('claims the path for the account, with its limit and lifetime', async () => {
    await claimUpload('user-1', 'cloudinary', 'users/user-1/abc', options);

    expect(rpc).toHaveBeenCalledWith('claim_upload', {
      p_user: 'user-1',
      p_provider: 'cloudinary',
      p_path: 'users/user-1/abc',
      p_open_limit: OPEN_UPLOADS,
      p_lifetime: SIGNED_UPLOAD_LIFETIME_S,
    });
  });

  it('refuses when the account holds as many open uploads as it may, and says when to come back', async () => {
    rpc.mockResolvedValue({ data: [{ outcome: 'open', retry_after: 1800 }], error: null });

    const refusal = await claimUpload('user-1', 'r2', 'users/user-1/1_a.pdf', options).catch(
      (error: unknown) => error
    );

    expect(refusal).toBeInstanceOf(TooManyOpenUploads);
    expect(refusal).toMatchObject({ retryAfterSeconds: 1800 });
  });

  it('never says to come back in no time', async () => {
    rpc.mockResolvedValue({ data: [{ outcome: 'open', retry_after: null }], error: null });

    const refusal = await claimUpload('user-1', 'r2', 'users/user-1/1_a.pdf', options).catch(
      (error: unknown) => error
    );

    expect(refusal).toMatchObject({ retryAfterSeconds: 1 });
  });

  it('refuses rather than waves the signature through when it cannot count', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'connection reset' } });

    await expect(claimUpload('user-1', 'cloudinary', 'users/user-1/abc', options)).rejects.toThrow(
      /Could not claim upload: connection reset/
    );
  });

  it('names the migration when the function is not there', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function' },
    });

    await expect(claimUpload('user-1', 'cloudinary', 'users/user-1/abc', options)).rejects.toThrow(
      /migrations\/027_claim_uploads\.sql/
    );
  });

  it('refuses an answer it does not know', async () => {
    rpc.mockResolvedValue({ data: [{ outcome: 'maybe' }], error: null });

    await expect(claimUpload('user-1', 'cloudinary', 'users/user-1/abc', options)).rejects.toThrow(
      /claim_upload answered/
    );
  });
});

describe('uploadIsClaimed', () => {
  it('asks the database for the account, provider and path', async () => {
    rpc.mockResolvedValue({ data: true, error: null });

    await expect(uploadIsClaimed('user-1', 'cloudinary', 'users/user-1/abc')).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith('upload_is_claimed', {
      p_user: 'user-1',
      p_provider: 'cloudinary',
      p_path: 'users/user-1/abc',
    });
  });

  it('is false for anything but true', async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    await expect(uploadIsClaimed('user-1', 'cloudinary', 'users/user-1/abc')).resolves.toBe(false);
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(uploadIsClaimed('user-1', 'cloudinary', 'users/user-1/abc')).resolves.toBe(false);
  });

  it('names migration 034 when the function is not there', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function' },
    });

    await expect(uploadIsClaimed('user-1', 'cloudinary', 'users/user-1/abc')).rejects.toThrow(
      /migrations\/034_hold_account_rows\.sql/
    );
  });
});

describe('staleUploads', () => {
  it('lists the paths the database says are stale', async () => {
    rpc.mockResolvedValue({
      data: [{ claim_path: 'users/user-1/a' }, { claim_path: 'users/user-1/b' }],
      error: null,
    });

    expect(await staleUploads('user-1', 'cloudinary')).toEqual([
      'users/user-1/a',
      'users/user-1/b',
    ]);
    expect(rpc).toHaveBeenCalledWith('stale_upload_claims', {
      p_user: 'user-1',
      p_provider: 'cloudinary',
    });
  });
});

describe('settleUploads', () => {
  it('settles the paths it is given', async () => {
    await settleUploads('user-1', 'r2', ['users/user-1/1_a.pdf']);

    expect(rpc).toHaveBeenCalledWith('settle_uploads', {
      p_user: 'user-1',
      p_provider: 'r2',
      p_paths: ['users/user-1/1_a.pdf'],
    });
  });

  it('asks nothing for no paths', async () => {
    await settleUploads('user-1', 'r2', []);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('never throws: the upload it settles has already been answered for', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'timeout' } });

    await expect(settleUploads('user-1', 'r2', ['users/user-1/1_a.pdf'])).resolves.toBeUndefined();
    expect(report).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ route: 'r2/claims', level: 'warning' })
    );
  });
});

describe('claimAfterCleaning', () => {
  it('removes and settles what the stale claims left, then claims the next upload', async () => {
    const calls: string[] = [];
    rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === 'stale_upload_claims') {
        return {
          data: [{ claim_path: 'users/user-1/old-a' }, { claim_path: 'users/user-1/old-b' }],
          error: null,
        };
      }
      if (name === 'settle_uploads') {
        expect(args.p_paths).toEqual(['users/user-1/old-a', 'users/user-1/old-b']);
      }
      return { data: [{ outcome: 'ok', retry_after: 0 }], error: null };
    });
    const remove = vi.fn(async (_path: string) => undefined);

    await claimAfterCleaning('user-1', 'cloudinary', 'users/user-1/new', options, remove);

    expect(remove.mock.calls.map(([path]) => path)).toEqual([
      'users/user-1/old-a',
      'users/user-1/old-b',
    ]);
    expect(calls).toEqual(['stale_upload_claims', 'settle_uploads', 'claim_upload']);
  });

  it('leaves open what it could not remove, and still claims', async () => {
    rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
      if (name === 'stale_upload_claims') {
        return {
          data: [{ claim_path: 'users/user-1/stuck' }, { claim_path: 'users/user-1/gone' }],
          error: null,
        };
      }
      if (name === 'settle_uploads') expect(args.p_paths).toEqual(['users/user-1/gone']);
      return { data: [{ outcome: 'ok', retry_after: 0 }], error: null };
    });
    const remove = vi.fn(async (path: string) => {
      if (path.endsWith('stuck')) throw new Error('provider unreachable');
    });

    await claimAfterCleaning('user-1', 'r2', 'users/user-1/new', options, remove);

    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'provider unreachable' }),
      expect.objectContaining({ route: 'r2/claims' })
    );
    expect(rpc).toHaveBeenCalledWith('claim_upload', expect.anything());
  });
});

describe('openUploadsFor', () => {
  it('holds a demo account to fewer', () => {
    expect(openUploadsFor(true)).toBe(DEMO_OPEN_UPLOADS);
    expect(openUploadsFor(false)).toBe(OPEN_UPLOADS);
    expect(DEMO_OPEN_UPLOADS).toBeLessThan(OPEN_UPLOADS);
  });
});

describe('the claims in the database', () => {
  const sql = readFileSync(
    new URL('../../../migrations/031_erase_claims_and_revoke_weighing.sql', import.meta.url),
    'utf8'
  );

  /* 027 named the account by a bare id, and a claim still open when the
     account was deleted stayed for good: nothing else settles it. */
  it('go with their account, whoever deletes it (031)', () => {
    expect(sql).toContain('FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;');
    expect(sql).toMatch(/DELETE FROM public\.upload_claims[\s\S]*ADD CONSTRAINT/);
  });
});
