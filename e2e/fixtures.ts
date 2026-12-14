import { test as base, expect, type Browser, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

/**
 * A signed-in browser, and the throwaway account behind it.
 *
 * This machinery used to live inside billing-entry.spec.ts, which meant every
 * scenario needing a session had to copy a hundred lines of admin-API calls
 * before it could test anything. Here it costs one import.
 *
 * The account is per test, not per file or per worker. That is what lets the
 * suite run in parallel: two tests never see each other's files because they
 * never share an owner. It costs two admin calls per test, which is cheap next
 * to a browser launch.
 */

/* The local secrets, when there is a .env. Node reads it into process.env and
   leaves alone whatever is set already, which is how CI supplies these. It
   used to be parsed here, line by line. */
try {
  process.loadEnvFile('.env');
} catch {
  /* no .env — CI sets the variables itself */
}

const read = (name: string) => process.env[name] || '';

/** Any variable from .env or the environment — CI supplies these through the latter. */
export const env = read;

export const SUPABASE_URL = read('SUPABASE_URL') || read('VITE_SUPABASE_URL');
const SERVICE_KEY = read('SUPABASE_SERVICE_ROLE_KEY');
export const SUPABASE_ANON_KEY = read('VITE_SUPABASE_ANON_KEY');
const ANON_KEY = SUPABASE_ANON_KEY;

/**
 * Specs needing a session start with
 *   test.skip(!supabaseReady, 'needs Supabase credentials in .env');
 * so a fresh clone without secrets reports them as skipped rather than failing.
 */
export const supabaseReady = Boolean(SUPABASE_URL && SERVICE_KEY && ANON_KEY);

/** supabase-js keeps the session under sb-<project-ref>-auth-token */
const storageKey = supabaseReady
  ? `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`
  : 'unused';

const adminHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
};

async function admin(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${SUPABASE_URL}${path}`, {
    ...init,
    headers: { ...adminHeaders, ...(init.headers as Record<string, string>) },
  });
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  /** For calling /api/* the way the app does */
  accessToken: string;
}

async function createUser(): Promise<{ user: TestUser; session: unknown }> {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  /* A real account in the live database for as long as the test runs, so its
     password comes from the cryptographic generator, as a demo account's does. */
  const password = `E2e!${randomUUID()}`;

  const created = await (
    await admin('/auth/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify({ email, password, email_confirm: true }),
    })
  ).json();

  if (!created?.id) {
    throw new Error(`could not create a test user: ${JSON.stringify(created)}`);
  }

  const session = await (
    await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
  ).json();

  const accessToken = (session as { access_token?: string }).access_token;
  if (!accessToken) {
    throw new Error(`could not sign the test user in: ${JSON.stringify(session)}`);
  }

  return { user: { id: created.id, email, password, accessToken }, session };
}

/**
 * Deleting the account is not enough.
 *
 * files.user_id and folders.user_id are plain UUID columns with no foreign key
 * to auth.users, so removing the user leaves their rows behind forever — and
 * these tests run against a real project. Everything the account owns goes
 * first, in an order the cascades allow: storage objects, then files (which
 * cascades to shared_links through file_id), then folders. Deleting the user
 * last takes profiles and dropbox_connections with it.
 */
export async function deleteUser(userId: string): Promise<void> {
  const listed = await admin('/storage/v1/object/list/files', {
    method: 'POST',
    body: JSON.stringify({ prefix: `${userId}/`, limit: 200 }),
  });

  if (listed.ok) {
    const objects = (await listed.json()) as { name: string }[];
    if (objects.length > 0) {
      await admin('/storage/v1/object/files', {
        method: 'DELETE',
        body: JSON.stringify({ prefixes: objects.map((o) => `${userId}/${o.name}`) }),
      });
    }
  }

  await admin(`/rest/v1/files?user_id=eq.${userId}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });
  await admin(`/rest/v1/folders?user_id=eq.${userId}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });

  // Checked, and retried once after a pause. This call used to be made and
  // forgotten, which is how accounts accumulated in a real project while every
  // run reported success — a cleanup that fails silently is worse than no
  // cleanup, because nothing ever tells you it is not happening.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const deleted = await admin(`/auth/v1/admin/users/${userId}`, { method: 'DELETE' });
    if (deleted.ok) return;

    // Already gone is the state this function exists to reach, so it is not a
    // failure. A test that deletes its own account through the app — which is
    // now a thing the app can do — would otherwise fail in teardown, having
    // passed.
    if (deleted.status === 404) return;

    if (attempt === 2) {
      throw new Error(
        `could not delete ${userId}: ${deleted.status} ${await deleted.text().catch(() => '')}`
      );
    }
    // An immediate retry would only ask the same overloaded thing again.
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

/** The addresses createUser makes, and nothing else: example.com takes no mail. */
const SUITE_ADDRESS = /^e2e-\d+-[a-z0-9]*@example\.com$/;

/** Older than this, an account cannot belong to a run still going: a whole
 *  run takes minutes, and a run on another branch may be going right now. */
const ABANDONED_AFTER_MS = 60 * 60 * 1000;

/** Users per page of the admin listing. */
const PAGE = 200;

/**
 * Deletes the accounts earlier runs left behind, and says how many.
 *
 * Teardown is careful, and it runs only in a run that gets to the end. CI
 * cancels a run on main the moment a newer merge supersedes it, and the browser
 * goes down in the middle of its tests with no teardown at all: one account per
 * worker stays in the real project, with its files. By 29.10.2026 there were 23,
 * and every batch matched a cancelled run to the minute. Swept before each run,
 * the project ends up the same however the last one ended.
 *
 * Listed in full before anything is deleted, because deleting while paging
 * moves accounts from one page to the one already read.
 */
export async function sweepAbandonedAccounts(now = Date.now()): Promise<number> {
  const abandoned: string[] = [];

  for (let page = 1; ; page += 1) {
    const listed = await admin(`/auth/v1/admin/users?page=${page}&per_page=${PAGE}`);
    if (!listed.ok) throw new Error(`could not list accounts: ${listed.status}`);

    const { users = [] } = (await listed.json()) as {
      users?: { id: string; email?: string; created_at?: string }[];
    };
    for (const user of users) {
      const age = now - Date.parse(user.created_at ?? '');
      if (SUITE_ADDRESS.test(user.email ?? '') && age > ABANDONED_AFTER_MS) abandoned.push(user.id);
    }
    if (users.length < PAGE) break;
  }

  for (const id of abandoned) await deleteUser(id);
  return abandoned.length;
}

interface Fixtures {
  /** The throwaway account this test owns. Created before, removed after. */
  user: TestUser;
  /**
   * Hands back an account the test caused to be created somewhere else — the
   * demo endpoint mints its own, so no fixture can create it up front.
   *
   * Registering it here rather than deleting it in the test's own `finally` is
   * the whole point. When a test exceeds its timeout Playwright abandons the
   * body where it stands, so a `finally` never runs and the account survives;
   * fixture teardown is given its own time limit and runs anyway. That is exactly
   * how this suite leaked accounts into a real project roughly one run in
   * three, and the symptom was never a failing cleanup — it was a timeout that
   * looked like an unrelated flake.
   */
  disposeAccount: (userId: string) => void;
}

export const test = base.extend<Fixtures>({
  // The empty pattern is required, not sloppy: Playwright parses this argument
  // to work out which fixtures this one depends on, and rejects any parameter
  // that is not a destructuring pattern. This fixture depends on none.
  // eslint-disable-next-line no-empty-pattern
  disposeAccount: async ({}, use) => {
    const ids: string[] = [];
    await use((id) => ids.push(id));
    for (const id of ids) await deleteUser(id);
  },

  // auto, so a test written as ({ page }) is signed in too. Without it the
  // session would depend on whether the test happens to destructure `user`,
  // and a spec that forgot to would quietly run as an anonymous visitor and
  // assert against the login page instead of failing usefully.
  user: [
    async ({ page }, use) => {
      const { user, session } = await createUser();

      // Seeding localStorage before any navigation is what makes the app come up
      // already signed in; going through the login form instead would put the
      // auth UI in the path of every unrelated assertion.
      await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
        storageKey,
        JSON.stringify(session),
      ] as const);

      // Both errors are captured rather than thrown where they happen, and the
      // decision about which one to report is made afterwards.
      //
      // A failing test must not leave an account and its files behind, so the
      // deletion has to run either way. But deleteUser now throws rather than
      // failing quietly, and a throw that escapes a finally block replaces
      // whatever the test was actually failing on — the real assertion error
      // would be swapped for "could not delete <uuid>", making every cleanup
      // hiccup look like the bug. ESLint's no-unsafe-finally is about exactly
      // this, so the shape avoids finally altogether.
      let testError: unknown = null;
      try {
        await use(user);
      } catch (error) {
        testError = error;
      }

      let cleanupError: unknown = null;
      try {
        await deleteUser(user.id);
      } catch (error) {
        cleanupError = error;
      }

      if (testError) {
        if (cleanupError) {
          console.error('[fixtures] cleanup after a failing test also failed:', cleanupError);
        }
        throw testError;
      }
      if (cleanupError) throw cleanupError;
    },
    { auto: true },
  ],
});

/**
 * Fills the picker on the upload page and submits, without waiting for the
 * outcome — a rejected upload stays on the page, and that is a case worth
 * testing too.
 *
 * Through the real form rather than the API on purpose: it is the path a user
 * takes, and the one that routes the file through ProviderManager. A .txt is
 * not an image and R2 is unconfigured here, so it lands in Supabase Storage,
 * the one backend whose bucket policies this suite can observe.
 */
export async function submitUpload(page: Page, name: string, folderId?: string): Promise<void> {
  // handleUpload compares the account's usage against its limit before it does
  // anything, and treats either one being absent as "no reason to stop". Both
  // arrive over the network, so pressing the button first would upload files
  // that the quota should have refused — the waiters are registered before the
  // navigation because the responses can otherwise land first.
  //
  // Both now come from profiles: usage is profiles.bytes_used, a counter kept
  // by the trigger in migrations/007, rather than a walk over every row in
  // files. The two requests differ only by what they select.
  const profiles = (url: string) => url.includes('/rest/v1/profiles');
  const profileLoaded = page.waitForResponse(
    (r) => profiles(r.url()) && !r.url().includes('bytes_used')
  );
  const usageLoaded = page.waitForResponse(
    (r) => profiles(r.url()) && r.url().includes('bytes_used')
  );

  await page.goto(folderId ? `/upload/${folderId}` : '/upload');
  await Promise.all([profileLoaded, usageLoaded]);

  await page.setInputFiles('#file-input', {
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from('uploaded by the end-to-end suite'),
  });
  await page.locator('ion-button', { hasText: 'Upload' }).click();
}

/**
 * How long an upload is given to land, where an assertion waits for it.
 *
 * Five seconds, an assertion's default, was once not enough for 32 bytes: in
 * run 40820507674 the upload stood at 10% with no error when the wait ran out,
 * and on the retry the same request waited 1.9 s for its answer. The storage is
 * a live, shared service. What a test asks is that the file lands, not how fast
 * that service is that minute.
 */
export const UPLOAD_LANDS = { timeout: 20_000 };

/**
 * How long a page is given for its first answers from the database, where an
 * assertion waits on them.
 *
 * Five seconds was not always enough here either. Twice the page was drawn
 * and signed in, and its data still loading, when they ran out: /pricing
 * behind "Loading plans" in run 48013000623 (08.12.2026), a folder's page with
 * its path and files in run 49205025318 (14.12.2026). Both passed on the
 * retry. The database is the live project, reached from a hosted runner.
 */
export const FIRST_LOAD = { timeout: 15_000 };

/** Submits and waits for the file to land, returning the id the app gave it. */
export async function uploadFile(page: Page, name: string): Promise<string> {
  await submitUpload(page, name);
  await page.waitForURL(/\/dashboard$/);

  await page.locator('.file-list-item', { hasText: name }).click();
  await page.waitForURL(/\/file\/[0-9a-f-]+$/);

  const id = new URL(page.url()).pathname.split('/').pop();
  if (!id) throw new Error(`could not read the file id from ${page.url()}`);
  return id;
}

/**
 * Moves the account's quota. Lives here because it needs the service-role key:
 * profiles has no UPDATE policy at all, deliberately — every column on it is
 * billing state, and RLS cannot grant write access to some columns and not
 * others (see migrations/002).
 */
export async function setStorageLimit(userId: string, bytes: number): Promise<void> {
  const response = await admin(`/rest/v1/profiles?id=eq.${userId}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ storage_limit: bytes }),
  });
  if (!response.ok) {
    throw new Error(`could not set the storage limit: ${await response.text()}`);
  }
}

/**
 * Rows put straight into the database, bypassing the upload.
 *
 * For scenarios about the *listing* — search, filters, ordering — where going
 * through the upload page would spend ten seconds per file proving something
 * three other specs already prove. The rows are shaped exactly as
 * storage.service writes them, minus bytes in a bucket that nothing here
 * reads.
 */
export async function seedFolder(
  userId: string,
  name: string,
  parentId: string | null = null
): Promise<string> {
  const response = await admin('/rest/v1/folders', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ name, user_id: userId, parent_id: parentId }),
  });
  if (!response.ok) throw new Error(`could not seed a folder: ${await response.text()}`);
  const [folder] = (await response.json()) as { id: string }[];
  if (!folder) throw new Error('the folder was created but came back with no row');
  return folder.id;
}

/**
 * Writes a file row as a server function does, with the service role, and
 * returns it. For a stand-in for /api/r2/confirm or /api/cloudinary/confirm:
 * since migration 020 a browser may not insert a Cloudinary or R2 row.
 */
export async function recordFileAsServer(row: {
  name: string;
  size: number;
  type: string;
  download_url: string;
  storage_path: string;
  storage_type: 'r2' | 'cloudinary';
  folder_id: string | null;
  user_id: string;
}): Promise<Record<string, unknown>> {
  const response = await admin('/rest/v1/files', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(row),
  });
  if (!response.ok) throw new Error(`could not record a file: ${await response.text()}`);
  const [recorded] = (await response.json()) as Record<string, unknown>[];
  if (!recorded) throw new Error('the file was recorded but came back with no row');
  return recorded;
}

/**
 * Puts an object of exactly `size` bytes into the bucket, at `path`.
 *
 * A Storage row needs one behind it since migration 020: the database takes
 * the row's size from the object and refuses a row that has none. deleteUser
 * removes it with the rest of the owner's folder.
 */
export async function storeObject(path: string, size: number): Promise<void> {
  const response = await admin(`/storage/v1/object/files/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: new Uint8Array(size),
  });
  if (!response.ok) throw new Error(`could not store an object: ${await response.text()}`);
}

export async function seedFile(
  userId: string,
  file: { name: string; type?: string; size?: number; folderId?: string | null }
): Promise<void> {
  // Small on purpose: the trigger from migration 007 counts these against the
  // account's quota exactly as it counts a real upload.
  const size = file.size ?? 1024;
  const storagePath = `${userId}/seeded_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await storeObject(storagePath, size);

  const response = await admin('/rest/v1/files', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      name: file.name,
      size,
      type: file.type ?? 'application/pdf',
      download_url: 'https://example.test/seeded',
      storage_path: storagePath,
      storage_type: 'supabase_storage',
      folder_id: file.folderId ?? null,
      user_id: userId,
    }),
  });
  if (!response.ok) throw new Error(`could not seed a file: ${await response.text()}`);
}

/**
 * The fragment a password-reset mail's link would bring the app, without a
 * mail.
 *
 * The admin API makes the link and sends nothing, so the suite neither spends
 * the project's allowance of mail nor writes to example.com. Following the link
 * as a browser would is what turns it into a session. Only the fragment is
 * kept: the address in front of it is whichever one the auth server chose to
 * come back to, and where the link is opened is the test's to decide.
 */
export async function resetLinkFragment(email: string): Promise<string> {
  const generated = await admin('/auth/v1/admin/generate_link', {
    method: 'POST',
    body: JSON.stringify({ type: 'recovery', email }),
  });
  const body = (await generated.json()) as {
    action_link?: string;
    properties?: { action_link?: string };
    msg?: string;
  };
  const link = body.action_link ?? body.properties?.action_link;
  // Not the body itself: a successful one carries the link's one-time code.
  if (!generated.ok || !link) {
    throw new Error(`could not make a reset link: ${generated.status} ${body.msg ?? ''}`);
  }

  const followed = await fetch(link, { redirect: 'manual' });
  const location = followed.headers.get('location') ?? '';
  const fragment = location ? new URL(location).hash : '';
  if (!fragment.includes('type=recovery')) {
    throw new Error(`the reset link did not come back with a session: ${followed.status}`);
  }
  return fragment;
}

/** Whether an address and a password sign in, as the token endpoint answers. */
export async function signInStatus(email: string, password: string): Promise<number> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return response.status;
}

/**
 * A second browser context with no session at all — for testing what a
 * recipient sees. Cookies and localStorage are separate from `page`.
 */
export async function anonymousPage(
  browser: Browser,
  options: Parameters<Browser['newContext']>[0] = {}
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext(options);
  return { page: await context.newPage(), close: () => context.close() };
}

/**
 * A distinct client address for a test that touches a rate-limited route.
 *
 * Without one, every run of the suite and every request made by hand while
 * developing lands in the same bucket — the dev server holds the counter in
 * module scope and outlives them all. This suite locked itself out of
 * /api/demo/session that way, and the symptom was a 30-second timeout on a
 * login page, not a message about a limit.
 */
export function uniqueForwardedFor(): Record<string, string> {
  const octet = () => Math.floor(Math.random() * 254) + 1;
  return { 'x-forwarded-for': `198.51.100.${octet()}` };
}

export { expect };
