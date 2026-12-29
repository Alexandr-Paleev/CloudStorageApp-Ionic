import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import Upload from './Upload';
import storageService from '../services/storage.service';
import googleDriveAuthService from '../services/googledrive-auth.service';
import { renderWithProviders, withQueryClient } from '../test/utils';

/**
 * The queue, not the markup.
 *
 * `Upload.tsx` was the largest untested file in the repository — 156 statements
 * and the only place a failure has to be survivable rather than fatal, because
 * one file the plan will not take must not strand the nine behind it. Every
 * test here is about what the loop does when something goes wrong halfway.
 */

const { uploadFile, navigate, profile, trackFileUpload } = vi.hoisted(() => ({
  uploadFile: vi.fn(),
  navigate: vi.fn(),
  profile: {
    profile: { tier: 'free', storage_limit: 500 * 1024 * 1024, allowed_providers: ['r2'] },
  },
  trackFileUpload: vi.fn(),
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'someone@example.com' } }),
}));

vi.mock('../services/storage.service', () => ({
  default: {
    uploadFile: (...args: unknown[]) => uploadFile(...args),
    getUserStorageSize: vi.fn().mockResolvedValue(0),
    resumableUploads: vi.fn().mockResolvedValue([]),
    resumeUpload: vi.fn(),
    discardUpload: vi.fn(),
  },
}));

vi.mock('../services/googledrive-auth.service', () => ({
  default: { isAuthorized: vi.fn().mockResolvedValue(false), authorize: vi.fn() },
}));

vi.mock('../hooks/useProfile', () => ({ useProfile: () => profile }));

vi.mock('../hooks/useAnalytics', () => ({
  useAnalytics: () => ({ trackFileUpload, trackEvent: vi.fn(), trackError: vi.fn() }),
}));

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return { ...actual, useNavigate: () => navigate, useParams: () => ({}) };
});

function show() {
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<Upload />} />
    </Routes>
  );
}

/** The picker is hidden and driven by its change event, as the page drives it. */
function choose(...names: string[]) {
  const input = document.querySelector('#file-input') as HTMLInputElement;
  const files = names.map((name) => new File(['x'], name, { type: 'text/plain' }));
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  fireEvent.change(input);
}

function uploadButton(): HTMLElement & { disabled?: boolean } {
  return [...document.querySelectorAll('ion-button')].find((b) =>
    /^Upload/.test(b.textContent ?? '')
  ) as HTMLElement & { disabled?: boolean };
}

/** Ionic controls render as custom elements with no implicit ARIA role, so the
 *  remove button is reached through the words it is read out with, which it
 *  holds as text rather than as a label (see UploadQueue). */
function removeButton(name: string): HTMLElement {
  return screen.getByText(`Remove ${name}`).closest('ion-button') as HTMLElement;
}

const MB = 1024 * 1024;

/** A file of a given size, without allocating it: only the size is read. */
function chooseSized(name: string, size: number) {
  const input = document.querySelector('#file-input') as HTMLInputElement;
  const file = new File(['x'], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'size', { value: size });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

/** Several files of given sizes, the same way. */
function chooseSizedFiles(...picked: [name: string, size: number][]) {
  const input = document.querySelector('#file-input') as HTMLInputElement;
  const files = picked.map(([name, size]) => {
    const file = new File(['x'], name, { type: 'application/pdf' });
    Object.defineProperty(file, 'size', { value: size });
    return file;
  });
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  fireEvent.change(input);
}

/** The alert that offers Drive, and one of its buttons as Ionic holds it. */
const driveAlert = () =>
  document.querySelector('ion-alert') as HTMLElement & {
    header?: string;
    message?: string;
    isOpen: boolean;
    buttons: { text: string; handler?: () => unknown }[];
  };
const driveAlertButton = (text: string) =>
  driveAlert().buttons.find((button) => button.text === text)!;

/** Waits until the page is drawn with the space used. That it was asked for is
 *  not enough: pressed before the answer, Upload has nothing to compare with
 *  the plan and sends the queue. The alert says it before it opens. */
const usedIsKnown = (used: string) =>
  waitFor(() => expect(driveAlert().message).toContain(`used ${used} of`));

/** An upload that starts, says whether it can be paused, and stays on its way. */
function uploadingWith(resumable: boolean) {
  uploadFile.mockImplementation((...args: unknown[]) => {
    (args[5] as { onStart: (start: { resumable: boolean }) => void }).onStart({ resumable });
    return new Promise(() => {});
  });
}

const pause = () =>
  [...document.querySelectorAll('ion-button')].find((b) => b.textContent === 'Pause');

const cancel = () =>
  [...document.querySelectorAll('ion-button')].find((b) => b.textContent === 'Cancel');

function landed(storage_type = 'r2') {
  return { id: crypto.randomUUID(), storage_type, name: 'x', size: 1 };
}

beforeEach(() => {
  vi.clearAllMocks();
  profile.profile = { tier: 'free', storage_limit: 500 * 1024 * 1024, allowed_providers: ['r2'] };
  uploadFile.mockResolvedValue(landed());
  vi.mocked(storageService.getUserStorageSize).mockResolvedValue(0);
  vi.mocked(googleDriveAuthService.isAuthorized).mockResolvedValue(false);
  vi.mocked(googleDriveAuthService.authorize).mockResolvedValue('granted');
  /* Added here rather than in the mock above: a Pro account's page asks it,
     and production has R2 switched off and Dropbox never set up. */
  Object.assign(storageService, {
    configuredProviders: () => ['cloudinary', 'supabase_storage', 'googledrive'],
    // Supabase Storage's, which is the largest production keeps itself.
    largestHostedUpload: () => 50 * MB,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

/* Where a Pro account's files go. R2 and Dropbox were offered here although
   production has neither, and choosing one failed every upload; Drive, chosen
   without being connected, failed them with "Please authorize it first" and
   nowhere on the page to do that. */
describe('Upload: choosing where the files go', () => {
  const option = (name: string) => screen.getByRole('button', { name });
  const toast = () => document.querySelector('ion-toast') as HTMLElement & { message?: string };

  beforeEach(() => {
    profile.profile = {
      tier: 'pro',
      storage_limit: 5 * 1024 ** 3,
      allowed_providers: ['cloudinary', 'r2', 'supabase_storage', 'googledrive', 'dropbox'],
    };
  });

  it('offers only what this deployment has set up', async () => {
    show();

    expect(await screen.findByRole('group', { name: 'Upload to:' })).toBeInTheDocument();
    expect(option('Google Drive')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cloudflare R2' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dropbox' })).toBeNull();
  });

  it('connects Google Drive when it is chosen and not connected yet', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Google Drive' }));

    await waitFor(() => expect(option('Google Drive')).toHaveAttribute('aria-pressed', 'true'));
    expect(googleDriveAuthService.authorize).toHaveBeenCalledTimes(1);
  });

  it('keeps the choice it had when connecting fails, and says why', async () => {
    vi.mocked(googleDriveAuthService.authorize).mockRejectedValue(
      new Error('Google Drive was not connected')
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Google Drive' }));

    await waitFor(() => expect(toast().message).toBe('Google Drive was not connected'));
    expect(option('Google Drive')).toHaveAttribute('aria-pressed', 'false');
    expect(option('Auto')).toHaveAttribute('aria-pressed', 'true');
  });

  it('does not ask to connect a Drive that is connected', async () => {
    vi.mocked(googleDriveAuthService.isAuthorized).mockResolvedValue(true);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Google Drive' }));

    await waitFor(() => expect(option('Google Drive')).toHaveAttribute('aria-pressed', 'true'));
    expect(googleDriveAuthService.authorize).not.toHaveBeenCalled();
  });

  /* The queue used to start with the choice from before the press: a Pro
     account that had picked a provider by hand and filled its plan connected
     Drive, and was then told on every file to upgrade to Pro. */
  it('sends the queue to Drive once Drive is connected for a full plan', async () => {
    vi.mocked(storageService.getUserStorageSize).mockResolvedValue(5 * 1024 ** 3);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Cloudinary' }));
    await waitFor(() => expect(option('Cloudinary')).toHaveAttribute('aria-pressed', 'true'));
    choose('a.txt');
    await usedIsKnown('5120.00 MB');

    fireEvent.click(uploadButton());
    await waitFor(() => expect(driveAlert().isOpen).toBe(true));
    // Over the plan there is no "rest" that fits: Drive or nothing.
    expect(driveAlert().buttons.map((button) => button.text)).toEqual([
      'Cancel',
      'Connect Google Drive',
    ]);
    await act(async () => {
      await driveAlertButton('Connect Google Drive').handler!();
    });

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    const [, , , , useGoogleDrive, options] = uploadFile.mock.calls[0]!;
    expect(useGoogleDrive).toBe(true);
    expect((options as { preferredProvider?: string }).preferredProvider).toBeUndefined();
  });
});

describe('Upload', () => {
  /* Asked when Upload is pressed. A cached "connected" outlived the token
     behind it, and a full account was sent on to uploads that could only
     fail, with nothing offering to connect Drive again. */
  it('stops to offer Drive when the files do not fit and Drive has no token now', async () => {
    let tokenAlive = true;
    vi.mocked(googleDriveAuthService.isAuthorized).mockImplementation(async () => tokenAlive);
    vi.mocked(storageService.getUserStorageSize).mockResolvedValue(500 * 1024 * 1024);
    show();
    choose('a.txt');
    await screen.findByTestId('upload-queue');
    await usedIsKnown('500.00 MB');

    // The hour is up while the page is open.
    tokenAlive = false;
    fireEvent.click(uploadButton());

    await waitFor(() => expect(driveAlert().isOpen).toBe(true));
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('queues every file the picker hands it, and says how many will go', async () => {
    show();
    choose('a.txt', 'b.txt', 'c.txt');

    const queue = await screen.findByTestId('upload-queue');
    for (const name of ['a.txt', 'b.txt', 'c.txt']) {
      expect(within(queue).getByText(name)).toBeInTheDocument();
    }
    expect(uploadButton().textContent).toContain('Upload 3 files');
  });

  /* Sequential on purpose: parallel uploads race for the same quota, the
     trigger serialises them anyway, and the loser gets a 413. */
  it('sends them one at a time, not all at once', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    uploadFile.mockImplementation(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      return landed();
    });

    show();
    choose('a.txt', 'b.txt', 'c.txt');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(3));
    expect(maxInFlight).toBe(1);
  });

  /* The reason this page has a queue at all. */
  it('keeps going after a file is refused, and leaves the failure on screen', async () => {
    uploadFile
      .mockResolvedValueOnce(landed())
      .mockRejectedValueOnce(new Error('File exceeds the storage limit'))
      .mockResolvedValueOnce(landed());

    show();
    choose('first.txt', 'refused.txt', 'third.txt');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(3));
    expect(await screen.findByText(/File exceeds the storage limit/)).toBeInTheDocument();
  });

  /* The count of files not indexed yet is kept for five minutes, so the file
     just uploaded was not offered to "Index them" for that long. */
  it('makes the dashboard ask again which files are not indexed', async () => {
    const { queryClient } = withQueryClient();
    const notIndexed = ['unindexed', 'user-1', 'bge-m3'];
    queryClient.setQueryData(notIndexed, []);
    renderWithProviders(<Upload />, { queryClient });
    choose('a.txt');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard'));
    expect(queryClient.getQueryState(notIndexed)?.isInvalidated).toBe(true);
  });

  it('counts a refused file when it says which one is going', async () => {
    uploadFile
      .mockRejectedValueOnce(new Error('File exceeds the storage limit'))
      .mockImplementation(() => new Promise(() => {}));

    show();
    choose('refused.txt', 'second.txt');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Uploading 2 of 2/)).toBeInTheDocument();
  });

  /* Leaving would hide the failure it belongs to. */
  it('does not navigate away while a file has failed', async () => {
    uploadFile.mockRejectedValue(new Error('provider unavailable'));

    show();
    choose('a.txt');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(uploadFile).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText(/provider unavailable/)).toBeInTheDocument());
    expect(navigate).not.toHaveBeenCalled();
  });

  it('goes back to the dashboard once every file landed', async () => {
    show();
    choose('a.txt', 'b.txt');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard'));
  });

  /* Loading the page again in the middle of an upload loses it, and another
     tab's no to analytics does exactly that (analytics/collectors.ts). */
  it('asks before the page is left while a file is on its way, and not after', async () => {
    let land!: (value: unknown) => void;
    uploadFile.mockImplementation(() => new Promise((resolve) => (land = resolve)));
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    show();
    choose('a.txt');
    expect(leave()).toBe(false);

    fireEvent.click(uploadButton());
    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    expect(leave()).toBe(true);

    land(landed());
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(leave()).toBe(false);
  });

  it('lets the page go once an upload is paused', async () => {
    const paused = Object.assign(new Error('paused'), { name: 'UploadPausedError' });
    uploadFile.mockRejectedValueOnce(paused);

    show();
    choose('a.txt');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(screen.getByText(/paused/)).toBeInTheDocument());
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  /* Pausing raises like a failure and is not one: it stops the queue instead
     of marking the file broken and moving to the next. */
  it('stops the whole queue when an upload is paused, without failing it', async () => {
    const paused = Object.assign(new Error('paused'), { name: 'UploadPausedError' });
    uploadFile.mockRejectedValueOnce(paused).mockResolvedValue(landed());

    show();
    choose('a.txt', 'b.txt', 'c.txt');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(screen.getByText(/paused/)).toBeInTheDocument());
    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('reports the provider a file actually landed on, not the one it asked for', async () => {
    uploadFile.mockResolvedValue(landed('cloudinary'));

    show();
    choose('photo.png');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(trackFileUpload).toHaveBeenCalled());
    expect(trackFileUpload.mock.calls[0]![0]).toMatchObject({ storage_provider: 'cloudinary' });
  });

  it('hands the profile limits down to the service rather than deciding itself', async () => {
    profile.profile = {
      tier: 'pro',
      storage_limit: 5 * 1024 ** 3,
      allowed_providers: ['r2', 'dropbox'],
    };

    show();
    choose('a.txt');
    fireEvent.click(uploadButton());

    await waitFor(() => expect(uploadFile).toHaveBeenCalled());
    expect(uploadFile.mock.calls[0]![5]).toMatchObject({
      allowedProviders: ['r2', 'dropbox'],
      storageLimit: 5 * 1024 ** 3,
    });
  });

  it('has nothing to send until something is chosen', () => {
    show();
    expect(uploadButton().disabled).toBe(true);
  });

  /* A file that has not started can be taken out; one mid-flight cannot, or an
     upload would keep running for a row nobody can see. */
  it('lets a waiting file be removed before the queue starts', async () => {
    show();
    choose('keep.txt', 'drop.txt');

    fireEvent.click(removeButton('drop.txt'));

    await waitFor(() => expect(screen.queryByText('drop.txt')).not.toBeInTheDocument());
    expect(screen.getByText('keep.txt')).toBeInTheDocument();
  });

  /* The unfinished uploads are kept by the browser, not by the account, so on a
     shared device the page has to say whose it wants, or it is shown the last
     person's file names too. */
  it("asks for the signed-in account's interrupted uploads", async () => {
    show();
    await waitFor(() => expect(storageService.resumableUploads).toHaveBeenCalledWith('user-1'));
  });
});

/* Pause was offered by size alone, from 16 MB, and only R2 continues an
   upload. On production, where files go to Supabase Storage and Cloudinary,
   it showed and did nothing: the file went on uploading. */
describe('Upload: pausing', () => {
  it('offers Pause when the provider says the upload can be continued', async () => {
    uploadingWith(true);

    show();
    chooseSized('archive.zip', 20 * MB);
    fireEvent.click(uploadButton());

    await waitFor(() => expect(pause()).toBeDefined());
  });

  it('does not offer it for a large file its provider cannot continue', async () => {
    uploadingWith(false);

    show();
    chooseSized('scan.pdf', 20 * MB);
    fireEvent.click(uploadButton());

    await waitFor(() => expect(uploadFile).toHaveBeenCalled());
    await screen.findByText(/Uploading 1 of 1/);
    expect(pause()).toBeUndefined();
  });
});

/* Nothing but R2 could be stopped, and R2 is off on production: an upload
   whose connection had died held the queue until the page was reloaded. */
describe('Upload: cancelling', () => {
  it('offers Cancel, in place of Pause, for an upload its provider cannot continue', async () => {
    uploadingWith(false);

    show();
    chooseSized('scan.pdf', 20 * MB);
    fireEvent.click(uploadButton());

    await waitFor(() => expect(cancel()).toBeDefined());
    expect(pause()).toBeUndefined();
  });

  it('offers Pause, and no Cancel, for one that can be continued', async () => {
    uploadingWith(true);

    show();
    chooseSized('archive.zip', 20 * MB);
    fireEvent.click(uploadButton());

    await waitFor(() => expect(pause()).toBeDefined());
    expect(cancel()).toBeUndefined();
  });

  it('stops that file alone: it is marked cancelled, and the next one goes', async () => {
    uploadFile
      .mockImplementationOnce((...args: unknown[]) => {
        const { signal, onStart } = args[5] as {
          signal: AbortSignal;
          onStart: (start: { resumable: boolean }) => void;
        };
        onStart({ resumable: false });
        return new Promise((_, reject) =>
          signal.addEventListener('abort', () =>
            reject(new DOMException('Upload aborted', 'AbortError'))
          )
        );
      })
      .mockResolvedValueOnce(landed());

    show();
    choose('stuck.txt', 'next.txt');
    fireEvent.click(uploadButton());
    await waitFor(() => expect(cancel()).toBeDefined());
    fireEvent.click(cancel()!);

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Cancelled/)).toBeInTheDocument();
    // The next file is sent with a signal of its own, not the one Cancel used.
    expect((uploadFile.mock.calls[1]![5] as { signal: AbortSignal }).signal.aborted).toBe(false);
    // Not a pause: nothing is kept to resume, and the page says nothing of one.
    expect(screen.queryByText(/parts already sent are kept/)).toBeNull();

    // And it can be sent again, once the queue has stopped.
    uploadFile.mockResolvedValueOnce(landed());
    fireEvent.click((await screen.findByText('Retry')).closest('ion-button')!);
    await waitFor(() => expect(uploadButton().disabled).toBe(false));
    fireEvent.click(uploadButton());
    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(3));
    expect((uploadFile.mock.calls[2]![1] as File).name).toBe('stuck.txt');
  });

  it('leaves a file that fails on its own after a cancelled one to say why', async () => {
    uploadFile
      .mockImplementationOnce((...args: unknown[]) => {
        const { signal } = args[5] as { signal: AbortSignal };
        return new Promise((_, reject) =>
          signal.addEventListener('abort', () =>
            reject(new DOMException('Upload aborted', 'AbortError'))
          )
        );
      })
      .mockRejectedValueOnce(new Error('provider unavailable'));

    show();
    choose('stuck.txt', 'next.txt');
    fireEvent.click(uploadButton());
    await waitFor(() => expect(cancel()).toBeDefined());
    fireEvent.click(cancel()!);

    expect(await screen.findByText(/provider unavailable/)).toBeInTheDocument();
    expect(screen.getAllByText(/Cancelled/)).toHaveLength(1);
  });
});

/* A file no provider here takes went up in full and was refused at the
   end. Only Drive takes it, so Drive is offered before anything is sent. */
describe('Upload: a file too large to keep here', () => {
  const alert = () => document.querySelector('ion-alert') as HTMLElement & { header?: string };

  it('offers Drive before sending a byte', async () => {
    show();
    chooseSized('scan.pdf', 60 * MB);
    fireEvent.click(uploadButton());

    await waitFor(() => expect(alert().header).toBe('Too Large to Store Here'));
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('connects Drive and sends the queue on', async () => {
    show();
    chooseSized('scan.pdf', 60 * MB);
    fireEvent.click(uploadButton());
    await waitFor(() => expect(alert().header).toBe('Too Large to Store Here'));

    const connect = (
      alert() as unknown as { buttons: { text: string; handler: () => unknown }[] }
    ).buttons.find((button) => button.text === 'Connect Google Drive')!;
    await act(async () => {
      await connect.handler();
    });

    expect(googleDriveAuthService.authorize).toHaveBeenCalledTimes(1);
    expect(uploadFile).toHaveBeenCalledTimes(1);
  });

  it('sends it straight on when Drive is connected', async () => {
    vi.mocked(googleDriveAuthService.isAuthorized).mockResolvedValue(true);

    show();
    chooseSized('scan.pdf', 60 * MB);
    fireEvent.click(uploadButton());

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
  });

  /* Cancel was the only other answer, and it sent nothing: one file only
     Drive takes held back every file that fit. */
  it('sends the files that fit when Drive is not wanted, and says why the large one stayed', async () => {
    uploadFile.mockImplementation(async (_userId: unknown, file: File) => {
      if (file.size > 50 * MB) {
        // What the provider choice answers, before a byte is sent.
        const refusal = new Error('Only Google Drive takes scan.pdf, and Drive is not connected.');
        refusal.name = 'FileTooLargeError';
        throw refusal;
      }
      return landed();
    });

    show();
    chooseSizedFiles(['scan.pdf', 60 * MB], ['notes.pdf', 1 * MB]);
    fireEvent.click(uploadButton());
    await waitFor(() => expect(driveAlert().header).toBe('Too Large to Store Here'));

    await act(async () => {
      await driveAlertButton('Upload the rest').handler!();
    });

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
    expect(googleDriveAuthService.authorize).not.toHaveBeenCalled();
    expect(await screen.findByText(/Only Google Drive takes scan\.pdf/)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('offers nothing to send on when every file is too large', async () => {
    show();
    chooseSized('scan.pdf', 60 * MB);
    fireEvent.click(uploadButton());
    await waitFor(() => expect(driveAlert().header).toBe('Too Large to Store Here'));

    expect(driveAlert().buttons.map((button) => button.text)).toEqual([
      'Cancel',
      'Connect Google Drive',
    ]);
  });
});
