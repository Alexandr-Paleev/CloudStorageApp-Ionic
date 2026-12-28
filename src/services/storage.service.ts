import supabaseService from './supabase.service';
import { FileMetadata, Folder } from '../schemas/file.schema';
import { providerManager } from '../providers/ProviderManager';
import { withRetry } from '../utils/retry.utils';
import { isRetriableError } from '../utils/http.utils';
import * as Sentry from '../observability/sentry';
import { DEFAULT_STORAGE_LIMIT } from '@cloud-storage/core/tiers';
import { isQuotaRejection } from '../utils/quota.utils';
import { messageOf } from '../utils/postgrest-error';
import r2Service from './r2.service';
import { needsDriveConnected } from './googledrive-auth.service';
import type { PendingUpload } from './upload-store';
import { isSearching, type FileQuery } from '../utils/file-query';
import { folderPaths } from '@cloud-storage/core/folder-paths';
import { isHostedProvider } from '@cloud-storage/core/stored-path';
import type { IStorageProvider, StorageUploadResult } from '../providers/storage.provider';

export type { FileMetadata, Folder };
export type { PendingUpload };
export type { FileQuery };

export type UploadProgress = {
  bytesTransferred: number;
  totalBytes: number;
  progress: number;
};

const storageService = {
  /**
   * Get total storage size used by user
   */
  async getUserStorageSize(userId: string): Promise<number> {
    return supabaseService.getTotalStorageUsed(userId);
  },

  /**
   * Check if user can upload file to local storage (Cloudinary/R2)
   */
  async canUploadToLocal(
    userId: string,
    fileSize: number,
    storageLimit?: number
  ): Promise<boolean> {
    const currentSize = await this.getUserStorageSize(userId);
    const limit = storageLimit ?? DEFAULT_STORAGE_LIMIT;
    return currentSize + fileSize <= limit;
  },

  /** The providers this deployment has set up: the ones a person may choose. */
  configuredProviders(): string[] {
    return providerManager.configuredNames();
  },

  /** The largest file this deployment keeps itself; anything larger can only
   *  go to Google Drive. */
  largestHostedUpload(): number {
    return providerManager.largestHostedUpload();
  },

  /**
   * Upload file and save metadata
   */
  async uploadFile(
    userId: string,
    file: File,
    onProgress?: (progress: UploadProgress) => void,
    folderId: string | null = null,
    useGoogleDrive?: boolean,
    options?: {
      preferredProvider?: string;
      allowedProviders?: string[];
      storageLimit?: number;
      /** Aborting this pauses a resumable upload rather than failing it: the
       *  parts already in the bucket stay, and so does the record that knows
       *  which ones they were. Any other upload it stops, with an AbortError,
       *  which is how the page's Cancel works. */
      signal?: AbortSignal;
      /** Told once the provider is chosen, before a byte travels, whether this
       *  upload can be paused: only then is there a Pause to offer. */
      onStart?: (start: { resumable: boolean }) => void;
    }
  ): Promise<FileMetadata> {
    /* The name first, before a byte travels. It used to be asked only once the
       upload was done, when the row was written, so a name the row refuses —
       "nul.pdf", three hundred characters — went to the provider in full and
       was deleted again. */
    const { validateAndSanitizeName } = await import('../schemas/file.schema');
    validateAndSanitizeName(file.name);

    const provider = await providerManager.selectProvider(file, userId, {
      canUploadToLocal: (size) => this.canUploadToLocal(userId, size, options?.storageLimit),
      useGoogleDrive,
      preferredProvider: options?.preferredProvider,
      allowedProviders: options?.allowedProviders,
    });

    options?.onStart?.({ resumable: provider.resumes?.(file) ?? false });

    const result = await withRetry(
      () => provider.upload(file, userId, onProgress, { signal: options?.signal, folderId }),
      {
        maxRetries: 2,
        // A rejected upload (quota, auth) fails the same way every time — surface
        // it immediately instead of making the user wait through the backoff
        shouldRetry: isRetriableError,
      }
    );

    return this.finalizeUpload(userId, file, result, provider, folderId);
  },

  /**
   * Writes the row that makes an uploaded object a file in this app.
   *
   * Shared by a fresh upload and a resumed one, because the interesting part is
   * what happens when it fails: the object is already in the bucket, and a row
   * that never lands would leave it there uncounted and invisible. The delete
   * below is a compensating transaction — the bucket and the database cannot
   * share one.
   *
   * A provider that records its own uploads (Cloudinary, R2) has the server
   * weigh the object and write the row, and deletes the object itself when it
   * refuses. Nothing is deleted from here for those: a failure that arrives as
   * no answer at all, a dropped connection or a timeout, may come after the
   * server wrote the row, and deleting then left a file listed with nothing
   * behind it. What the server neither recorded nor deleted is an object with
   * no row, which the nightly reconciliation removes (ADR 0018). Only the rest
   * are written from here (migration 020).
   */
  async finalizeUpload(
    userId: string,
    file: { name: string; type: string; size: number },
    result: StorageUploadResult,
    provider: Pick<IStorageProvider, 'delete' | 'record'>,
    folderId: string | null
  ): Promise<FileMetadata> {
    try {
      const { validateAndSanitizeName } = await import('../schemas/file.schema');
      const sanitizedName = validateAndSanitizeName(file.name);

      if (provider.record) {
        return await provider.record(result, { name: sanitizedName, type: file.type, folderId });
      }

      return await supabaseService.saveFileMetadata({
        name: sanitizedName,
        // What the provider says it stored, when it says: the row should
        // describe the asset that exists, not the one that was picked.
        size: result.bytes ?? file.size,
        type: file.type,
        download_url: result.url,
        storage_path: result.path,
        storage_type: result.type as FileMetadata['storage_type'],
        folder_id: folderId,
        user_id: userId,
      });
    } catch (dbError) {
      const overQuota = isQuotaRejection(dbError);

      /* Whose upload it was, and not its name. An object left behind, below,
         is reported by its path, and observability/scrub.ts cuts the name
         out of that. */
      if (!overQuota) {
        Sentry.captureException(dbError, {
          tags: { context: 'storage.uploadFile' },
          extra: { userId },
        });
      }

      if (!provider.record) {
        try {
          await provider.delete(result.path);
        } catch (cleanupError) {
          Sentry.captureException(cleanupError, {
            level: 'fatal',
            tags: { context: 'storage.uploadFile.cleanup' },
            extra: { path: result.path, userId },
          });
        }
      }

      if (overQuota) {
        // Drive and Dropbox really are a way out of this: the trigger does not
        // count what lives in the user's own cloud (see migrations/007), so an
        // upload routed there succeeds while the plan is full.
        throw new Error(
          'Storage limit exceeded. The file was not kept — free up space, ' +
            'upgrade to Pro, or upload to Google Drive / Dropbox instead.'
        );
      }

      throw new Error(
        `Failed to finalize upload: ${messageOf(dbError) ?? 'Unknown database error'}`
      );
    }
  },

  /**
   * Uploads that were interrupted and can still be finished.
   *
   * Only R2 has them: it is the only provider here that uploads in parts, and
   * therefore the only one where "half an upload" is a thing that exists.
   */
  async resumableUploads(userId: string): Promise<PendingUpload[]> {
    return r2Service.resumableUploads(userId);
  },

  /** Takes the account's interrupted uploads, and the files they hold, off this
   *  device. For when the account is gone and nobody can finish them. */
  async forgetUploads(userId: string): Promise<void> {
    await r2Service.forgetUploads(userId);
  },

  /**
   * Finishes an interrupted upload and records the file.
   *
   * Takes the same path to the row as a fresh upload, including the
   * compensating delete — from the database's point of view nothing about this
   * file is unusual, and the quota trigger weighs it exactly the same.
   */
  async resumeUpload(
    userId: string,
    record: PendingUpload,
    onProgress?: (progress: UploadProgress) => void,
    signal?: AbortSignal
  ): Promise<FileMetadata> {
    const result = await r2Service.resumeUpload(
      record,
      (percent) => {
        if (onProgress) {
          onProgress({
            bytesTransferred: Math.round((percent / 100) * record.size),
            totalBytes: record.size,
            progress: percent,
          });
        }
      },
      signal
    );

    const provider = providerManager.getProvider('r2');

    return this.finalizeUpload(
      userId,
      { name: record.fileName, type: record.contentType, size: record.size },
      { url: result.url, path: result.key, type: 'r2', bytes: record.size },
      provider,
      record.folderId
    );
  },

  /** Abandons an interrupted upload and releases the parts R2 is holding. */
  async discardUpload(record: PendingUpload): Promise<void> {
    await r2Service.discardUpload(record);
  },

  /**
   * Get files and folders
   */
  async getItems(userId: string, options: FileQuery = {}) {
    const { folderId = null, page } = options;

    /* Folders are not searched, filtered or sorted with the files: they carry
       none of the same fields, and a search that returned three folders and no
       files would read as "nothing found". While a search is running the
       listing is files only, and the dashboard says so. */
    const wantsFolders = (page === 0 || page === undefined) && !isSearching(options);

    const [files, folders] = await Promise.all([
      supabaseService.getFiles(userId, options),
      wantsFolders ? supabaseService.getFolders(userId, folderId) : Promise.resolve([] as Folder[]),
    ]);
    return { files, folders };
  },

  async getFolder(folderId: string, userId: string): Promise<Folder | null> {
    return supabaseService.getFolder(folderId, userId);
  },

  /**
   * Delete file with user ownership verification
   */
  async deleteFile(fileId: string, userId: string): Promise<void> {
    const file = await this.getFileMetadata(fileId, userId);
    if (!file) {
      throw new Error('File not found or access denied');
    }

    let storageDeleteError: Error | null = null;
    try {
      const provider = providerManager.getProvider(file.storage_type);
      // Pass metadata so the provider knows if it's a PDF (raw) or Image
      await provider.delete(file.storage_path, { type: file.type, name: file.name });
    } catch (error) {
      /* Not a fault: a Drive token lasts an hour. Thrown as it came, so that
         the page can ask the question it needs (ReconnectDriveDialog) rather
         than print a sentence with the reason wrapped out of reach. */
      if (needsDriveConnected(error)) throw error;

      storageDeleteError =
        error instanceof Error ? error : new Error('Unknown storage deletion error');
      Sentry.captureException(storageDeleteError, {
        tags: { context: 'storage.deleteFile', storageType: file.storage_type },
        extra: { fileId, userId },
      });
      throw new Error(`Failed to delete file from storage: ${storageDeleteError.message}`);
    }

    try {
      await supabaseService.deleteFileMetadata(fileId, userId);
    } catch (dbError) {
      Sentry.captureException(dbError, {
        level: 'fatal',
        tags: { context: 'storage.deleteFile.metadata' },
        extra: { fileId, userId },
      });
      throw new Error(`Failed to delete file metadata: ${messageOf(dbError) ?? 'Unknown error'}`);
    }
  },

  /**
   * Takes a file off the list and leaves it where it is.
   *
   * For a file in the person's own Google Drive or Dropbox, when the app
   * cannot reach that account to delete it there: it is theirs either way,
   * and the row is only this app's note of where it went. Never for a file
   * this app stores. The quota counts that row, and without it the bytes
   * would stay in a bucket this app pays for, listed and counted by nothing.
   */
  async forgetFile(fileId: string, userId: string): Promise<void> {
    const file = await supabaseService.getFileMetadata(fileId, userId);
    if (!file) {
      throw new Error('File not found or access denied');
    }
    if (isHostedProvider(file.storage_type)) {
      throw new Error(
        'Only a file kept in Google Drive or Dropbox can be taken off the list alone'
      );
    }

    try {
      await supabaseService.deleteFileMetadata(fileId, userId);
    } catch (dbError) {
      throw new Error(
        `Failed to take the file off the list: ${messageOf(dbError) ?? 'Unknown error'}`
      );
    }
  },

  /**
   * Get single file metadata with user ownership verification
   */
  async getFileMetadata(fileId: string, userId: string): Promise<FileMetadata | null> {
    const file = await supabaseService.getFileMetadata(fileId, userId);

    if (!file) {
      return null;
    }

    try {
      const provider = providerManager.getProvider(file.storage_type);
      if (provider.getSignedUrl) {
        file.download_url = await provider.getSignedUrl(file.storage_path);
      }
    } catch (error) {
      Sentry.captureException(error, {
        tags: { context: 'storage.getFileMetadata.refreshUrl', storageType: file.storage_type },
        extra: { fileId, userId },
      });
    }

    return file;
  },

  /**
   * Rename file with validation and user ownership verification
   */
  async renameFile(fileId: string, userId: string, name: string): Promise<void> {
    const { validateAndSanitizeName } = await import('../schemas/file.schema');
    const sanitizedName = validateAndSanitizeName(name);

    await supabaseService.updateFileMetadata(fileId, userId, { name: sanitizedName });
  },

  /** Puts a file in another folder, or at the top with null. Only the row
   *  changes: where the bytes are has nothing to do with folders. */
  async moveFile(fileId: string, userId: string, folderId: string | null): Promise<void> {
    await supabaseService.updateFileMetadata(fileId, userId, { folder_id: folderId });
  },

  /** Every folder with its path, "Taxes/2026", in the order of the paths. */
  async listFolderPaths(userId: string): Promise<{ id: string; path: string }[]> {
    const folders = await supabaseService.getAllFolders(userId);
    const rows = folders.map((f) => ({ id: f.id!, name: f.name, parent_id: f.parent_id ?? null }));
    return [...folderPaths(rows)]
      .map(([id, path]) => ({ id, path }))
      .sort((a, b) => a.path.localeCompare(b.path));
  },

  /**
   * Folders
   */
  async createFolder(
    userId: string,
    name: string,
    parentId: string | null = null
  ): Promise<Folder> {
    const { validateAndSanitizeName } = await import('../schemas/file.schema');
    const sanitizedName = validateAndSanitizeName(name);

    return await supabaseService.createFolder({
      name: sanitizedName,
      user_id: userId,
      parent_id: parentId,
    });
  },

  async renameFolder(folderId: string, userId: string, name: string): Promise<Folder> {
    const { validateAndSanitizeName } = await import('../schemas/file.schema');
    return supabaseService.renameFolder(folderId, userId, validateAndSanitizeName(name));
  },

  /** The chain from the root down to a folder, for the breadcrumb bar. */
  async getFolderPath(folderId: string, userId: string): Promise<Folder[]> {
    return supabaseService.getFolderPath(folderId, userId);
  },

  /**
   * Deletes a folder, everything under it, and the objects behind them.
   *
   * The files go through deleteFile one at a time — the same path a single
   * deletion takes, provider first and the row second. That is the whole
   * reason this moved up a layer: the previous version deleted the `files`
   * rows straight from the database, which left every object orphaned in
   * Cloudinary, R2 or Storage, unreachable and still charged for.
   *
   * Depth first, so a subfolder is empty before its parent is removed, and a
   * failure halfway leaves a consistent half: what is gone is gone from both
   * places, and what remains is still listed and still deletable.
   *
   * `keepTheirCloud` is the answer to a folder that stopped at a file in
   * Google Drive: such files are taken off the list and left in Drive
   * (forgetFile), and everything else goes as before.
   */
  async deleteFolder(
    folderId: string,
    userId: string,
    options: { keepTheirCloud?: boolean } = {}
  ): Promise<void> {
    const children = await supabaseService.getFolders(userId, folderId);
    for (const child of children) {
      if (child.id) await this.deleteFolder(child.id, userId, options);
    }

    /* Paged rather than fetched whole: a folder with a thousand files would
       otherwise arrive in one response before the first deletion starts. */
    for (;;) {
      const files = await supabaseService.getFiles(userId, {
        folderId,
        page: 0,
        pageSize: 50,
      });
      if (files.length === 0) break;

      /* A row with no id cannot be deleted and would spin this loop forever,
         since the next page would return it again. */
      const deletable = files.filter((file): file is typeof file & { id: string } => !!file.id);
      if (deletable.length === 0) break;

      for (const file of deletable) {
        if (options.keepTheirCloud && !isHostedProvider(file.storage_type)) {
          await this.forgetFile(file.id, userId);
        } else {
          await this.deleteFile(file.id, userId);
        }
      }
    }

    await supabaseService.deleteFolderRow(folderId, userId);
  },
};

export default storageService;
