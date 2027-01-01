import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OfflineQueueProvider, useOfflineQueue } from './useOfflineQueue';
import * as queue from '../services/mutation-queue';
import { withQueryClient } from '../test/utils';

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => signedIn }));

const { signedIn, storage } = vi.hoisted(() => ({
  // One object, as the context keeps it: the queue is sent when the user changes.
  signedIn: { user: { id: 'user-1' } },
  storage: {
    renameFile: vi.fn(),
    renameFolder: vi.fn(),
    deleteFile: vi.fn(),
    getFileMetadata: vi.fn(),
  },
}));

vi.mock('../services/storage.service', () => ({ default: storage }));

/** A component that both queues and displays — the two halves that have to agree. */
function Probe() {
  const offline = useOfflineQueue();

  const queueIt = (op: queue.PendingOp) =>
    offline
      .runOrQueue(op, async () => {
        throw new TypeError('Failed to fetch');
      })
      .catch(() => undefined);

  return (
    <div>
      <span data-testid="count">{offline.ops.length}</span>
      <button onClick={() => queueIt({ kind: 'deleteFile', fileId: 'f1' })}>delete</button>
      <button
        onClick={() => queueIt({ kind: 'renameFile', fileId: 'f1', name: '  report .pdf  ' })}
      >
        rename
      </button>
    </div>
  );
}

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <OfflineQueueProvider>
        <Probe />
      </OfflineQueueProvider>
    </QueryClientProvider>
  );
}

let stored: queue.QueuedMutation[] = [];

beforeEach(async () => {
  vi.restoreAllMocks();
  /* The hook asks before it tries: with the browser reporting no network the
     change is written down without a request being made at all. */
  vi.stubGlobal('navigator', { onLine: false });
  const rows: queue.QueuedMutation[] = [];
  vi.spyOn(queue.mutationStore, 'add').mockImplementation(async (op, userId) => {
    const entry = { id: `q${rows.length}`, op, userId, createdAt: rows.length, attempts: 0 };
    rows.push(entry);
    return entry;
  });
  vi.spyOn(queue.mutationStore, 'list').mockImplementation(async () => rows);
  stored = rows;
  vi.spyOn(queue.mutationStore, 'remove').mockResolvedValue(undefined);
});

describe('the offline queue, as a component sees it', () => {
  it('starts empty', async () => {
    show();
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('shows a change queued by the same component', async () => {
    // The part that was broken: the mutation ran in one instance of the hook
    // and the list was rendered from another, so the screen never moved.
    show();
    screen.getByText('delete').click();

    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('1'));
  });
});

describe('a name queued offline', () => {
  it('is sanitised before it is written down', async () => {
    // The offline path skips the service that would normally do it, so an
    // impossible name would be shown as saved and then refused three times by
    // the server and thrown away.
    show();
    screen.getByText('rename').click();

    await waitFor(() => expect(stored).toHaveLength(1));
    expect((stored[0]!.op as { name: string }).name).toBe('report .pdf');
  });

  it('is recorded against the account that made it', async () => {
    show();
    screen.getByText('delete').click();

    await waitFor(() => expect(stored).toHaveLength(1));
    expect(stored[0]!.userId).toBe('user-1');
  });
});

describe('sending what was queued', () => {
  /** The queue with one change in it, sent; what it left, and the cache. */
  async function send(op: queue.PendingOp, cached: readonly unknown[][] = []) {
    vi.stubGlobal('navigator', { onLine: true });
    stored.push({ id: 'q0', op, userId: 'user-1', createdAt: 0, attempts: 0 });
    vi.spyOn(queue.mutationStore, 'remove').mockImplementation(async (id) => {
      const at = stored.findIndex((entry) => entry.id === id);
      if (at >= 0) stored.splice(at, 1);
    });
    vi.spyOn(queue.mutationStore, 'save').mockImplementation(async (entry) => {
      stored[stored.findIndex(({ id }) => id === entry.id)] = entry;
    });

    const { queryClient, wrapper } = withQueryClient();
    for (const key of cached) queryClient.setQueryData(key, {});
    const { result } = renderHook(() => useOfflineQueue(), {
      wrapper: ({ children }) => wrapper({ children: <Provided>{children}</Provided> }),
    });
    // The provider sends on its own when the app starts; this waits for that.
    await act(async () => void (await result.current.flush()));
    await waitFor(() => expect(result.current.lastResult).not.toBeNull());
    return { result, stale: (key: unknown[]) => queryClient.getQueryState(key)?.isInvalidated };
  }

  const Provided = OfflineQueueProvider;

  beforeEach(() => {
    storage.renameFile.mockReset().mockResolvedValue(undefined);
    storage.deleteFile.mockReset().mockResolvedValue(undefined);
    storage.getFileMetadata.mockReset().mockResolvedValue({ id: 'f1' });
  });

  /* The file's own page, the search by meaning and the count of files not
     indexed are kept for minutes. Once the change had gone and left the queue,
     nothing covered the old answer: the page showed the old name again. */
  it('makes every answer that names the file stale', async () => {
    const keys = [
      ['items', 'user-1', 'root'],
      ['file', 'f1', 'user-1'],
      ['smart-search', 'user-1', 'report'],
      ['unindexed', 'user-1', 'bge-m3'],
    ];
    const { stale } = await send({ kind: 'renameFile', fileId: 'f1', name: 'new.pdf' }, keys);

    expect(storage.renameFile).toHaveBeenCalledWith('f1', 'user-1', 'new.pdf');
    expect(keys.map((key) => stale(key))).toEqual([true, true, true, true]);
  });

  /* A deletion slower than the deadline is queued while it is still running,
     and finishes. Sent again, it found no file, was refused three times and
     reported as a change that did not go through. */
  it('takes a file that is already gone for a deletion that was made', async () => {
    storage.deleteFile.mockRejectedValue(new Error('File not found or access denied'));
    storage.getFileMetadata.mockResolvedValue(null);
    const { result } = await send({ kind: 'deleteFile', fileId: 'f1' });

    expect(stored).toHaveLength(0);
    expect(result.current.lastResult).toMatchObject({ failed: 0, discarded: [] });
  });

  it('keeps a deletion that failed while the file is still there', async () => {
    storage.deleteFile.mockRejectedValue(new Error('Failed to delete file from storage: R2'));
    await send({ kind: 'deleteFile', fileId: 'f1' });

    expect(stored).toHaveLength(1);
    expect(stored[0]!.lastError).toContain('Failed to delete');
  });
});

/* The server could not be reached for the first change, and the browser never
   knew: no `online` event comes, and the queue waits. */
describe('a change made after one that is still waiting', () => {
  const server = { reachable: false, names: new Map<string, string>() };
  let clock = 0;

  async function start() {
    vi.stubGlobal('navigator', { onLine: true });
    vi.spyOn(Date, 'now').mockImplementation(() => ++clock);
    server.reachable = false;
    server.names.clear();

    let rows: queue.QueuedMutation[] = [];
    vi.spyOn(queue.mutationStore, 'list').mockImplementation(async () => rows);
    vi.spyOn(queue.mutationStore, 'add').mockImplementation(async (op, userId, madeAt) => {
      const entry = { id: `q${++clock}`, op, userId, createdAt: madeAt, attempts: 0 };
      rows = [...rows, entry];
      return entry;
    });
    vi.spyOn(queue.mutationStore, 'remove').mockImplementation(async (id) => {
      rows = rows.filter((entry) => entry.id !== id);
    });
    const rename = async (id: string, _user: string, name: string) => {
      if (!server.reachable) throw new TypeError('Failed to fetch');
      server.names.set(id, name);
    };
    storage.renameFile.mockReset().mockImplementation(rename);
    storage.renameFolder.mockReset().mockImplementation(rename);

    const { wrapper: Client } = withQueryClient();
    const { result } = renderHook(() => useOfflineQueue(), {
      wrapper: ({ children }) => (
        <Client>
          <OfflineQueueProvider>{children}</OfflineQueueProvider>
        </Client>
      ),
    });
    const change = (op: queue.PendingOp, action: () => Promise<unknown>) =>
      act(async () => void (await result.current.runOrQueue(op, action)));
    return { result, change };
  }

  const file = (name: string, fileId = 'x'): queue.PendingOp => ({
    kind: 'renameFile',
    fileId,
    name,
  });
  const folder = (name: string): queue.PendingOp => ({ kind: 'renameFolder', folderId: 'x', name });

  it.each([
    ['file', file, storage.renameFile],
    ['folder', folder, storage.renameFolder],
  ])('keeps the newer name of a %s, on screen and on the server', async (_kind, to, rename) => {
    const { result, change } = await start();

    await change(to('B'), () => rename('x', 'user-1', 'B'));
    await waitFor(() => expect(result.current.ops).toEqual([to('B')]));

    server.reachable = true;
    await change(to('C'), () => rename('x', 'user-1', 'C'));
    await waitFor(() => expect(result.current.ops).toEqual([]));

    await act(async () => void (await result.current.flush()));
    expect(server.names.get('x')).toBe('C');
  });

  it('leaves the changes of other rows waiting', async () => {
    const { result, change } = await start();
    await change(file('B', 'other'), () => storage.renameFile('other', 'user-1', 'B'));
    await waitFor(() => expect(result.current.ops).toEqual([file('B', 'other')]));

    await change(file('C'), async () => undefined);
    expect(result.current.ops).toEqual([file('B', 'other')]);
  });

  it('does not write down a rename that hung while the next one went through', async () => {
    const { result, change } = await start();
    let hangUp: ((error: Error) => void) | undefined;
    const first = result.current.runOrQueue(
      file('B'),
      () => new Promise((_, reject) => (hangUp = reject))
    );
    await waitFor(() => expect(hangUp).toBeDefined());
    await change(file('C'), async () => undefined);

    await act(async () => {
      hangUp!(new TypeError('Failed to fetch'));
      await first;
    });
    expect(result.current.ops).toEqual([]);
    expect(queue.mutationStore.add).not.toHaveBeenCalled();
  });
});
