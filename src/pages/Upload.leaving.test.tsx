import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Link, Route, Routes, useLocation } from 'react-router';
import Upload from './Upload';
import storageService, { type PendingUpload } from '../services/storage.service';
import { renderWithProviders } from '../test/utils';

/**
 * The upload page, left while a file is on its way.
 *
 * With the router itself, unlike `Upload.test.tsx`: what is asked here is where
 * the person ends up. And every upload here ends, because one that does not
 * goes on asking before the tab is closed, in the tests after it too.
 */

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'someone@example.com' } }),
}));

vi.mock('../services/storage.service', () => ({
  default: {
    uploadFile: vi.fn(),
    getUserStorageSize: vi.fn().mockResolvedValue(0),
    resumableUploads: vi.fn(),
    resumeUpload: vi.fn(),
    largestHostedUpload: () => 50 * 1024 * 1024,
  },
}));

vi.mock('../services/googledrive-auth.service', () => ({
  default: { isAuthorized: vi.fn().mockResolvedValue(false) },
}));

vi.mock('../hooks/useProfile', () => ({
  useProfile: () => ({
    profile: { tier: 'free', storage_limit: 500 * 1024 * 1024, allowed_providers: ['r2'] },
  }),
}));

const interrupted: PendingUpload = {
  key: 'users/user-1/archive.zip',
  uploadId: 'upload-1',
  fileName: 'archive.zip',
  size: 100,
  contentType: 'application/zip',
  partSize: 50,
  partCount: 2,
  completed: [],
  file: new File(['x'], 'archive.zip'),
  folderId: null,
  createdAt: 1,
  updatedAt: 1,
};

function Where() {
  return (
    <>
      <span data-testid="at">{useLocation().pathname}</span>
      <Link to="/ask">leave</Link>
    </>
  );
}

const at = () => screen.getByTestId('at').textContent;
const button = (words: RegExp) =>
  [...document.querySelectorAll('ion-button')].find((b) => words.test(b.textContent ?? ''));

/** Whether the browser would ask before closing the tab. */
function asksBeforeClosing() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

let land!: () => Promise<void>;

beforeEach(() => {
  const onItsWay = () =>
    new Promise<never>((resolve) => {
      land = () => act(async () => resolve({ id: 'f1', storage_type: 'r2', size: 1 } as never));
    });
  vi.mocked(storageService.uploadFile).mockReset().mockImplementation(onItsWay);
  vi.mocked(storageService.resumeUpload).mockReset().mockImplementation(onItsWay);
  vi.mocked(storageService.resumableUploads).mockResolvedValue([interrupted]);
});

async function upload() {
  const input = document.querySelector('#file-input') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.txt')] });
  fireEvent.change(input);
  fireEvent.click(button(/^Upload/)!);
  await waitFor(() => expect(storageService.uploadFile).toHaveBeenCalled());
}

async function resume() {
  await waitFor(() => expect(button(/^Resume/)).toBeDefined());
  fireEvent.click(button(/^Resume/)!);
  await waitFor(() => expect(storageService.resumeUpload).toHaveBeenCalled());
}

function show() {
  renderWithProviders(
    <>
      <Where />
      <Routes>
        <Route path="/upload" element={<Upload />} />
        <Route path="*" element={null} />
      </Routes>
    </>,
    { route: '/upload' }
  );
}

describe.each([
  ['an upload', upload],
  ['a resumed upload', resume],
])('%s', (_name, start) => {
  it('ends on the dashboard for a person who waited', async () => {
    show();
    await start();
    await land();
    await waitFor(() => expect(at()).toBe('/dashboard'));
  });

  it('leaves a person who went elsewhere where they are', async () => {
    show();
    await start();
    fireEvent.click(screen.getByText('leave'));
    expect(at()).toBe('/ask');
    await land();
    await waitFor(() => expect(asksBeforeClosing()).toBe(false));
    expect(at()).toBe('/ask');
  });

  /* Loading the page again in the middle of an upload loses it, and another
     tab's no to analytics does exactly that (analytics/collectors.ts). */
  it('has the browser ask before the tab is closed, on any page, and not after', async () => {
    show();
    expect(asksBeforeClosing()).toBe(false);
    await start();
    expect(asksBeforeClosing()).toBe(true);
    fireEvent.click(screen.getByText('leave'));
    expect(asksBeforeClosing()).toBe(true);
    await land();
    await waitFor(() => expect(asksBeforeClosing()).toBe(false));
  });
});

it('lets the tab go once an upload is paused', async () => {
  const paused = Object.assign(new Error('paused'), { name: 'UploadPausedError' });
  vi.mocked(storageService.uploadFile).mockRejectedValueOnce(paused);

  show();
  await upload();
  await waitFor(() => expect(screen.getByText(/paused/)).toBeInTheDocument());
  expect(asksBeforeClosing()).toBe(false);
});
