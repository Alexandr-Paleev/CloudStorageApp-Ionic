import type { VercelRequest, VercelResponse } from '../libs/server/src/vercel';
import { authenticate, authenticateUser, AuthError, supabase } from '../libs/server/src/auth';
import { isDemoEmail } from '../libs/server/src/demo';
import {
  generateShareToken,
  hashShareToken,
  resolveExpiry,
  shareUnusableReason,
} from '../libs/server/src/share';
import {
  RateLimiter,
  SHARE_CREATE_LIMIT,
  SHARE_IP_LIMIT,
  clientIp,
  tooManyRequests,
} from '../libs/server/src/rate-limit';
import { applyCors } from '../libs/server/src/cors';
import { bodyOf, isMalformedValue } from '../libs/server/src/route';
import { SITE_ORIGIN } from '../libs/core/src/origins';
import { shareLinkUrl } from '../libs/core/src/share-link';
import { signOwnedPath } from '../libs/server/src/sign-owned-path';
import { storedUrlIsOnItsProvider } from '../libs/server/src/stored-url';
import { isDropboxConfigured } from '../libs/server/src/dropbox';
import { report } from '../libs/server/src/report';

/**
 * Public share links.
 *
 * One file rather than three: Vercel turns every module under api/ into its own
 * serverless function and the Hobby plan allows twelve.
 *
 *   POST   /api/share                     create a link for a file the caller owns
 *   GET    /api/share?token=...           open a link — no authentication, by design
 *   GET    /api/share?token=...&describe  say what a link holds, and sign nothing
 *   DELETE /api/share?id=...              revoke one of the caller's links
 *
 * The token is never stored, only its SHA-256. Lookup therefore happens here,
 * with the service-role key: shared_links has no policy the client could use.
 *
 * A link is opened on the public site, and its address is on the site: see
 * `libs/core/src/share-link.ts`, and decision 0014. Nothing here opens one in
 * a page of its own any more.
 *
 * Describing is for that page, which is rendered on a server. A page like
 * that is rendered for whoever asks, a messenger unfurling the link
 * included. A signed address written into it would be minted for every one
 * of them. So the page is made from the file's name, size and type, and the
 * address is signed when a person asks for it, from their own browser, by
 * opening the link.
 */

const SIGNED_URL_TTL = 3600;

/**
 * Two limits, because the route has two kinds of caller.
 *
 * `byAddress` covers every method and runs before anything else, including the
 * token check, so an anonymous caller cannot make this route do work — a hash,
 * a lookup, a signature — by asking repeatedly. `byUser` covers creation only,
 * and is keyed on the account rather than the address: a share link is minted
 * by a person who is signed in, and counting those against an address would
 * charge one office visitor for what their colleagues did.
 *
 * Revocation is deliberately outside `byUser`. It is the owner's emergency
 * brake for a link that got out, and refusing it protects nothing — the link
 * stays live for exactly as long as the refusal lasts. It still counts against
 * the address, which is what bounds the cost of a loop.
 */
const byAddress = new RateLimiter(SHARE_IP_LIMIT);
const byUser = new RateLimiter(SHARE_CREATE_LIMIT);

interface FileRow {
  id: string;
  name: string;
  size: number;
  type: string;
  storage_path: string;
  storage_type: string;
  download_url: string;
  user_id: string;
}

/**
 * A Dropbox row on a deployment with no Dropbox app, which production is.
 * Nothing uploaded it: a browser may insert such a row itself (020's policy
 * lets it), with any name and size and any address on www.dropbox.com, and a
 * link to it put someone else's file under "Shared with you" on the site's
 * domain. No link is made to one, and one made before this is not opened.
 */
function isPhantomDropboxRow(file: { storage_type: string }): boolean {
  return file.storage_type === 'dropbox' && !isDropboxConfigured();
}

/**
 * A URL the recipient's browser can fetch.
 *
 * R2 and Supabase Storage keep private objects and need a signature; the other
 * providers already store a delivery URL that works on its own.
 */
async function downloadUrlFor(file: FileRow): Promise<string> {
  /* Signed only if the path is the owner's — the row's user_id, since RLS will
     not let an account write a row under anyone else's. Every recipient has read
     the path in the signed URL they were handed, so without that check a revoked
     or expired link could be replaced by a fresh one on a row of their own. */
  const signed = await signOwnedPath(file, file.user_id, SIGNED_URL_TTL);
  if (signed) return signed;

  /* The one value on this path that the owner writes and this route hands
     on. RLS lets an account put anything into a row of its own, and the
     constraint on the column asks only that it be http(s).

     That was what this asked too. It stopped a `javascript:` address, which
     the page a link opens would have run as script, and it let every https
     address through: a row could name a page anywhere, and the site's own
     Download button, under a file's name and size, sent the recipient there.

     So the address has to be on the provider the row names, as the row
     stands now: an owner can rewrite it after the link is made. Refused
     rather than repaired. An upload stores what its provider's API returned,
     and that is on the provider. */
  if (!storedUrlIsOnItsProvider(file, file.user_id)) {
    throw new Error('The stored location for this file is not an address of its storage provider');
  }

  return file.download_url;
}

async function createLink(req: VercelRequest, res: VercelResponse) {
  const user = await authenticate(req);
  const userId = user.id;

  /* A link opens a file for anyone, on this project's own domain, under the
     words "Shared with you". A demo account is made for whoever asks, with
     no address behind it, which made it the place to host a page that asks
     for a password. A storage provider that finds one can suspend the whole
     account it is on, and every user's files with it. */
  if (isDemoEmail(user.email)) {
    return res.status(403).json({
      message: 'A demo account cannot create share links. Create an account to share files.',
    });
  }

  // After authentication, so the limit belongs to the account rather than to
  // whoever shares its address.
  if (!byUser.allow(userId)) {
    return tooManyRequests(
      res,
      byUser.retryAfterSeconds(userId),
      'Too many share links created. Try again in a minute.'
    );
  }

  const { fileId, expiresInDays } = bodyOf(req);

  if (typeof fileId !== 'string' || !fileId) {
    return res.status(400).json({ message: 'fileId is required' });
  }

  // Ownership is checked here rather than trusted from the client: this route
  // mints a credential that bypasses authentication entirely.
  const { data: files, error: fileError } = await supabase
    .from('files')
    .select('id, storage_type')
    .eq('id', fileId)
    .eq('user_id', userId)
    .limit(1);

  if (fileError && !isMalformedValue(fileError)) {
    throw new Error(`Failed to read file: ${fileError.message}`);
  }
  // An id that is not a uuid names no file (22P02), and is answered as one that names nobody's.
  if (fileError || !files || files.length === 0) {
    return res.status(404).json({ message: 'File not found' });
  }

  /* What a Drive file stores is Drive's own viewer, reached with the owner's
     grant. Anyone else who opens it is asked to request access, so a link
     minted here would look like a share and open nothing. The file page does
     not offer one, and this route does not make one for a caller who asks
     anyway. 422: the request is well-formed, and this file cannot be shared
     this way. */
  const row = files[0] as { storage_type: string };
  if (row.storage_type === 'googledrive') {
    return res
      .status(422)
      .json({ message: 'A file in Google Drive is shared from Google Drive itself' });
  }
  if (isPhantomDropboxRow(row)) {
    return res.status(422).json({ message: 'This file cannot be shared by link here' });
  }

  const token = generateShareToken();
  const expiresAt = resolveExpiry(expiresInDays);

  const { error } = await supabase.from('shared_links').insert({
    file_id: fileId,
    created_by: userId,
    token_hash: hashShareToken(token),
    expires_at: expiresAt.toISOString(),
  });

  if (error) throw new Error(`Failed to create share link: ${error.message}`);

  /* The only time the plaintext token exists outside the recipient's URL.

     The address is the site's, whoever asked and from where. It used to be
     built on the request's own origin, which a preview, a dev server and a
     native shell each answered differently. */
  return res.status(201).json({
    url: shareLinkUrl(token),
    expiresAt: expiresAt.toISOString(),
  });
}

async function openLink(req: VercelRequest, res: VercelResponse) {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  if (!token) {
    return res.status(400).json({ message: 'token is required' });
  }

  /* Present is enough: `&describe`, `&describe=1`. The link is found and
     refused exactly as it is for opening, so a link that would not open is
     not described either. One exception: a link to a phantom Dropbox row
     (`isPhantomDropboxRow`) is described and then not opened, since a
     description reads no provider. None can be made since that check, and
     production had no Dropbox row when it came (23.12.2026). */
  const describeOnly = req.query.describe !== undefined;

  const { data: links, error } = await supabase
    .from('shared_links')
    .select('file_id, expires_at, revoked_at')
    .eq('token_hash', hashShareToken(token))
    .limit(1);

  if (error) throw new Error(`Failed to read share link: ${error.message}`);

  const link = (links || [])[0] as
    { file_id: string; expires_at: string | null; revoked_at: string | null } | undefined;

  // One answer for "no such link", "revoked" and "expired" would be friendlier
  // to guessers; one answer for all three is friendlier to the owner. The token
  // is unguessable, so say which it is.
  if (!link) return res.status(404).json({ message: 'This link does not exist' });

  const unusable = shareUnusableReason(link);
  if (unusable === 'revoked') {
    return res.status(410).json({ message: 'This link has been revoked' });
  }
  if (unusable === 'expired') {
    return res.status(410).json({ message: 'This link has expired' });
  }

  /* A description is made from three columns, and asks the database for no
     others. Where the file is kept and whose it is are not read here at all,
     so no later edit of the answer below can hand them out.

     Two literal selects rather than one select of either string: postgrest-js
     types the rows by parsing the column list, and a string that may be one
     of two lists parses as neither. The rows came out as a ParserError, which
     noUncheckedIndexedAccess hid from CI and Vercel's builder reported on
     every deployment (see `npm run typecheck:vercel`). */
  const files = supabase.from('files');
  const { data: rows, error: fileError } = describeOnly
    ? await files.select('id, name, size, type').eq('id', link.file_id).limit(1)
    : await files
        .select('id, name, size, type, storage_path, storage_type, download_url, user_id')
        .eq('id', link.file_id)
        .limit(1);

  if (fileError) throw new Error(`Failed to read file: ${fileError.message}`);

  const file = (rows || [])[0] as FileRow | undefined;
  if (!file) return res.status(404).json({ message: 'The shared file no longer exists' });

  if (describeOnly) {
    return res.status(200).json({ name: file.name, size: file.size, type: file.type });
  }

  /* Not a failure to report: anyone holding the link could repeat it. */
  if (isPhantomDropboxRow(file)) {
    return res.status(404).json({ message: 'The shared file no longer exists' });
  }

  // Deliberately narrow: the recipient gets the file, not the owner's identity
  // or anything else stored alongside it.
  return res.status(200).json({
    name: file.name,
    size: file.size,
    type: file.type,
    downloadUrl: await downloadUrlFor(file),
  });
}

async function revokeLink(req: VercelRequest, res: VercelResponse) {
  const userId = await authenticateUser(req);
  const id = typeof req.query.id === 'string' ? req.query.id : '';

  if (!id) {
    return res.status(400).json({ message: 'id is required' });
  }

  // Revoked rather than deleted: the row is the evidence that a link existed.
  const { data, error } = await supabase
    .from('shared_links')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('created_by', userId)
    .select('id');

  if (error && !isMalformedValue(error)) {
    throw new Error(`Failed to revoke share link: ${error.message}`);
  }
  if (error || !data || data.length === 0) {
    return res.status(404).json({ message: 'Share link not found' });
  }

  return res.status(200).json({ revoked: true });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  /* Before anything else: a preflight from the native shell carries no
     Authorization header, and everything below expects one.

     The public site may read this route and no other: its share page asks
     for the file from the visitor's browser. Reading is all it is given, so
     a page on that origin cannot make a link or revoke one. */
  if (applyCors(req, res, { readers: [SITE_ORIGIN] })) return;

  const ip = clientIp(req.headers, req.socket?.remoteAddress);
  if (!byAddress.allow(ip)) {
    return tooManyRequests(
      res,
      byAddress.retryAfterSeconds(ip),
      'Too many requests. Try again in a minute.'
    );
  }

  try {
    switch (req.method) {
      case 'POST':
        return await createLink(req, res);
      case 'GET':
        return await openLink(req, res);
      case 'DELETE':
        return await revokeLink(req, res);
      default:
        return res.status(405).json({ message: 'Method not allowed' });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Share error:', error);
    if (!(error instanceof AuthError)) await report(error, { route: 'share' });
    /* Opening a link is anyone's, and what the database said is in the report,
       not for whoever holds the link. The owner, making or revoking one, is
       told what failed. */
    const told =
      req.method === 'GET' ? 'The link could not be opened. Try again in a moment.' : message;
    return res.status(error instanceof AuthError ? 401 : 500).json({ message: told });
  }
}
