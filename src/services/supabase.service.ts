import { supabase } from '../supabase/supabase.config';
import * as z from 'zod/mini';
import { readAll } from '@cloud-storage/core/read-all';
import { FileMetadata, Folder, FileMetadataSchema, FolderSchema } from '../schemas/file.schema';
import * as Sentry from '../observability/sentry';
import {
  DEFAULT_DIRECTION,
  DEFAULT_SORT,
  DOCUMENT_PREFIXES,
  IMAGE_PREFIX,
  escapeLike,
  scopedToFolder,
  type FileQuery,
} from '../utils/file-query';

const supabaseService = {
  /**
   * The files one screen of the dashboard shows.
   *
   * Searching, sorting and filtering all happen here rather than in the
   * browser, because the list is paginated: a filter applied to the fifteen
   * rows already loaded would find a file only if it was already visible.
   */
  async getFiles(userId: string, options: FileQuery = {}): Promise<FileMetadata[]> {
    const {
      folderId = null,
      page,
      pageSize,
      search,
      sort = DEFAULT_SORT,
      direction = DEFAULT_DIRECTION,
      group = 'all',
    } = options;

    let query = supabase.from('files').select('*').eq('user_id', userId);

    // A search reaches across folders — see scopedToFolder() for why.
    if (scopedToFolder(options)) {
      query = folderId ? query.eq('folder_id', folderId) : query.is('folder_id', null);
    }

    if (search && search.trim()) {
      // Composed, as names are written (validateAndSanitizeName).
      query = query.ilike('name', `%${escapeLike(search.trim().normalize('NFC'))}%`);
    }

    if (group === 'images') {
      query = query.ilike('type', `${IMAGE_PREFIX}%`);
    } else if (group === 'documents') {
      query = query.or(DOCUMENT_PREFIXES.map((prefix) => `type.ilike.${prefix}%`).join(','));
    } else if (group === 'other') {
      // Everything the other two groups would have claimed, refused one prefix
      // at a time: PostgREST has no "none of these" operator.
      for (const prefix of [IMAGE_PREFIX, ...DOCUMENT_PREFIXES]) {
        query = query.not('type', 'ilike', `${prefix}%`);
      }
    }

    // Apply pagination if provided
    if (page !== undefined && pageSize !== undefined) {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      query = query.range(from, to);
    }

    /* Ties broken by id, always. A page is a slice by position, and Postgres
       promises no order among rows that compare equal — the plan it picks
       for one LIMIT and OFFSET can sort them differently from the next.
       Sorted by size alone, files of the same size were listed on two pages
       and others on none: 60 rows of three sizes, in pages of 15, came back
       as 57 different ones. */
    const { data, error } = await query
      .order(sort, { ascending: direction === 'asc' })
      .order('id', { ascending: true });

    if (error) {
      Sentry.captureException(error, { tags: { context: 'supabase.getFiles' } });
      throw error;
    }

    return (data || []) as FileMetadata[];
  },

  /**
   * Bytes the account has stored with the backends this app pays for.
   *
   * Google Drive and Dropbox are not counted: those files live in the user's
   * own cloud. The figure comes from profiles.bytes_used, a counter kept by
   * the trigger in migrations/007 — the same one that enforces the limit.
   */
  async getTotalStorageUsed(userId: string): Promise<number> {
    // One row, not every row. This used to page through the whole files table
    // on each call — and it is called before every upload, alongside the same
    // walk happening again inside the API. profiles.bytes_used is kept by the
    // trigger from migrations/007, which is also what enforces the limit.
    const { data, error } = await supabase
      .from('profiles')
      .select('bytes_used')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      Sentry.captureException(error, { tags: { context: 'supabase.getTotalStorageUsed' } });

      // Deploy order: this column arrives with migrations/007. libs/server/src/quota.ts
      // says the same thing on the server side; without it the symptom is a
      // meter stuck at 0 B and every upload failing, which points nowhere.
      if (/bytes_used/.test(error.message ?? '')) {
        throw new Error(
          'profiles.bytes_used is missing — apply migrations/007_enforce_storage_quota.sql'
        );
      }

      throw error;
    }

    return (data as { bytes_used: number } | null)?.bytes_used ?? 0;
  },

  /**
   * Get all folders for a user in a specific folder
   */
  async getFolders(userId: string, parentId: string | null = null): Promise<Folder[]> {
    try {
      return await readAll<Folder>((from, to) => {
        const query = supabase
          .from('folders')
          .select('*', { count: 'exact' })
          .eq('user_id', userId);
        const level = parentId ? query.eq('parent_id', parentId) : query.is('parent_id', null);
        // By id too: two folders may have one name, and a page needs an order.
        return level.order('name').order('id').range(from, to);
      });
    } catch (error) {
      Sentry.captureException(error, { tags: { context: 'supabase.getFolders' } });
      throw error;
    }
  },

  /**
   * Get single folder metadata
   */
  async getFolder(folderId: string, userId: string): Promise<Folder | null> {
    const { data, error } = await supabase
      .from('folders')
      .select('*')
      .eq('id', folderId)
      .eq('user_id', userId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      Sentry.captureException(error, { tags: { context: 'supabase.getFolder' } });
      throw error;
    }

    return data as Folder;
  },

  /**
   * Create a new folder
   */
  async createFolder(folder: Omit<Folder, 'id' | 'created_at'>): Promise<Folder> {
    const validatedFolder = z.omit(FolderSchema, { id: true, created_at: true }).parse(folder);

    const { data, error } = await supabase
      .from('folders')
      .insert(validatedFolder)
      .select()
      .single();

    if (error) {
      Sentry.captureException(error, { tags: { context: 'supabase.createFolder' } });
      throw error;
    }

    return data as Folder;
  },

  /**
   * Save file metadata
   */
  async saveFileMetadata(metadata: Omit<FileMetadata, 'id' | 'created_at'>): Promise<FileMetadata> {
    const validatedMetadata = z
      .omit(FileMetadataSchema, { id: true, created_at: true })
      .parse(metadata);

    const { data, error } = await supabase
      .from('files')
      .insert(validatedMetadata)
      .select()
      .single();

    if (error) {
      /* Not reported here. The one caller, in storage.service.ts, reports it
         with whose upload it was and leaves a quota refusal out. Sentry drops
         a second capture of an object it has already captured, so while this
         reported it too, the caller's report, the one with the user's id,
         never arrived. */
      throw error;
    }

    return data as FileMetadata;
  },

  /** Every folder of the account, at any depth. */
  async getAllFolders(userId: string): Promise<Folder[]> {
    try {
      return await readAll<Folder>((from, to) =>
        supabase
          .from('folders')
          .select('*', { count: 'exact' })
          .eq('user_id', userId)
          .order('id')
          .range(from, to)
      );
    } catch (error) {
      Sentry.captureException(error, { tags: { context: 'supabase.getAllFolders' } });
      throw error;
    }
  },

  /**
   * The chain from the root down to one folder.
   *
   * Every folder the account owns is read at once, in one request up to a
   * thousand of them, and the chain is walked here, rather than asking the
   * database once per ancestor: a person has dozens of folders, and a breadcrumb bar that costs one
   * round trip per level would be visibly slow at exactly the depth where it
   * starts being useful.
   */
  async getFolderPath(folderId: string, userId: string): Promise<Folder[]> {
    const folders = await this.getAllFolders(userId);

    /* The row type marks id as optional because the schema is shared with the
       shape used before an insert; a row that came back from the database
       always has one. */
    const byId = new Map(folders.filter((f) => !!f.id).map((f) => [f.id as string, f]));
    const path: Folder[] = [];
    /* Nothing in the schema forbids a cycle in parent_id, and a breadcrumb bar
       is a poor place to discover one: without this the loop never ends. */
    const seen = new Set<string>();

    let current = byId.get(folderId);
    while (current) {
      const id = current.id as string;
      if (seen.has(id)) break;
      seen.add(id);
      path.unshift(current);
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }

    return path;
  },

  async renameFolder(folderId: string, userId: string, name: string): Promise<Folder> {
    const { data, error } = await supabase
      .from('folders')
      .update({ name })
      .eq('id', folderId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) {
      Sentry.captureException(error, { tags: { context: 'supabase.renameFolder' } });
      throw error;
    }

    return data as Folder;
  },

  /**
   * Removes one folder row, and only that.
   *
   * It used to delete the whole subtree — subfolders, and every `files` row
   * inside them — with one call. The rows went, and the objects they pointed
   * at stayed in Cloudinary, R2 and Storage: unreachable, unlisted, and
   * charged for. Emptying a folder is now storage.service's job, because it is
   * the layer that can reach a provider; by the time this runs there is
   * nothing left inside.
   */
  async deleteFolderRow(folderId: string, userId: string): Promise<void> {
    const { error } = await supabase
      .from('folders')
      .delete()
      .eq('id', folderId)
      .eq('user_id', userId);

    if (error) {
      Sentry.captureException(error, { tags: { context: 'supabase.deleteFolderRow' } });
      throw error;
    }
  },

  /**
   * Get single file metadata with user ownership check
   */
  async getFileMetadata(fileId: string, userId: string): Promise<FileMetadata | null> {
    const { data, error } = await supabase
      .from('files')
      .select('*')
      .eq('id', fileId)
      .eq('user_id', userId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null;
      }
      Sentry.captureException(error, { tags: { context: 'supabase.getFileMetadata' } });
      throw error;
    }

    return data as FileMetadata | null;
  },

  /**
   * Delete file metadata with user ownership check
   */
  async deleteFileMetadata(fileId: string, userId: string): Promise<void> {
    const { data, error } = await supabase
      .from('files')
      .delete()
      .eq('id', fileId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) {
      Sentry.captureException(error, { tags: { context: 'supabase.deleteFileMetadata' } });
      throw error;
    }

    if (!data) {
      throw new Error('File not found or access denied');
    }
  },

  /**
   * Update file metadata (rename, move) with user ownership check
   */
  async updateFileMetadata(
    fileId: string,
    userId: string,
    updates: Partial<FileMetadata>
  ): Promise<void> {
    const { data, error } = await supabase
      .from('files')
      .update(updates)
      .eq('id', fileId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) {
      Sentry.captureException(error, { tags: { context: 'supabase.updateFileMetadata' } });
      throw error;
    }

    if (!data) {
      throw new Error('File not found or access denied');
    }
  },
};

export default supabaseService;
