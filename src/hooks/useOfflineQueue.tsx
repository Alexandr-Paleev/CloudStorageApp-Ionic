import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import * as Sentry from '../observability/sentry';
import { filesChanged } from '../utils/files-changed';
import {
  NotSignedIn,
  REQUEST_DEADLINE_MS,
  coalesce,
  dropOutdated,
  flushQueue,
  withDeadline,
  looksOffline,
  mutationStore,
  targetOf,
  type FlushResult,
  type PendingOp,
} from '../services/mutation-queue';

/** One key, so every component showing the queue is showing the same one. */
const OFFLINE_QUEUE_KEY = ['offlineQueue'] as const;

/**
 * Runs a rename through the same validation the service would have applied.
 *
 * Imported lazily for the same reason the storage layer is: this provider is
 * mounted at the root of the app and the schema is not needed until somebody
 * renames something.
 */
async function sanitiseOp(op: PendingOp): Promise<PendingOp> {
  if (op.kind !== 'renameFile' && op.kind !== 'renameFolder') return op;

  const { validateAndSanitizeName } = await import('../schemas/file.schema');
  return { ...op, name: validateAndSanitizeName(op.name) };
}

/**
 * Changes made offline, and the moment they are sent.
 *
 * The queue itself is in services/mutation-queue.ts; this is the part that
 * knows about React: how many are waiting, what to do when the browser says
 * the network is back, and how to make the screen agree with a change that has
 * not left the device yet.
 */
function useOfflineQueueState() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [lastResult, setLastResult] = useState<FlushResult | null>(null);

  /* The queue is read through TanStack rather than kept in React state.
     Everything else in this app already shares state through that cache, and
     it is shared by construction: one entry, every component reading it, and
     an invalidation that reaches all of them. Component-local state did not
     survive the trip — the mutation runs in one instance of this hook and the
     list is rendered from another. */
  const { data: queued = [] } = useQuery({
    queryKey: [...OFFLINE_QUEUE_KEY, user?.id],
    queryFn: () => mutationStore.list(user!.id),
    enabled: !!user?.id,
    /* Without this the query is paused exactly when it matters: TanStack holds
       queries while the browser reports no network, and IndexedDB does not
       need one. */
    networkMode: 'always',
    staleTime: 0,
  });

  const ops = useMemo(() => coalesce(queued).map((entry) => entry.op), [queued]);

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: OFFLINE_QUEUE_KEY }),
    [queryClient]
  );

  /* Pulled out of `user` once, here, rather than read as `user?.id` inside the
     callback below. The dependency array already said `[user?.id]`, but the
     body reached through `user` — so the compiler inferred the whole object as
     the dependency and refused to keep the memoization, which is a real
     difference: the callback would have been rebuilt on any change to the
     session object, not just to the id it uses. */
  const userId = user?.id;

  /** Runs one queued change for real. */
  const perform = useCallback(
    async (op: PendingOp) => {
      if (!userId) throw new NotSignedIn();

      /* Imported here rather than at the top of the file: this provider sits
         in App.tsx, and a static import would pull the whole storage layer —
         every provider, the SDKs behind them — into the first chunk the
         browser downloads, for code that only runs when a queued change is
         finally sent. The bundle budget caught it. */
      const { default: storageService } = await import('../services/storage.service');

      switch (op.kind) {
        case 'renameFile':
          return storageService.renameFile(op.fileId, userId, op.name);
        case 'deleteFile':
          try {
            return await storageService.deleteFile(op.fileId, userId);
          } catch (error) {
            /* A deletion slower than the deadline is queued while it is still
               running, and then finishes. Sent again it fails, for want of
               the file it is about, and that is the state it was after. */
            if ((await storageService.getFileMetadata(op.fileId, userId)) === null) return;
            throw error;
          }
        case 'renameFolder':
          await storageService.renameFolder(op.folderId, userId, op.name);
          return;
        case 'deleteFolder':
          return storageService.deleteFolder(op.folderId, userId);
      }
    },
    [userId]
  );

  /* One flush at a time. The browser fires `online` more than once on a flaky
     connection, and "Try now" can land on top of a flush already running —
     two passes would read the same queue and perform every change twice. */
  const flushing = useRef<Promise<FlushResult> | null>(null);

  const flush = useCallback(async () => {
    /* Nothing to send on behalf of nobody — and asking would run one account's
       queue as another. */
    if (!user?.id) return { sent: 0, failed: 0, discarded: [], remaining: 0 };
    if (flushing.current) return flushing.current;

    const run = (async () => {
      const result = await flushQueue(perform, user!.id);
      await refresh();
      setLastResult(result);

      /* Something the server refused three times is gone for good. Saying so
         is the least this owes the user, who watched it apply on screen. */
      for (const entry of result.discarded) {
        Sentry.captureException(new Error(`Queued change discarded: ${entry.lastError}`), {
          tags: { context: 'offlineQueue.discarded', kind: entry.op.kind },
        });
      }

      if (result.sent > 0 || result.failed > 0) {
        filesChanged(queryClient, user?.id);
        /* The names on the file's own page, on the breadcrumb bar and in the
           page title, none of which live in the items query. The queue covered
           the old ones while the change was in it, and it is not any more. */
        queryClient.invalidateQueries({ queryKey: ['file'] });
        queryClient.invalidateQueries({ queryKey: ['folder'] });
        queryClient.invalidateQueries({ queryKey: ['folderPath'] });
      }

      return result;
    })();

    flushing.current = run;
    try {
      return await run;
    } catch (error) {
      /* Never rejects. The online handler calls this as `void flush()`, so a
         rejection here is an unhandled promise rejection rather than anything
         a user or a caller can act on — and the queue is still on disk, which
         is the part that matters. */
      Sentry.captureException(error, { tags: { context: 'offlineQueue.flush' } });
      return { sent: 0, failed: 0, discarded: [], remaining: ops.length };
    } finally {
      flushing.current = null;
    }
  }, [perform, refresh, queryClient, user, ops.length]);

  /** When the last change to each row that went straight through was made. */
  const landed = useRef(new Map<string, number>());

  /**
   * Does the thing, or writes it down if the network is not there.
   *
   * The distinction is made by the failure, not by navigator.onLine alone: a
   * browser can be online and still unable to reach this particular host, and
   * that is exactly the case where a lost rename is most annoying.
   */
  const runOrQueue = useCallback(
    /* The trailing comma is load-bearing in a .tsx file: without it the
       parser reads <T> as the start of a JSX element. */
    async <T,>(
      op: PendingOp,
      action: () => Promise<T>,
      { deadline = REQUEST_DEADLINE_MS }: { deadline?: number | null } = {}
    ): Promise<{ queued: boolean }> => {
      /* Asked before trying, because a request made with no network does not
         reliably fail: it can hang on a token refresh that will never happen,
         and a change waiting inside a promise nobody watches is exactly what
         this queue exists to prevent. */
      if (!user?.id) throw new NotSignedIn();
      const madeAt = Date.now();

      /* Sanitised before it is written down, because the offline path skips
         the service that would otherwise do it. Without this an impossible
         name is accepted, shown on the dashboard as though it had been saved,
         and then refused three times by the server and thrown away — and even
         a valid name would be displayed unsanitised, differing from what the
         server eventually stores. */
      const checked = await sanitiseOp(op);

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await mutationStore.add(checked, user.id, madeAt);
        await refresh();
        return { queued: true };
      }

      try {
        /* The deadline exists to notice a request that hangs because there is
           no network. It cannot cancel what it gives up on, so it is only
           applied where a second execution is harmless: deleting a folder
           walks its whole tree, one request per file, and legitimately takes
           longer than any deadline worth setting — timing it out would queue a
           deletion that is still running and later replay it against a
           half-deleted tree. */
        await (deadline === null ? action() : withDeadline(action(), deadline));
        /* An older change to the same row may still be waiting, from when the
           server could not be reached. It is not what the person wants now. */
        landed.current.set(targetOf(checked), madeAt);
        if (await dropOutdated(checked, user.id, madeAt)) await refresh();
        return { queued: false };
      } catch (error) {
        if (!looksOffline(error)) throw error;

        /* A rename that hung while the next one, of the same row, went
           through: written down now, it would be sent after it. A deletion is
           kept whatever came after, as the queue itself keeps one. */
        const isRename = checked.kind === 'renameFile' || checked.kind === 'renameFolder';
        if (isRename && (landed.current.get(targetOf(checked)) ?? 0) > madeAt) {
          return { queued: false };
        }

        await mutationStore.add(checked, user.id, madeAt);
        await refresh();
        return { queued: true };
      }
    },
    [refresh, user]
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  /* Sent on startup as well as on the browser's online event. The case this
     feature was written for — queue a change on a train, close the tab, open
     the app at home — produces no online event at all, because this session
     was never offline. */
  useEffect(() => {
    if (!user?.id) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    void flush();
  }, [user?.id, flush]);

  useEffect(() => {
    /* The browser's own signal, which fires when the interface comes back —
       not proof the server is reachable, which is why flushQueue stops again
       at the first failure that looks like no network. */
    const onOnline = () => void flush();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flush]);

  return { ops, pending: ops.length, flush, runOrQueue, lastResult };
}

export type OfflineQueue = ReturnType<typeof useOfflineQueueState>;

const OfflineQueueContext = createContext<OfflineQueue | null>(null);

/**
 * One queue for the whole app.
 *
 * It was per-page state until a test showed why that cannot work: the delete
 * button on the dashboard runs inside one instance of the hook, and with Ionic
 * keeping pages mounted (and React's StrictMode mounting them twice in
 * development) the instance that queues the change is not always the instance
 * that renders the list. The queue is one thing — it belongs above the pages.
 */
export const OfflineQueueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const value = useOfflineQueueState();
  return <OfflineQueueContext.Provider value={value}>{children}</OfflineQueueContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useOfflineQueue(): OfflineQueue {
  const context = useContext(OfflineQueueContext);
  if (!context) throw new Error('useOfflineQueue must be used inside OfflineQueueProvider');
  return context;
}
