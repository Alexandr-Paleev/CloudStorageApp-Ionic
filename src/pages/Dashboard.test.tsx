import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import Dashboard from './Dashboard';
import { renderWithProviders } from '../test/utils';
import { overlay, overlays, press } from '../test/overlays';
import { whereHotjarWouldRead } from '../test/hotjar';
import { whereSentryWouldRead } from '../test/sentry';
import { GoogleDriveAuthError } from '../services/googledrive-auth.service';

/**
 * The quota arithmetic, the delete path and what the screen says when a
 * mutation fails: the page's half of each.
 *
 * Not the markup, and not the data. The parts the page is drawn with are
 * components tested beside them in src/components/, for what each shows and
 * which way each of its buttons leads. The hooks the page takes its data from
 * are tested beside them in src/hooks/, for what each decides on its own:
 * which changes go through the offline queue, and what each one makes stale.
 * This file holds the page to putting the two together. The meter reads the
 * limit the profile carries, a delete asks first and then goes through the
 * queue, and a change that fails says so on screen.
 */

const { getItems, deleteFile, createFolder, getUserStorageSize, profile, runOrQueue, ops } =
  vi.hoisted(() => ({
    getItems: vi.fn(),
    deleteFile: vi.fn(),
    createFolder: vi.fn(),
    getUserStorageSize: vi.fn(),
    profile: { profile: undefined as unknown },
    runOrQueue: vi.fn(),
    ops: [] as unknown[],
  }));

const { smartSearch, indexModel, unindexedFiles, indexMany, piecesWithDates, deployment } =
  vi.hoisted(() => ({
    smartSearch: vi.fn(),
    indexModel: vi.fn(),
    unindexedFiles: vi.fn(),
    indexMany: vi.fn(),
    piecesWithDates: vi.fn(),
    deployment: { offersSmartSearch: false },
  }));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'someone@example.com' } }),
}));

vi.mock('../services/storage.service', () => ({
  default: {
    getItems: (...a: unknown[]) => getItems(...a),
    deleteFile: (...a: unknown[]) => deleteFile(...a),
    createFolder: (...a: unknown[]) => createFolder(...a),
    getUserStorageSize: (...a: unknown[]) => getUserStorageSize(...a),
    getFolder: vi.fn().mockResolvedValue(null),
    getFolderPath: vi.fn().mockResolvedValue([]),
    renameFolder: vi.fn(),
    deleteFolder: vi.fn(),
  },
}));

/* The queue lives above the pages in a provider, so the hook is what the page
   reaches for — not a module. Mocked rather than wrapped, because the subject
   here is what the page asks of it. */
vi.mock('../hooks/useOfflineQueue', () => ({
  useOfflineQueue: () => ({
    ops,
    pending: ops.length,
    flush: vi.fn(),
    runOrQueue: (...a: unknown[]) => runOrQueue(...a),
    lastResult: null,
  }),
}));

vi.mock('../services/mutation-queue', async () => {
  const actual = await vi.importActual<typeof import('../services/mutation-queue')>(
    '../services/mutation-queue'
  );
  return { ...actual };
});

vi.mock('../hooks/useProfile', () => ({ useProfile: () => profile }));
vi.mock('../services/auth.service', () => ({ authService: { logout: vi.fn() } }));
vi.mock('../services/ai.service', () => ({
  default: { smartSearch, indexModel, unindexedFiles, indexMany, piecesWithDates },
}));
vi.mock('../utils/smart-search.utils', () => ({
  smartSearchIsOffered: () => deployment.offersSmartSearch,
}));

const MB = 1024 * 1024;

function show(route = '/') {
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/dashboard/:folderId" element={<Dashboard />} />
      <Route path="/ask" element={<p>Ask page</p>} />
    </Routes>,
    { route }
  );
}

/** Ionic controls report through their own events, not through the DOM ones. */
const ionEvent = (element: Element, name: string, value: unknown) =>
  fireEvent(element, new CustomEvent(name, { detail: { value } }));

function ionButtonByText(text: string): HTMLElement {
  return [...document.querySelectorAll('ion-button')].find((b) =>
    (b.textContent ?? '').includes(text)
  ) as HTMLElement;
}

/** The sentence is assembled from several JSX expressions, so it is several
 *  text nodes and getByText cannot see it whole. */
function storageStats(): string {
  return [...document.querySelectorAll('.storage-stats')].map((n) => n.textContent).join(' ');
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  ops.length = 0;
  deployment.offersSmartSearch = false;
  profile.profile = { tier: 'free', storage_limit: 500 * MB, allowed_providers: ['r2'] };
  getItems.mockResolvedValue({ files: [], folders: [] });
  getUserStorageSize.mockResolvedValue(0);
  piecesWithDates.mockResolvedValue([]);
  runOrQueue.mockImplementation((_op: unknown, run: () => Promise<unknown>) => run());
});

describe('Dashboard', () => {
  describe('the storage meter', () => {
    it('reports what is used against the limit the profile carries, not a constant', async () => {
      profile.profile = { tier: 'pro', storage_limit: 5 * 1024 * MB, allowed_providers: ['r2'] };
      getUserStorageSize.mockResolvedValue(100 * MB);

      show();
      await waitFor(() => expect(storageStats()).toMatch(/100\.00 MB of 5\.00 GB used/));
    });

    /* The bar is capped; the sentence is not. An account over its limit has to
       be told it is blocked, and by how much. */
    it('says how far over the limit an account is, and that uploads are blocked', async () => {
      getUserStorageSize.mockResolvedValue(600 * MB);

      show();
      await waitFor(() => expect(storageStats()).toMatch(/over the limit, uploads are blocked/));
      expect(storageStats()).toMatch(/100\.00 MB over the limit/);
    });

    it('marks a Pro account as one', async () => {
      profile.profile = { tier: 'pro', storage_limit: 5 * 1024 * MB, allowed_providers: ['r2'] };

      show();
      expect(await screen.findByText('Pro')).toBeInTheDocument();
    });

    /* A profile that has not loaded must not read as an account with no room:
       the free tier's limit is the honest placeholder. */
    it('falls back to the default limit before the profile arrives', async () => {
      profile.profile = undefined;

      show();
      await waitFor(() => expect(storageStats()).toMatch(/of 500\.00 MB used/));
    });
  });

  describe('deleting a file', () => {
    beforeEach(() => {
      getItems.mockResolvedValue({
        files: [{ id: 'f1', name: 'report.pdf', size: 1024, type: 'application/pdf' }],
        folders: [],
      });
    });

    const confirmation = () => overlay('ion-alert', 'Delete File');

    async function tapTheBin() {
      show();
      expect(await screen.findByText('report.pdf')).toBeInTheDocument();
      fireEvent.click(screen.getByText('Delete report.pdf'));

      /* Several alerts live on this page — rename, delete folder, delete file —
         and all of them are in the DOM whether showing or not. The one that
         matters is found by its header, and `isOpen` is a property rather than
         an attribute, as every Ionic prop is. */
      await waitFor(() => expect(confirmation().isOpen).toBe(true));
    }

    /* Deletion is permanent and there is no trash, so the one thing this page
       must never do is delete on a single tap. */
    it('asks before deleting rather than deleting on the tap', async () => {
      await tapTheBin();

      expect(runOrQueue).not.toHaveBeenCalled();
    });

    /* Through the queue, which is what lets a delete survive being offline.
       The alert has no button to click under jsdom, so this calls the handler
       the page gave it: see test/overlays.ts. A real press, in a real browser,
       is in e2e/offline-queue.spec.ts. */
    it('deletes through the queue once the person has said yes', async () => {
      await tapTheBin();
      press(confirmation(), 'Delete');

      await waitFor(() =>
        expect(runOrQueue).toHaveBeenCalledWith(
          { kind: 'deleteFile', fileId: 'f1' },
          expect.any(Function)
        )
      );
      expect(deleteFile).toHaveBeenCalledWith('f1', 'user-1');
      expect(confirmation().isOpen).toBe(false);
    });

    it('deletes nothing when the person says no', async () => {
      await tapTheBin();
      press(confirmation(), 'Cancel');

      expect(confirmation().isOpen).toBe(false);
      expect(runOrQueue).not.toHaveBeenCalled();
    });

    /* The page's half of a deletion Drive would not take: the question, and
       not "Failed to delete file". What each answer does is the hook's, in
       useStorageMutations.test.tsx. */
    const driveQuestion = () => overlay('ion-alert', 'Google Drive is not connected');
    const failureToast = () =>
      overlays('ion-toast').find((toast) => toast.message === 'Failed to delete file');

    it('asks about Google Drive instead of saying the deletion failed', async () => {
      deleteFile.mockRejectedValue(new GoogleDriveAuthError('Google Drive is not connected'));
      await tapTheBin();
      press(confirmation(), 'Delete');

      await waitFor(() => expect(driveQuestion().isOpen).toBe(true));
      expect(failureToast()?.isOpen).toBe(false);
    });

    it('still says a deletion failed when the reason is anything else', async () => {
      deleteFile.mockRejectedValue(new Error('Failed to delete file from storage: R2 unreachable'));
      await tapTheBin();
      press(confirmation(), 'Delete');

      await waitFor(() => expect(failureToast()?.isOpen).toBe(true));
      expect(driveQuestion().isOpen).toBe(false);
    });
  });

  describe('making a folder', () => {
    const newFolder = () => overlay('ion-alert', 'New Folder');

    async function askForAFolder(route?: string) {
      show(route);
      fireEvent.click(ionButtonByText('New Folder'));
      await waitFor(() => expect(newFolder().isOpen).toBe(true));
    }

    it('makes it at the root, under the name that was typed', async () => {
      createFolder.mockResolvedValue({ id: 'new', name: 'Invoices' });

      await askForAFolder();
      press(newFolder(), 'Create', { folderName: 'Invoices' });

      await waitFor(() => expect(createFolder).toHaveBeenCalledWith('user-1', 'Invoices', null));
      expect(newFolder().isOpen).toBe(false);
    });

    it('makes it inside the folder that is open', async () => {
      createFolder.mockResolvedValue({ id: 'new', name: 'Invoices' });

      await askForAFolder('/dashboard/folder-9');
      press(newFolder(), 'Create', { folderName: 'Invoices' });

      await waitFor(() =>
        expect(createFolder).toHaveBeenCalledWith('user-1', 'Invoices', 'folder-9')
      );
    });

    /* This is the test that could not fail. It looked in the DOM for a Create
       button, found none, because an alert has no buttons under jsdom, waited
       two seconds for a call that could not come, and caught its own timeout.
       It asserted nothing, and was green from the day it was written. */
    it('says so when the folder cannot be made, instead of failing silently', async () => {
      createFolder.mockRejectedValue(new Error('Ensure Supabase is configured'));

      await askForAFolder();
      press(newFolder(), 'Create', { folderName: 'Invoices' });

      await waitFor(() => expect(createFolder).toHaveBeenCalled());
      await waitFor(() =>
        expect(overlays('ion-toast').find((toast) => toast.isOpen)?.message).toBe(
          'Ensure Supabase is configured'
        )
      );
    });
  });

  describe('what it asks the server for', () => {
    it('asks for the root folder at the root, and for the folder it is inside otherwise', async () => {
      show('/dashboard/folder-9');

      await waitFor(() => expect(getItems).toHaveBeenCalled());
      expect(getItems.mock.calls[0]![1]).toMatchObject({ folderId: 'folder-9' });
    });

    /* Fifteen at a time is what makes the filters a query rather than a filter
       over whatever happened to be loaded. */
    it('pages in fifteens', async () => {
      show();

      await waitFor(() => expect(getItems).toHaveBeenCalled());
      expect(getItems.mock.calls[0]![1]).toMatchObject({ page: 0, pageSize: 15 });
    });

    /* "Index them" used to appear only once a search by meaning had run:
       the search's answer was the one place the page learned the model. */
    it('offers to index what is missing without a search first', async () => {
      deployment.offersSmartSearch = true;
      indexModel.mockResolvedValue('@cf/baai/bge-m3');
      unindexedFiles.mockResolvedValue([
        { id: 'f1', name: 'lease.pdf' },
        { id: 'f2', name: 'bill.pdf' },
      ]);
      show();

      expect(await screen.findByText('2 files not indexed yet')).toBeInTheDocument();
      expect(unindexedFiles).toHaveBeenCalledWith('user-1', '@cf/baai/bge-m3');
      expect(smartSearch).not.toHaveBeenCalled();
    });

    it('offers nothing where the deployment has no search by meaning', async () => {
      show();

      await waitFor(() => expect(getItems).toHaveBeenCalled());
      expect(indexModel).not.toHaveBeenCalled();
    });

    /* A file the model cannot read used to stay in "N not indexed", offered
       again on every visit; now it is listed once, with why, and the run
       says so in grey rather than red. */
    it('lists the files it cannot read with the reason, and says so without alarm', async () => {
      deployment.offersSmartSearch = true;
      indexModel.mockResolvedValue('@cf/baai/bge-m3');
      unindexedFiles.mockResolvedValue([{ id: 'f2', name: 'backup.zip' }]);
      indexMany.mockImplementation(async () => {
        unindexedFiles.mockResolvedValue([{ id: 'f2', name: 'backup.zip' }]);
        return {
          indexed: 0,
          skipped: 1,
          failed: 0,
          skips: [{ fileId: 'f2', reason: 'archives are not indexed' }],
        };
      });
      show();

      fireEvent.click(await screen.findByText('Index them'));

      const list = await screen.findByTestId('unreadable-files');
      expect(list).toHaveTextContent('1 file cannot be indexed');
      expect(list).toHaveTextContent('backup.zip');
      expect(list).toHaveTextContent('archives are not indexed');
      expect(screen.queryByText(/not indexed yet/)).not.toBeInTheDocument();
      const toast = await waitFor(() => {
        const found = [...document.querySelectorAll('ion-toast')].find((t) =>
          (t.getAttribute('message') ?? '').startsWith('Nothing could be indexed')
        );
        expect(found).toBeTruthy();
        return found!;
      });
      expect(toast.getAttribute('color')).toBe('dark');
    });

    /* A new term is a new query with nothing to show until it answers, and
       an empty list then said "No files match" and offered a search by
       meaning about a search that had not finished. */
    it('says nothing matches only once the search by name has answered', async () => {
      deployment.offersSmartSearch = true;
      let answer: (page: { files: never[]; folders: never[] }) => void = () => {};
      getItems.mockImplementation((_owner: unknown, options: { search?: string }) =>
        options.search
          ? new Promise((resolve) => {
              answer = resolve;
            })
          : Promise.resolve({ files: [], folders: [] })
      );
      show();

      ionEvent(screen.getByTestId('file-search'), 'ionInput', 'contrato de alquiler');

      await waitFor(() =>
        expect(getItems).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ search: 'contrato de alquiler' })
        )
      );
      expect(screen.queryByText(/No files match/)).not.toBeInTheDocument();
      expect(screen.queryByTestId('try-by-meaning')).not.toBeInTheDocument();

      answer({ files: [], folders: [] });

      expect(await screen.findByTestId('try-by-meaning')).toBeInTheDocument();
    });

    it('offers a demo account no indexing it would be refused', async () => {
      deployment.offersSmartSearch = true;
      profile.profile = {
        tier: 'free',
        storage_limit: 10 * MB,
        allowed_providers: ['supabase_storage'],
        email: 'demo-1763640000000-abc123@example.com',
      };
      indexModel.mockResolvedValue('@cf/baai/bge-m3');
      unindexedFiles.mockResolvedValue([{ id: 'f1', name: 'lease.pdf' }]);
      show();

      await waitFor(() => expect(getItems).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(indexModel).not.toHaveBeenCalled();
      expect(unindexedFiles).not.toHaveBeenCalled();
      expect(screen.queryByText(/not indexed yet/)).not.toBeInTheDocument();
    });

    it('tells a demo account its files can be asked, and takes it there', async () => {
      deployment.offersSmartSearch = true;
      profile.profile = {
        tier: 'free',
        storage_limit: 10 * MB,
        allowed_providers: ['supabase_storage'],
        email: 'demo-1763640000000-abc123@example.com',
      };
      show();

      fireEvent.click(await screen.findByTestId('demo-ask'));

      expect(await screen.findByText('Ask page')).toBeInTheDocument();
    });

    it('says nothing of it to an account that is not a demo', async () => {
      deployment.offersSmartSearch = true;
      profile.profile = {
        tier: 'free',
        storage_limit: 500 * MB,
        allowed_providers: ['r2'],
        email: 'person@example.com',
      };
      show();

      await waitFor(() => expect(getItems).toHaveBeenCalled());
      expect(screen.queryByTestId('demo-ask')).not.toBeInTheDocument();
    });

    it('says nothing of it to a demo account where nobody can ask', async () => {
      profile.profile = {
        tier: 'free',
        storage_limit: 10 * MB,
        allowed_providers: ['supabase_storage'],
        email: 'demo-1763640000000-abc123@example.com',
      };
      show();

      await waitFor(() => expect(getItems).toHaveBeenCalled());
      expect(screen.queryByTestId('demo-ask')).not.toBeInTheDocument();
    });
  });
});

/* What the dashboard draws of the owner's, in one look: its folders and its
   files, each with the buttons that are read out with their names. Hotjar may
   read none of it. */
describe('Dashboard and what Hotjar may record', () => {
  it('shows it no name of a file or a folder', async () => {
    getItems.mockResolvedValue({
      files: [{ id: 'f1', name: 'payslip-march.pdf', size: 1024, type: 'application/pdf' }],
      folders: [{ id: 'd1', name: 'Medical letters', parent_id: null, user_id: 'user-1' }],
    });
    show();

    expect(await screen.findByText('payslip-march.pdf')).toBeInTheDocument();
    expect(screen.getByText('Medical letters')).toBeInTheDocument();
    expect(whereHotjarWouldRead('payslip-march')).toEqual([]);
    expect(whereHotjarWouldRead('Medical letters')).toEqual([]);
  });
});

describe('Dashboard and what Sentry may be told', () => {
  it('describes no tap on it by the name of a file or a folder', async () => {
    getItems.mockResolvedValue({
      files: [{ id: 'f1', name: 'payslip-march.pdf', size: 1024, type: 'application/pdf' }],
      folders: [{ id: 'd1', name: 'Medical letters', parent_id: null, user_id: 'user-1' }],
    });
    show();

    expect(await screen.findByText('payslip-march.pdf')).toBeInTheDocument();
    expect(whereSentryWouldRead('payslip-march')).toEqual([]);
    expect(whereSentryWouldRead('Medical letters')).toEqual([]);
  });
});

describe('the dates ahead in the files', () => {
  const LEASE = { fileId: 'f1', fileName: 'Lease.txt', content: 'Ends on 31 January 2099.' };
  const row = () => screen.findByTestId('dates-ahead');

  beforeEach(() => {
    deployment.offersSmartSearch = true;
    piecesWithDates.mockResolvedValue([LEASE]);
  });

  it('says the soonest, and opens to each with the words of its file', async () => {
    piecesWithDates.mockResolvedValue([
      LEASE,
      { fileId: 'f2', fileName: 'Bill.txt', content: 'Charged on 2 January 2099' },
    ]);
    show();

    const summary = (await row()).querySelector('summary')!.textContent;
    expect(summary).toMatch(/Next date in your files: .*2.*2099, in \d+ days \(1 more\)/);
    expect(screen.getByText('“Ends on 31 January 2099.”')).toBeInTheDocument();
  });

  it('is not there without a date, over a search, in a folder, or where nothing is indexed', async () => {
    piecesWithDates.mockResolvedValue([]);
    const { unmount } = show();
    await waitFor(() => expect(piecesWithDates).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('dates-ahead')).toBeNull();
    unmount();

    show('/dashboard/folder-9').unmount();
    deployment.offersSmartSearch = false;
    show();
    expect(piecesWithDates).toHaveBeenCalledTimes(1);
  });

  it('saves one to a calendar under a name that is not the file’s', async () => {
    const saved: { name: string; body: Blob }[] = [];
    let body: Blob;
    vi.stubGlobal('URL', {
      createObjectURL: (blob: Blob) => ((body = blob), 'blob:date'),
      revokeObjectURL: vi.fn(),
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      saved.push({ name: this.download, body });
    });
    show();
    await row();

    fireEvent.click(ionButtonByText('Add to calendar'));

    expect(saved[0]!.name).toBe('date.ics');
    expect(saved[0]!.body.type).toBe('text/calendar');
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('keeps the name and the words of a file from Hotjar', async () => {
    show();
    await row();
    expect(whereHotjarWouldRead('Lease.txt')).toEqual([]);
    expect(whereHotjarWouldRead('Ends on 31')).toEqual([]);
  });
});
