import { supabase } from './auth';
import { report } from './report';

/**
 * A signed upload is a claim until it is confirmed (migration 027, ADR 0021).
 *
 * Since 020 an upload to Cloudinary or R2 is counted by its row, which
 * `confirm` writes. One that is signed and never confirmed was counted by
 * nothing until the nightly reconciliation removed it a day later, and the
 * per-minute limits in front of the signature bound how fast, not how much.
 * So each signature is claimed in the database first, where every instance
 * sees the same number: an account holds a few open claims of a provider at
 * a time, and before it is signed another, what its stale claims left
 * behind is removed.
 */

export type ClaimedProvider = 'cloudinary' | 'r2';

/**
 * Uploads an account may have signed and not finished, per provider.
 *
 * The app uploads one file at a time and confirms each before it signs the
 * next, so an account that finishes its uploads holds one at most. The rest
 * is room for what does not finish: a tab closed halfway, an upload retried
 * after a dropped connection (each try is signed again).
 */
export const OPEN_UPLOADS = 5;

/** A demo account, which anyone can open without an address. */
export const DEMO_OPEN_UPLOADS = 2;

/**
 * How long a single upload's signature can still bring bytes, with room for
 * an upload that began late in it: Cloudinary takes a signature for an hour
 * after its timestamp, and a presigned PUT is signed for an hour.
 */
export const SIGNED_UPLOAD_LIFETIME_S = 2 * 60 * 60;

/**
 * A resumable upload's lifetime: its parts are signed for six hours and
 * signed again when it resumes, so its claim lasts the day the nightly
 * reconciliation waits before it removes anything.
 */
export const RESUMABLE_UPLOAD_LIFETIME_S = 24 * 60 * 60;

/** The account holds as many open claims as it may; `retryAfterSeconds` is
 *  when the first of them stops counting, unless an upload finishes sooner. */
export class TooManyOpenUploads extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super('Too many uploads were started and not finished. Let them finish, or try again later.');
  }
}

/** PostgREST's words for a function that is not there name neither it nor the
 *  migration: deploy order, as in ai-budget.ts. */
function setUpError(
  error: { code?: string; message: string },
  name: string,
  migration = '027_claim_uploads'
): Error {
  if (error.code === 'PGRST202' || error.message.includes(name)) {
    return new Error(
      `Uploads are not set up for claims — apply migrations/${migration}.sql (${name})`
    );
  }
  return new Error(`Could not ${name.replace(/_/g, ' ')}: ${error.message}`);
}

/**
 * Claims one signed upload, or throws TooManyOpenUploads.
 *
 * Refused, not waved through, when the claim cannot be made: this is what
 * bounds what an account can leave in a provider uncounted, and a check that
 * lets every signature past whenever it cannot count bounds nothing.
 */
export async function claimUpload(
  userId: string,
  provider: ClaimedProvider,
  path: string,
  { limit, lifetimeSeconds }: { limit: number; lifetimeSeconds: number }
): Promise<void> {
  const { data, error } = await supabase.rpc('claim_upload', {
    p_user: userId,
    p_provider: provider,
    p_path: path,
    p_open_limit: limit,
    p_lifetime: lifetimeSeconds,
  });
  if (error) throw setUpError(error, 'claim_upload');

  const answer = (Array.isArray(data) ? data[0] : data) as
    { outcome?: unknown; retry_after?: unknown } | null | undefined;
  if (answer?.outcome === 'ok') return;
  if (answer?.outcome === 'open') {
    const seconds = Number(answer.retry_after);
    throw new TooManyOpenUploads(Number.isFinite(seconds) && seconds > 0 ? seconds : 1);
  }
  throw new Error(`claim_upload answered ${JSON.stringify(data)}`);
}

/**
 * Whether the account signed this path and has not settled it (migration 034):
 * what a confirm asks before it asks the provider anything.
 */
export async function uploadIsClaimed(
  userId: string,
  provider: ClaimedProvider,
  path: string
): Promise<boolean> {
  const { data, error } = await supabase.rpc('upload_is_claimed', {
    p_user: userId,
    p_provider: provider,
    p_path: path,
  });
  if (error) throw setUpError(error, 'upload_is_claimed', '034_hold_account_rows');
  return data === true;
}

/**
 * The paths of the account's claims past their lifetime, which have no row:
 * what to remove before it is signed another upload. The claims of uploads
 * that were recorded are settled on the way, so a confirmed file is never
 * among them.
 */
export async function staleUploads(userId: string, provider: ClaimedProvider): Promise<string[]> {
  const { data, error } = await supabase.rpc('stale_upload_claims', {
    p_user: userId,
    p_provider: provider,
  });
  if (error) throw setUpError(error, 'stale_upload_claims');
  return ((data ?? []) as { claim_path: string }[]).map((row) => row.claim_path);
}

/**
 * Settles the account's claims of these paths: confirmed, refused, or cleaned
 * up. Never throws. A claim left open by a failure here stops counting at its
 * lifetime, and one whose upload was recorded is settled by the next
 * `staleUploads` rather than removed.
 */
export async function settleUploads(
  userId: string,
  provider: ClaimedProvider,
  paths: string[]
): Promise<void> {
  if (paths.length === 0) return;
  try {
    const { error } = await supabase.rpc('settle_uploads', {
      p_user: userId,
      p_provider: provider,
      p_paths: paths,
    });
    if (error) throw setUpError(error, 'settle_uploads');
  } catch (error) {
    await report(error, { route: `${provider}/claims`, userId, level: 'warning' });
  }
}

/**
 * Removes what the account's stale claims left behind and settles them, then
 * claims the next upload: what every signing action does before it signs.
 * `remove` is the provider's; a path it fails on is reported and left open,
 * to be tried again before the next signature.
 */
export async function claimAfterCleaning(
  userId: string,
  provider: ClaimedProvider,
  path: string,
  options: { limit: number; lifetimeSeconds: number },
  remove: (path: string) => Promise<void>
): Promise<void> {
  const stale = await staleUploads(userId, provider);
  const removed: string[] = [];
  for (const leftover of stale) {
    try {
      await remove(leftover);
      removed.push(leftover);
    } catch (error) {
      await report(error, { route: `${provider}/claims`, userId, level: 'warning' });
    }
  }
  await settleUploads(userId, provider, removed);
  await claimUpload(userId, provider, path, options);
}

/** How many open uploads an account may hold: fewer for a demo account. */
export function openUploadsFor(isDemo: boolean): number {
  return isDemo ? DEMO_OPEN_UPLOADS : OPEN_UPLOADS;
}
