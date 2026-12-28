import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import storageService from './storage.service';
import { providerManager } from '../providers/ProviderManager';
import supabaseService from './supabase.service';
import * as Sentry from '../observability/sentry';
import { withoutSecrets } from '../observability/scrub';
import { HttpError } from '../utils/http.utils';
import { GoogleDriveAuthError } from './googledrive-auth.service';
import { DEFAULT_STORAGE_LIMIT } from '@cloud-storage/core/tiers';
import '../zod-config';
import * as z from 'zod/mini';

vi.mock('../providers/ProviderManager', () => ({
  providerManager: {
    selectProvider: vi.fn(),
    getProvider: vi.fn(),
  },
}));

vi.mock('./supabase.service', () => ({
  default: {
    saveFileMetadata: vi.fn(),
    getTotalStorageUsed: vi.fn(),
    getFileMetadata: vi.fn(),
    deleteFileMetadata: vi.fn(),
    getAllFolders: vi.fn(),
    updateFileMetadata: vi.fn(),
    getFolders: vi.fn(),
    getFiles: vi.fn(),
    deleteFolderRow: vi.fn(),
    renameFolder: vi.fn(),
  },
}));

vi.mock('../observability/sentry', () => ({
  captureException: vi.fn(),
}));

const uploaded = { url: 'https://cdn.example/abc', path: 'user-1/abc', type: 'r2' as const };
const savedRow = { id: 'file-1', name: 'report.pdf' };

function provider(overrides: Record<string, unknown> = {}) {
  return {
    name: 'r2',
    isConfigured: () => true,
    upload: vi.fn(async () => uploaded),
    delete: vi.fn(async () => undefined),
    ...overrides,
  };
}

/* `size` is read-only on a Blob, so the bytes have to actually be there. */
function file(name = 'report.pdf', type = 'application/pdf', size = 1_024) {
  return new File([new Uint8Array(size)], name, { type });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(supabaseService.saveFileMetadata).mockResolvedValue(
    savedRow as unknown as Awaited<ReturnType<typeof supabaseService.saveFileMetadata>>
  );
  // The retry path logs a warning before backing off; the test output is more
  // useful without it.
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe('uploadFile', () => {
  it('writes the metadata the provider handed back', async () => {
    vi.mocked(providerManager.selectProvider).mockResolvedValue(provider());

    const result = await storageService.uploadFile('user-1', file(), undefined, 'folder-9');

    expect(result).toBe(savedRow);
    expect(supabaseService.saveFileMetadata).toHaveBeenCalledWith({
      name: 'report.pdf',
      size: 1_024,
      type: 'application/pdf',
      download_url: uploaded.url,
      storage_path: uploaded.path,
      storage_type: 'r2',
      folder_id: 'folder-9',
      user_id: 'user-1',
    });
  });

  it('records the size the provider says it stored, not the one that was picked', async () => {
    // Cloudinary can hand back a different number than what was sent, and the
    // row should describe the asset that exists.
    vi.mocked(providerManager.selectProvider).mockResolvedValue(
      provider({ upload: vi.fn(async () => ({ ...uploaded, bytes: 512 })) })
    );

    await storageService.uploadFile('user-1', file('photo.png', 'image/png', 4096));

    const [metadata] = vi.mocked(supabaseService.saveFileMetadata).mock.calls[0]!;
    expect(metadata.size).toBe(512);
  });

  it('falls back to the file size for a provider that reports nothing', async () => {
    vi.mocked(providerManager.selectProvider).mockResolvedValue(provider());

    await storageService.uploadFile('user-1', file('report.pdf', 'application/pdf', 2048));

    const [metadata] = vi.mocked(supabaseService.saveFileMetadata).mock.calls[0]!;
    expect(metadata.size).toBe(2048);
  });

  it('strips path separators out of the name before storing it', async () => {
    // The stored name is a label, not a path — the provider decides where the
    // bytes go — but a name carrying separators still has no business in a row
    // that ends up rendered, downloaded and put in a Content-Disposition.
    vi.mocked(providerManager.selectProvider).mockResolvedValue(provider());

    await storageService.uploadFile('user-1', file('../../etc/passwd'));

    const [metadata] = vi.mocked(supabaseService.saveFileMetadata).mock.calls[0]!;
    expect(metadata.name).toBe('.._.._etc_passwd');
  });

  it('refuses a name the row would refuse before a byte travels', async () => {
    // The name used to be asked only once the upload was done, so a file the
    // row refused went to the provider in full and was deleted again.
    const r2 = provider();
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);

    await expect(storageService.uploadFile('user-1', file('NUL.txt'))).rejects.toThrow(
      'Invalid file or folder name'
    );

    expect(providerManager.selectProvider).not.toHaveBeenCalled();
    expect(r2.upload).not.toHaveBeenCalled();
    expect(supabaseService.saveFileMetadata).not.toHaveBeenCalled();
  });

  it('refuses a name past the limit before a byte travels', async () => {
    const r2 = provider();
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);

    await expect(
      storageService.uploadFile('user-1', file(`${'a'.repeat(300)}.pdf`))
    ).rejects.toThrow(/at most 255 characters/);

    expect(r2.upload).not.toHaveBeenCalled();
  });

  it('says what the schema said when the row is refused, not its JSON', async () => {
    const r2 = provider();
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);
    const refusal = z.safeParse(z.object({ size: z.number().check(z.nonnegative()) }), {
      size: -1,
    }).error;
    vi.mocked(supabaseService.saveFileMetadata).mockRejectedValue(refusal);

    await expect(storageService.uploadFile('user-1', file())).rejects.toThrow(
      /^Failed to finalize upload: Too small: expected number to be >=0$/
    );
    expect(r2.delete).toHaveBeenCalledWith(uploaded.path);
  });

  it('deletes the uploaded object when the metadata write fails', async () => {
    // The compensating half of a transaction the database cannot give us: the
    // bytes are already in the bucket by the time the row fails, and without
    // this they would sit there forever, counted by nobody.
    const r2 = provider();
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);
    vi.mocked(supabaseService.saveFileMetadata).mockRejectedValue(new Error('duplicate key'));

    await expect(storageService.uploadFile('user-1', file())).rejects.toThrow(
      'Failed to finalize upload: duplicate key'
    );

    expect(r2.delete).toHaveBeenCalledWith(uploaded.path);
    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ tags: { context: 'storage.uploadFile' } })
    );
  });

  it('reports an orphaned object as fatal but still surfaces the original failure', async () => {
    const r2 = provider({ delete: vi.fn(async () => Promise.reject(new Error('R2 unreachable'))) });
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);
    vi.mocked(supabaseService.saveFileMetadata).mockRejectedValue(new Error('duplicate key'));

    await expect(storageService.uploadFile('user-1', file())).rejects.toThrow(
      'Failed to finalize upload: duplicate key'
    );

    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        level: 'fatal',
        tags: { context: 'storage.uploadFile.cleanup' },
      })
    );
  });

  it('reports a quota rejection from the database as a quota problem', async () => {
    // The trigger from migrations/007 refuses the insert with PT413 — which
    // PostgREST answers as HTTP 413 — and that is an expected answer rather
    // than a fault: the user needs a sentence they can act on, and Sentry does
    // not need the noise.
    const r2 = provider();
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);
    vi.mocked(supabaseService.saveFileMetadata).mockRejectedValue(
      Object.assign(new Error('Storage limit exceeded: 524288000 of 524288000 bytes used'), {
        code: 'PT413',
      })
    );

    await expect(storageService.uploadFile('user-1', file())).rejects.toThrow(
      /Storage limit exceeded\. The file was not kept/
    );

    // Still rolled back: the bytes reached the bucket before the row was tried.
    expect(r2.delete).toHaveBeenCalledWith(uploaded.path);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('retries an upload the server may yet accept', async () => {
    vi.useFakeTimers();
    const r2 = provider({
      upload: vi
        .fn()
        .mockRejectedValueOnce(new HttpError('Bad gateway', 502))
        .mockResolvedValue(uploaded),
    });
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);

    const pending = storageService.uploadFile('user-1', file());
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(pending).resolves.toBe(savedRow);
    expect(r2.upload).toHaveBeenCalledTimes(2);
  });

  it('does not retry a rejection that will repeat — the user waits for nothing', async () => {
    const r2 = provider({
      upload: vi.fn().mockRejectedValue(new HttpError('Storage limit exceeded', 413)),
    });
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);

    await expect(storageService.uploadFile('user-1', file())).rejects.toThrow(
      'Storage limit exceeded'
    );
    expect(r2.upload).toHaveBeenCalledTimes(1);
    expect(supabaseService.saveFileMetadata).not.toHaveBeenCalled();
  });
});

/* A file's name is the owner's. Sentry is told whose upload went wrong and
   which object it left, and what it was called by neither the report nor the
   console, whose lines Sentry keeps as breadcrumbs. */
describe('what an upload tells Sentry', () => {
  const OWNER = '7d0b3e8a-2c4f-4b1e-9a6d-0f5e2c1b3a49';
  const NAME = 'payslip-march.pdf';
  const stored = {
    url: `https://account.r2.example/files/users/${OWNER}/1760950000000_${NAME}`,
    path: `users/${OWNER}/1760950000000_${NAME}`,
    type: 'r2' as const,
  };

  it('reports a failed upload and the object it left without the name', async () => {
    const r2 = provider({
      upload: vi.fn(async () => stored),
      delete: vi.fn(async () => Promise.reject(new Error('R2 unreachable'))),
    });
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);
    vi.mocked(supabaseService.saveFileMetadata).mockRejectedValue(new Error('duplicate key'));

    await expect(storageService.uploadFile(OWNER, file(NAME))).rejects.toThrow('duplicate key');

    // As it is sent: what the app hands Sentry goes through beforeSend first.
    const reports = vi.mocked(Sentry.captureException).mock.calls.map(([, context]) => context);
    expect(reports).toHaveLength(2);
    const sent = JSON.stringify(withoutSecrets(reports));
    expect(sent).not.toContain('payslip');
    expect(sent).toContain(`users/${OWNER}/1760950000000_[name]`);
  });

  it('writes no name to the console when it tries again', async () => {
    vi.useFakeTimers();
    const r2 = provider({
      upload: vi
        .fn()
        .mockRejectedValueOnce(new HttpError('Bad gateway', 502))
        .mockResolvedValue(uploaded),
    });
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);

    const pending = storageService.uploadFile('user-1', file(NAME));
    await vi.advanceTimersByTimeAsync(5_000);
    await pending;

    expect(console.warn).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain('payslip');
  });

  it('reports a row the database refused once, with whose upload it was', async () => {
    // What supabase-js hands over is the body PostgREST answered with, not an
    // Error (src/utils/postgrest-error.test.ts asks a real client).
    const refusal = {
      code: '42501',
      details: null,
      hint: null,
      message: 'new row violates row-level security policy for table "files"',
    };
    vi.mocked(providerManager.selectProvider).mockResolvedValue(provider());
    vi.mocked(supabaseService.saveFileMetadata).mockRejectedValue(refusal);

    await expect(storageService.uploadFile(OWNER, file())).rejects.toThrow(
      `Failed to finalize upload: ${refusal.message}`
    );
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(Sentry.captureException).toHaveBeenCalledWith(refusal, {
      tags: { context: 'storage.uploadFile' },
      extra: { userId: OWNER },
    });
  });
});

describe('canUploadToLocal', () => {
  it("uses the plan's limit when the caller knows it", async () => {
    vi.mocked(supabaseService.getTotalStorageUsed).mockResolvedValue(600 * 1024 * 1024);

    expect(await storageService.canUploadToLocal('user-1', 1, 5 * 1024 * 1024 * 1024)).toBe(true);
    expect(await storageService.canUploadToLocal('user-1', 1)).toBe(false);
  });

  it('allows a file that exactly fills the plan, and nothing past it', async () => {
    vi.mocked(supabaseService.getTotalStorageUsed).mockResolvedValue(DEFAULT_STORAGE_LIMIT - 100);

    expect(await storageService.canUploadToLocal('user-1', 100)).toBe(true);
    expect(await storageService.canUploadToLocal('user-1', 101)).toBe(false);
  });
});

describe('deleteFile', () => {
  it("refuses a file that is not the caller's", async () => {
    vi.mocked(supabaseService.getFileMetadata).mockResolvedValue(null);

    await expect(storageService.deleteFile('file-1', 'user-2')).rejects.toThrow(
      'File not found or access denied'
    );
    expect(supabaseService.deleteFileMetadata).not.toHaveBeenCalled();
  });

  it('keeps the row when the object could not be deleted', async () => {
    // Losing the row first would leave a file nobody can see and nobody can
    // remove, still counted against the quota.
    vi.mocked(supabaseService.getFileMetadata).mockResolvedValue({
      id: 'file-1',
      name: 'report.pdf',
      type: 'application/pdf',
      storage_type: 'r2',
      storage_path: 'user-1/abc',
    } as unknown as Awaited<ReturnType<typeof supabaseService.getFileMetadata>>);
    vi.mocked(providerManager.getProvider).mockReturnValue(
      provider({ delete: vi.fn(async () => Promise.reject(new Error('R2 unreachable'))) })
    );

    await expect(storageService.deleteFile('file-1', 'user-1')).rejects.toThrow(
      'Failed to delete file from storage: R2 unreachable'
    );
    expect(supabaseService.deleteFileMetadata).not.toHaveBeenCalled();
  });

  it('says what the database said when the row could not be deleted', async () => {
    vi.mocked(supabaseService.getFileMetadata).mockResolvedValue({
      id: 'file-1',
      name: 'report.pdf',
      type: 'application/pdf',
      storage_type: 'r2',
      storage_path: 'user-1/abc',
    } as unknown as Awaited<ReturnType<typeof supabaseService.getFileMetadata>>);
    vi.mocked(providerManager.getProvider).mockReturnValue(provider());
    vi.mocked(supabaseService.deleteFileMetadata).mockRejectedValue({
      code: '57014',
      details: null,
      hint: null,
      message: 'canceling statement due to statement timeout',
    });

    await expect(storageService.deleteFile('file-1', 'user-1')).rejects.toThrow(
      'Failed to delete file metadata: canceling statement due to statement timeout'
    );
  });

  /* A Drive token lasts an hour. Wrapped in "Failed to delete file from
     storage", the page could not tell this from a fault, and had nothing to
     offer but a toast; and Sentry heard about every expired token. */
  it('hands back Drive asking to be connected again as it came, and tells Sentry nothing', async () => {
    const refused = new GoogleDriveAuthError('Google Drive is not connected');
    vi.mocked(supabaseService.getFileMetadata).mockResolvedValue({
      id: 'file-1',
      name: 'notes.txt',
      type: 'text/plain',
      storage_type: 'googledrive',
      storage_path: 'drive-file-id',
    } as unknown as Awaited<ReturnType<typeof supabaseService.getFileMetadata>>);
    vi.mocked(providerManager.getProvider).mockReturnValue(
      provider({ name: 'googledrive', delete: vi.fn(async () => Promise.reject(refused)) })
    );

    await expect(storageService.deleteFile('file-1', 'user-1')).rejects.toBe(refused);
    expect(supabaseService.deleteFileMetadata).not.toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});

describe('forgetFile', () => {
  function stored(storage_type: string) {
    vi.mocked(supabaseService.getFileMetadata).mockResolvedValue({
      id: 'file-1',
      name: 'notes.txt',
      type: 'text/plain',
      storage_type,
      storage_path: storage_type === 'googledrive' ? 'drive-file-id' : 'user-1/notes.txt',
    } as unknown as Awaited<ReturnType<typeof supabaseService.getFileMetadata>>);
  }

  it.each(['googledrive', 'dropbox'])(
    'takes a %s file off the list and asks nothing of the provider',
    async (storageType) => {
      stored(storageType);
      vi.mocked(supabaseService.deleteFileMetadata).mockResolvedValue(undefined as never);

      await storageService.forgetFile('file-1', 'user-1');

      expect(supabaseService.deleteFileMetadata).toHaveBeenCalledWith('file-1', 'user-1');
      expect(providerManager.getProvider).not.toHaveBeenCalled();
    }
  );

  /* The quota counts the row. Without it the bytes would stay in a bucket
     this app pays for, listed and counted by nothing. */
  it.each(['cloudinary', 'r2', 'supabase_storage'])(
    'refuses a file this app keeps in %s',
    async (storageType) => {
      stored(storageType);

      await expect(storageService.forgetFile('file-1', 'user-1')).rejects.toThrow(
        'Only a file kept in Google Drive or Dropbox can be taken off the list alone'
      );
      expect(supabaseService.deleteFileMetadata).not.toHaveBeenCalled();
    }
  );

  it("refuses a file that is not the caller's", async () => {
    vi.mocked(supabaseService.getFileMetadata).mockResolvedValue(null);

    await expect(storageService.forgetFile('file-1', 'user-2')).rejects.toThrow(
      'File not found or access denied'
    );
    expect(supabaseService.deleteFileMetadata).not.toHaveBeenCalled();
  });

  it('says what the database said when the row would not go', async () => {
    stored('googledrive');
    vi.mocked(supabaseService.deleteFileMetadata).mockRejectedValue({
      code: '57014',
      details: null,
      hint: null,
      message: 'canceling statement due to statement timeout',
    });

    await expect(storageService.forgetFile('file-1', 'user-1')).rejects.toThrow(
      'Failed to take the file off the list: canceling statement due to statement timeout'
    );
  });
});

describe('getFileMetadata', () => {
  const row = {
    id: 'file-1',
    name: 'report.pdf',
    type: 'application/pdf',
    storage_type: 'r2',
    storage_path: 'user-1/abc',
    download_url: 'https://cdn.example/stale',
  };

  it('refreshes a URL that expires', async () => {
    vi.mocked(supabaseService.getFileMetadata).mockResolvedValue({
      ...row,
    } as unknown as Awaited<ReturnType<typeof supabaseService.getFileMetadata>>);
    vi.mocked(providerManager.getProvider).mockReturnValue(
      provider({ getSignedUrl: vi.fn(async () => 'https://cdn.example/fresh') })
    );

    const file = await storageService.getFileMetadata('file-1', 'user-1');

    expect(file?.download_url).toBe('https://cdn.example/fresh');
  });

  it('still returns the file when signing fails', async () => {
    vi.mocked(supabaseService.getFileMetadata).mockResolvedValue({
      ...row,
    } as unknown as Awaited<ReturnType<typeof supabaseService.getFileMetadata>>);
    vi.mocked(providerManager.getProvider).mockReturnValue(
      provider({ getSignedUrl: vi.fn(async () => Promise.reject(new Error('signing failed'))) })
    );

    const file = await storageService.getFileMetadata('file-1', 'user-1');

    expect(file?.download_url).toBe('https://cdn.example/stale');
    expect(Sentry.captureException).toHaveBeenCalled();
  });
});

describe('deleteFolder', () => {
  type Row = { id: string; name: string; storage_type: string; storage_path: string };

  /** A tree, as the two queries deleteFolder walks would answer it. */
  function tree(layout: {
    folders: Record<string, { id: string }[]>;
    files: Record<string, Row[]>;
  }) {
    vi.mocked(supabaseService.getFolders).mockImplementation(
      async (_userId: string, parentId?: string | null) =>
        (layout.folders[parentId ?? 'root'] ?? []) as never
    );

    /* Emptied as they are read: deleteFolder pages until a folder answers
       nothing, so a static list would loop forever. */
    const remaining = Object.fromEntries(
      Object.entries(layout.files).map(([key, rows]) => [key, [...rows]])
    );
    vi.mocked(supabaseService.getFiles).mockImplementation(
      async (_userId: string, options?: { folderId?: string | null }) => {
        const key = options?.folderId ?? 'root';
        const rows = remaining[key] ?? [];
        return rows.splice(0, rows.length) as never;
      }
    );

    vi.mocked(supabaseService.getFileMetadata).mockImplementation(
      async (fileId: string) =>
        Object.values(layout.files)
          .flat()
          .find((f) => f.id === fileId) as never
    );

    vi.mocked(supabaseService.deleteFileMetadata).mockResolvedValue(undefined as never);
    vi.mocked(supabaseService.deleteFolderRow).mockResolvedValue(undefined as never);
  }

  const row = (id: string): Row => ({
    id,
    name: `${id}.pdf`,
    storage_type: 'r2',
    storage_path: `user-1/${id}`,
  });

  it('deletes the objects, not only the rows', async () => {
    // The whole reason this moved out of supabase.service: it used to delete
    // the files rows straight from the database, leaving every object in the
    // bucket — unreachable, unlisted and still charged for.
    const p = provider();
    vi.mocked(providerManager.getProvider).mockReturnValue(p as never);
    tree({ folders: {}, files: { 'folder-1': [row('file-1'), row('file-2')] } });

    await storageService.deleteFolder('folder-1', 'user-1');

    expect(p.delete).toHaveBeenCalledTimes(2);
    expect(supabaseService.deleteFileMetadata).toHaveBeenCalledTimes(2);
  });

  it('empties a subfolder before removing the folder above it', async () => {
    const p = provider();
    vi.mocked(providerManager.getProvider).mockReturnValue(p as never);
    tree({
      folders: { 'folder-1': [{ id: 'folder-2' }] },
      files: { 'folder-2': [row('file-deep')] },
    });

    await storageService.deleteFolder('folder-1', 'user-1');

    const removed = vi.mocked(supabaseService.deleteFolderRow).mock.calls.map(([id]) => id);
    expect(removed).toEqual(['folder-2', 'folder-1']);
  });

  it('removes the folder row last, once nothing is left inside', async () => {
    const p = provider();
    vi.mocked(providerManager.getProvider).mockReturnValue(p as never);
    tree({ folders: {}, files: { 'folder-1': [row('file-1')] } });

    const order: string[] = [];
    p.delete.mockImplementation(async () => {
      order.push('object');
    });
    vi.mocked(supabaseService.deleteFolderRow).mockImplementation(async () => {
      order.push('folder');
    });

    await storageService.deleteFolder('folder-1', 'user-1');

    expect(order).toEqual(['object', 'folder']);
  });

  it('keeps the folder when a file could not be removed from storage', async () => {
    // A folder row deleted anyway would strand the file: still in the bucket,
    // no longer listed anywhere, and impossible to retry from the interface.
    const p = provider({
      delete: vi.fn(async () => {
        throw new Error('bucket unreachable');
      }),
    });
    vi.mocked(providerManager.getProvider).mockReturnValue(p as never);
    tree({ folders: {}, files: { 'folder-1': [row('file-1')] } });

    await expect(storageService.deleteFolder('folder-1', 'user-1')).rejects.toThrow(
      /bucket unreachable/
    );
    expect(supabaseService.deleteFolderRow).not.toHaveBeenCalled();
  });

  it('removes an empty folder without asking a provider for anything', async () => {
    const p = provider();
    vi.mocked(providerManager.getProvider).mockReturnValue(p as never);
    tree({ folders: {}, files: {} });

    await storageService.deleteFolder('folder-1', 'user-1');

    expect(p.delete).not.toHaveBeenCalled();
    expect(supabaseService.deleteFolderRow).toHaveBeenCalledWith('folder-1', 'user-1');
  });

  describe('with a file in Google Drive inside, and Drive not connected', () => {
    const inDrive: Row = {
      id: 'file-drive',
      name: 'notes.txt',
      storage_type: 'googledrive',
      storage_path: 'drive-file-id',
    };

    /** Drive says what it says without a token; R2 deletes. */
    function providers() {
      const r2 = provider();
      const drive = provider({
        name: 'googledrive',
        delete: vi.fn(async () => Promise.reject(new GoogleDriveAuthError())),
      });
      vi.mocked(providerManager.getProvider).mockImplementation(
        (name: string) => (name === 'googledrive' ? drive : r2) as never
      );
      return { r2, drive };
    }

    it('stops there, keeps the folder, and says Drive has to be connected', async () => {
      providers();
      tree({ folders: {}, files: { 'folder-1': [inDrive] } });

      await expect(storageService.deleteFolder('folder-1', 'user-1')).rejects.toBeInstanceOf(
        GoogleDriveAuthError
      );
      expect(supabaseService.deleteFolderRow).not.toHaveBeenCalled();
    });

    it('asked to keep it there, takes it off the list and deletes the rest', async () => {
      const { r2, drive } = providers();
      tree({
        folders: { 'folder-1': [{ id: 'folder-2' }] },
        files: { 'folder-1': [row('file-1')], 'folder-2': [inDrive] },
      });

      await storageService.deleteFolder('folder-1', 'user-1', { keepTheirCloud: true });

      expect(drive.delete).not.toHaveBeenCalled();
      expect(r2.delete).toHaveBeenCalledWith('user-1/file-1', expect.anything());
      const rows = vi.mocked(supabaseService.deleteFileMetadata).mock.calls.map(([id]) => id);
      expect(rows.sort()).toEqual(['file-1', 'file-drive']);
      const folders = vi.mocked(supabaseService.deleteFolderRow).mock.calls.map(([id]) => id);
      expect(folders).toEqual(['folder-2', 'folder-1']);
    });
  });
});

describe('moving a file', () => {
  it('changes the folder and nothing else', async () => {
    vi.mocked(supabaseService.updateFileMetadata).mockResolvedValue(undefined as never);
    await storageService.moveFile('file-1', 'user-1', null);
    expect(supabaseService.updateFileMetadata).toHaveBeenCalledWith('file-1', 'user-1', {
      folder_id: null,
    });
  });

  it('offers the folders by path, in order', async () => {
    vi.mocked(supabaseService.getAllFolders).mockResolvedValue([
      { id: 'b', name: '2026', parent_id: 'a' },
      { id: 'c', name: 'Home', parent_id: null },
      { id: 'a', name: 'Taxes', parent_id: null },
    ]);
    await expect(storageService.listFolderPaths('user-1')).resolves.toEqual([
      { id: 'c', path: 'Home' },
      { id: 'a', path: 'Taxes' },
      { id: 'b', path: 'Taxes/2026' },
    ]);
  });
});

describe('renameFolder', () => {
  it('sanitises the name the same way creating one does', async () => {
    vi.mocked(supabaseService.renameFolder).mockResolvedValue({ id: 'f1' } as never);

    await storageService.renameFolder('f1', 'user-1', '  Invoices  ');

    const [, , name] = vi.mocked(supabaseService.renameFolder).mock.calls[0]!;
    expect(name).toBe('Invoices');
  });
});

/* The upload page offers Pause only for what can be continued, and the
   provider is what knows. It went by size, and on production, where files go
   to providers that continue nothing, the button showed and did nothing. */
describe('uploadFile — whether the upload can be paused', () => {
  it('says so once the provider is chosen, before a byte travels', async () => {
    const r2 = provider({ resumes: () => true });
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);
    const onStart = vi.fn();

    await storageService.uploadFile('user-1', file(), undefined, null, false, { onStart });

    expect(onStart).toHaveBeenCalledWith({ resumable: true });
    expect(onStart.mock.invocationCallOrder[0]!).toBeLessThan(
      vi.mocked(r2.upload).mock.invocationCallOrder[0]!
    );
  });

  it('says it cannot be for a provider that does not resume', async () => {
    vi.mocked(providerManager.selectProvider).mockResolvedValue(provider());
    const onStart = vi.fn();

    await storageService.uploadFile('user-1', file(), undefined, null, false, { onStart });

    expect(onStart).toHaveBeenCalledWith({ resumable: false });
  });
});

/* Cloudinary and R2 rows are written by the server since migration 020: it
   asks the provider how many bytes it holds, so the browser names no size. */
describe('uploadFile — a provider whose uploads the server records', () => {
  const serverRow = { id: 'file-2', name: 'photo.png', size: 40_000_000 };

  it('has the server record it, and writes no row from here', async () => {
    const record = vi.fn(async () => serverRow);
    vi.mocked(providerManager.selectProvider).mockResolvedValue(provider({ record }));

    const result = await storageService.uploadFile(
      'user-1',
      file('../photo.png', 'image/png', 1),
      undefined,
      'folder-9'
    );

    expect(result).toBe(serverRow);
    expect(record).toHaveBeenCalledWith(uploaded, {
      name: '.._photo.png',
      type: 'image/png',
      folderId: 'folder-9',
    });
    expect(supabaseService.saveFileMetadata).not.toHaveBeenCalled();
  });

  it('says the storage is full when the server refuses with 413, and reports nothing', async () => {
    const r2 = provider({
      record: vi.fn(async () => {
        throw new HttpError('Storage limit exceeded. Using 10 MB of 10 MB', 413);
      }),
    });
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);

    await expect(storageService.uploadFile('user-1', file())).rejects.toThrow(
      'Storage limit exceeded. The file was not kept'
    );
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('reports a failure that is not about room, and leaves the object to the server', async () => {
    const r2 = provider({
      record: vi.fn(async () => {
        throw new HttpError('Could not record the upload', 500);
      }),
    });
    vi.mocked(providerManager.selectProvider).mockResolvedValue(r2);

    await expect(storageService.uploadFile('user-1', file())).rejects.toThrow(
      'Failed to finalize upload: Could not record the upload'
    );
    // The server deletes what it refuses; what it may have recorded is not ours to delete.
    expect(r2.delete).not.toHaveBeenCalled();
    expect(Sentry.captureException).toHaveBeenCalled();
  });

  /* The answer that never came: the connection dropped after the server
     wrote the row. Deleting the object then left a file listed with nothing
     behind it. */
  it('does not delete the object when the answer to recording it never arrived', async () => {
    const cloudinary = provider({
      record: vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    });
    vi.mocked(providerManager.selectProvider).mockResolvedValue(cloudinary);

    await expect(storageService.uploadFile('user-1', file())).rejects.toThrow(
      'Failed to finalize upload: Failed to fetch'
    );
    expect(cloudinary.delete).not.toHaveBeenCalled();
  });
});
