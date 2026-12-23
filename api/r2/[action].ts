import type { VercelRequest, VercelResponse } from '../../libs/server/src/vercel';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { authenticateUser, AuthError } from '../../libs/server/src/auth';
import { getS3Client, getR2BucketName, isR2Configured } from '../../libs/server/src/r2';
import { sanitizeFileName } from '../../libs/server/src/filename';
import { readQuota, quotaRejection } from '../../libs/server/src/quota';
import { MAX_PARTS, MAX_PARTS_PER_BATCH } from '../../libs/core/src/multipart';
import {
  PRESIGN_IP_LIMIT,
  PRESIGN_LIMIT,
  R2_PART_SIGN_LIMIT,
  RateLimiter,
  clientIp,
  tooManyRequests,
} from '../../libs/server/src/rate-limit';
import { applyCors } from '../../libs/server/src/cors';
import { actionOf, bodyOf, pickAction } from '../../libs/server/src/route';
import { ownerPrefix, ownsStoredPath } from '../../libs/core/src/stored-path';
import { report } from '../../libs/server/src/report';
import {
  QuotaExceeded,
  UnknownFolder,
  findRecordedUpload,
  readUploadDescription,
  recordUpload,
} from '../../libs/server/src/record-upload';
import {
  RESUMABLE_UPLOAD_LIFETIME_S,
  SIGNED_UPLOAD_LIFETIME_S,
  TooManyOpenUploads,
  claimAfterCleaning,
  openUploadsFor,
  settleUploads,
} from '../../libs/server/src/upload-claims';

/**
 * Everything R2, behind one serverless function.
 *
 *   POST /api/r2/presign-upload       one PUT for a small file
 *   POST /api/r2/presign-download     a short-lived GET
 *   POST /api/r2/delete               remove an object
 *   POST /api/r2/multipart-create     begin a resumable upload
 *   POST /api/r2/multipart-sign       URLs for a batch of parts
 *   POST /api/r2/multipart-complete   assemble the parts into the object
 *   POST /api/r2/multipart-abort      give up and release what was stored
 *   POST /api/r2/confirm              weigh what arrived and record the file
 *
 * These were three files until multipart needed four more routes and the Hobby
 * plan's twelve functions were already spoken for. The paths are unchanged:
 * /api/r2/delete resolves to this file through the dynamic segment exactly as
 * it used to resolve to delete.ts, so nothing on the client moved.
 * See docs/decisions/0008-two-actions-one-function.md for the same trade in the
 * Cloudinary route.
 */

const DEFAULT_DOWNLOAD_TTL = 3600;

/** Part URLs outlive a slow connection but not a stolen laptop. Six hours is
 *  long enough that a resumed upload rarely has to re-sign what it already
 *  holds, and short enough to be worthless later. */
const PART_URL_TTL = 6 * 3600;

const byAddress = new RateLimiter(PRESIGN_IP_LIMIT);
const byUploadingUser = new RateLimiter(PRESIGN_LIMIT);
/* Every upload is presigned once and confirmed once: a counter of its own,
   or the two would share, and halve, what an account may upload a minute. */
const byConfirmingUser = new RateLimiter(PRESIGN_LIMIT);
const byPartSigningUser = new RateLimiter(R2_PART_SIGN_LIMIT);

/**
 * Every object this app writes lives under the uploader's own prefix, and this
 * is the only thing standing between a caller and someone else's file. The
 * prefix, and why its trailing slash matters, is `libs/core/src/stored-path.ts`.
 */
function ownsKey(userId: string, key: string): boolean {
  return ownsStoredPath({ storage_type: 'r2', storage_path: key }, userId);
}

/** A new object's key: the uploader's own prefix, then a timestamp and a name
 *  that cannot step outside it. */
function newKey(userId: string, fileName: string): string {
  return `${ownerPrefix('r2', userId)}${Date.now()}_${sanitizeFileName(fileName)}`;
}

function bad(res: VercelResponse, message: string) {
  return res.status(400).json({ message });
}

/**
 * Claims the upload about to be signed (ADR 0021), after removing what the
 * account's stale claims left in the bucket. Answers 429 and returns false
 * while the account holds as many open uploads as it may.
 */
async function claimed(
  res: VercelResponse,
  userId: string,
  key: string,
  options: { limit: number; lifetimeSeconds: number }
): Promise<boolean> {
  try {
    await claimAfterCleaning(userId, 'r2', key, options, async (leftover) => {
      await getS3Client().send(
        new DeleteObjectCommand({ Bucket: getR2BucketName(), Key: leftover })
      );
    });
    return true;
  } catch (error) {
    if (error instanceof TooManyOpenUploads) {
      tooManyRequests(res, error.retryAfterSeconds, error.message);
      return false;
    }
    throw error;
  }
}

async function presignUpload(req: VercelRequest, res: VercelResponse, userId: string) {
  const { fileName, contentType, size } = bodyOf(req) as {
    fileName?: unknown;
    contentType?: unknown;
    size?: unknown;
  };

  if (typeof fileName !== 'string' || !fileName) return bad(res, 'fileName is required');
  if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) {
    return bad(res, 'size (in bytes) is required');
  }

  if (!byUploadingUser.allow(userId)) {
    return tooManyRequests(
      res,
      byUploadingUser.retryAfterSeconds(userId),
      'Too many upload requests. Try again in a minute.'
    );
  }

  // Refuse before the bytes travel. This is not the last line of defence —
  // that is the trigger on public.files, which also covers the providers
  // that upload straight from the browser and never reach this handler.
  const quota = await readQuota(userId);
  const rejection = quotaRejection(quota, size);
  if (rejection) return res.status(413).json({ message: rejection });

  const key = newKey(userId, fileName);

  /* The PUT binds its size, but an upload that never asks `confirm` is still
     counted by nothing: claimed first, as every signature is. */
  const limit = openUploadsFor(quota.demo);
  if (!(await claimed(res, userId, key, { limit, lifetimeSeconds: SIGNED_UPLOAD_LIFETIME_S }))) {
    return;
  }

  const command = new PutObjectCommand({
    Bucket: getR2BucketName(),
    Key: key,
    ContentType: (typeof contentType === 'string' && contentType) || 'application/octet-stream',
    // Lands in X-Amz-SignedHeaders, so the approved size cannot be exceeded
    // after the URL has been handed out.
    ContentLength: size,
  });

  const uploadUrl = await getSignedUrl(getS3Client(), command, { expiresIn: DEFAULT_DOWNLOAD_TTL });
  return res.status(200).json({ uploadUrl, key });
}

async function presignDownload(req: VercelRequest, res: VercelResponse, userId: string) {
  const { key } = bodyOf(req);

  if (typeof key !== 'string' || !key) return bad(res, 'key is required');
  if (!ownsKey(userId, key)) return res.status(403).json({ message: 'Access denied' });

  /* An hour, and not the caller's to choose. Nothing in the app asks for
     another lifetime, and taking one from the request let a caller ask for the
     longest SigV4 allows, a week, for an address nothing can take back. */
  const command = new GetObjectCommand({ Bucket: getR2BucketName(), Key: key });
  const url = await getSignedUrl(getS3Client(), command, { expiresIn: DEFAULT_DOWNLOAD_TTL });

  return res.status(200).json({ url });
}

async function deleteObject(req: VercelRequest, res: VercelResponse, userId: string) {
  const { key } = bodyOf(req);

  if (typeof key !== 'string' || !key) return bad(res, 'key is required');
  if (!ownsKey(userId, key)) return res.status(403).json({ message: 'Access denied' });

  await getS3Client().send(new DeleteObjectCommand({ Bucket: getR2BucketName(), Key: key }));
  return res.status(200).json({ success: true });
}

/**
 * Opens a multipart upload and hands back the id the parts will be attached to.
 *
 * The quota is checked here and nowhere else in the lifecycle: this is the
 * moment the size is known and nothing has been stored yet. Parts uploaded
 * afterwards are not weighed — the handler never sees them — which is the same
 * boundary the single-PUT path has, and the reason the trigger on public.files
 * exists (docs/decisions/0004-quota-lives-in-the-database.md).
 */
async function multipartCreate(req: VercelRequest, res: VercelResponse, userId: string) {
  const { fileName, contentType, size } = bodyOf(req) as {
    fileName?: unknown;
    contentType?: unknown;
    size?: unknown;
  };

  if (typeof fileName !== 'string' || !fileName) return bad(res, 'fileName is required');
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
    return bad(res, 'size (in bytes) is required');
  }

  if (!byUploadingUser.allow(userId)) {
    return tooManyRequests(
      res,
      byUploadingUser.retryAfterSeconds(userId),
      'Too many upload requests. Try again in a minute.'
    );
  }

  const quota = await readQuota(userId);
  const rejection = quotaRejection(quota, size);
  if (rejection) return res.status(413).json({ message: rejection });

  const key = newKey(userId, fileName);

  /* Claimed for a day: its parts are signed again whenever it resumes. */
  const limit = openUploadsFor(quota.demo);
  if (!(await claimed(res, userId, key, { limit, lifetimeSeconds: RESUMABLE_UPLOAD_LIFETIME_S }))) {
    return;
  }

  const created = await getS3Client().send(
    new CreateMultipartUploadCommand({
      Bucket: getR2BucketName(),
      Key: key,
      ContentType: (typeof contentType === 'string' && contentType) || 'application/octet-stream',
    })
  );

  if (!created.UploadId) {
    throw new Error('R2 did not return an upload id');
  }

  return res.status(201).json({ key, uploadId: created.UploadId });
}

/**
 * Signs a batch of part URLs.
 *
 * A batch rather than one part per request, because a resumed upload needs URLs
 * for everything it has not finished yet and a request per part would spend the
 * rate limit on bookkeeping. A batch rather than all of them at creation,
 * because an upload paused overnight comes back to URLs that have expired —
 * asking again is one round trip, and re-signing is free.
 */
async function multipartSign(req: VercelRequest, res: VercelResponse, userId: string) {
  const { key, uploadId, partNumbers } = bodyOf(req);

  if (typeof key !== 'string' || !key || typeof uploadId !== 'string' || !uploadId) {
    return bad(res, 'key and uploadId are required');
  }
  if (!ownsKey(userId, key)) return res.status(403).json({ message: 'Access denied' });

  if (!Array.isArray(partNumbers) || partNumbers.length === 0) {
    return bad(res, 'partNumbers must be a non-empty array');
  }
  if (partNumbers.length > MAX_PARTS_PER_BATCH) {
    return bad(res, `partNumbers must hold at most ${MAX_PARTS_PER_BATCH} entries`);
  }
  if (
    !partNumbers.every(
      (n) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_PARTS
    )
  ) {
    return bad(res, `every part number must be an integer between 1 and ${MAX_PARTS}`);
  }

  if (!byPartSigningUser.allow(userId)) {
    return tooManyRequests(
      res,
      byPartSigningUser.retryAfterSeconds(userId),
      'Too many upload requests. Try again in a minute.'
    );
  }

  const client = getS3Client();
  const bucket = getR2BucketName();

  const urls = await Promise.all(
    (partNumbers as number[]).map(async (partNumber) => ({
      partNumber,
      url: await getSignedUrl(
        client,
        new UploadPartCommand({
          Bucket: bucket,
          Key: key,
          UploadId: uploadId,
          PartNumber: partNumber,
        }),
        { expiresIn: PART_URL_TTL }
      ),
    }))
  );

  return res.status(200).json({ urls });
}

/**
 * Assembles the parts.
 *
 * The ETags come from the browser, which read them off each part's response.
 * R2 verifies them: a wrong or missing tag fails the completion rather than
 * producing a half-assembled object.
 */
async function multipartComplete(req: VercelRequest, res: VercelResponse, userId: string) {
  const { key, uploadId, parts } = bodyOf(req) as {
    key?: unknown;
    uploadId?: unknown;
    parts?: unknown;
  };

  if (typeof key !== 'string' || !key || typeof uploadId !== 'string' || !uploadId) {
    return bad(res, 'key and uploadId are required');
  }
  if (!ownsKey(userId, key)) return res.status(403).json({ message: 'Access denied' });
  if (!Array.isArray(parts) || parts.length === 0) {
    return bad(res, 'parts must be a non-empty array');
  }

  /* Checked before sorting, which reads every part: a null among them was a
     TypeError there. */
  const valid = (p: unknown): p is { partNumber: number; etag: string } =>
    p !== null &&
    typeof p === 'object' &&
    typeof (p as { partNumber?: unknown }).partNumber === 'number' &&
    typeof (p as { etag?: unknown }).etag === 'string';
  if (!parts.every(valid)) {
    return bad(res, 'every part needs a partNumber and an etag');
  }

  const ordered = [...parts].sort((a, b) => a.partNumber - b.partNumber);

  const client = getS3Client();
  const Bucket = getR2BucketName();

  await client.send(
    new CompleteMultipartUploadCommand({
      Bucket,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: ordered.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
      },
    })
  );

  /**
   * Weigh what actually arrived.
   *
   * Everything up to here trusted a number from the browser. `multipart-create`
   * checks the quota against the `size` in its body, and nothing binds the
   * upload to it: parts are signed without a `ContentLength`, so a create that
   * declares one byte can be followed by a thousand parts of any size. The
   * single-PUT path does not have this hole — `presign-upload` puts
   * `ContentLength` into the signed headers, and R2 refuses a body that does not
   * match — and the comment there says so. This path was added later and did not
   * inherit it.
   *
   * What this closes is the part that costs money: bytes that are actually in
   * the bucket, past a limit, with nothing to notice them. The row that
   * records the file is written by `confirm`, which weighs the object again:
   * this check comes first only so that an upload over the limit is refused
   * before its parts are left to anyone.
   */
  const stored = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
  const size = stored.ContentLength ?? 0;

  const rejection = quotaRejection(await readQuota(userId), size);
  if (rejection) {
    /* Delete rather than leave it: an object over the limit is billable and
       nothing else will come back for it — the browser is about to be told the
       upload failed. */
    await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    await settleUploads(userId, 'r2', [key]);
    return res.status(413).json({ message: rejection });
  }

  /* Returned so the row records what was stored rather than what was promised. */
  return res.status(200).json({ key, size });
}

/**
 * Gives up on an upload and releases the parts already stored.
 *
 * Deliberately outside the per-account rate limit, for the reason revoking a
 * share link is: refusing this protects nothing and leaves the parts sitting in
 * the bucket, billable, until the lifecycle rule sweeps them.
 */
async function multipartAbort(req: VercelRequest, res: VercelResponse, userId: string) {
  const { key, uploadId } = bodyOf(req);

  if (typeof key !== 'string' || !key || typeof uploadId !== 'string' || !uploadId) {
    return bad(res, 'key and uploadId are required');
  }
  if (!ownsKey(userId, key)) return res.status(403).json({ message: 'Access denied' });

  await getS3Client().send(
    new AbortMultipartUploadCommand({
      Bucket: getR2BucketName(),
      Key: key,
      UploadId: uploadId,
    })
  );

  await settleUploads(userId, 'r2', [key]);
  return res.status(200).json({ aborted: true });
}

/**
 * Records an object R2 holds, with the size R2 reports.
 *
 * The row used to be written by the browser, with a size it named. The single
 * PUT binds its `ContentLength` and `multipart-complete` weighs what arrived,
 * but neither wrote the row, so the quota trigger still counted the browser's
 * number. Since migration 020 the browser may not insert an R2 row; this asks
 * R2 for the object and writes it with the service role, for a single PUT and
 * a multipart upload alike. See docs/decisions/0017-the-server-weighs-an-upload.md.
 *
 * An object that is not recorded is deleted: over the quota, or filed into a
 * folder that is not there, it would otherwise stay in the bucket, billable.
 */
async function confirmUpload(req: VercelRequest, res: VercelResponse, userId: string) {
  const { key } = bodyOf(req);

  if (typeof key !== 'string' || !key) return bad(res, 'key is required');
  const read = readUploadDescription(req.body);
  if ('problem' in read) return bad(res, read.problem);
  if (!ownsKey(userId, key)) return res.status(403).json({ message: 'Access denied' });

  if (!byConfirmingUser.allow(userId)) {
    return tooManyRequests(
      res,
      byConfirmingUser.retryAfterSeconds(userId),
      'Too many upload requests. Try again in a minute.'
    );
  }

  /* Confirmed before: the row is the answer, and the object stays. */
  const recorded = await findRecordedUpload({ userId, storagePath: key, storageType: 'r2' });
  if (recorded) return res.status(200).json(recorded);

  const client = getS3Client();
  const Bucket = getR2BucketName();

  let size: number;
  try {
    const stored = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
    size = stored.ContentLength ?? 0;
  } catch (error) {
    if ((error as { name?: string })?.name === 'NotFound') {
      return res.status(404).json({ message: 'R2 holds no such upload' });
    }
    throw error;
  }

  /* The address the row keeps is signed, as presign-download signs one; the
     app signs a fresh one from the key whenever it opens the file. */
  const downloadUrl = await getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key }), {
    expiresIn: DEFAULT_DOWNLOAD_TTL,
  });

  try {
    const row = await recordUpload({
      userId,
      description: read.description,
      size,
      downloadUrl,
      storagePath: key,
      storageType: 'r2',
    });
    await settleUploads(userId, 'r2', [key]);
    return res.status(201).json(row);
  } catch (error) {
    /* Not kept, so not left in the bucket. A failed delete is reported and
       does not replace the answer the browser needs to hear. */
    await client
      .send(new DeleteObjectCommand({ Bucket, Key: key }))
      .then(() => settleUploads(userId, 'r2', [key]))
      .catch((deleteError) => report(deleteError, { route: 'r2/confirm', userId }));
    if (error instanceof QuotaExceeded) {
      return res.status(413).json({
        message: quotaRejection(await readQuota(userId), size) ?? error.message,
      });
    }
    if (error instanceof UnknownFolder) return bad(res, error.message);
    throw error;
  }
}

const ACTIONS: Record<
  string,
  (req: VercelRequest, res: VercelResponse, userId: string) => Promise<unknown>
> = {
  'presign-upload': presignUpload,
  'presign-download': presignDownload,
  delete: deleteObject,
  'multipart-create': multipartCreate,
  'multipart-sign': multipartSign,
  'multipart-complete': multipartComplete,
  'multipart-abort': multipartAbort,
  confirm: confirmUpload,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  /* Before anything else: a preflight from the native shell carries no
     Authorization header, and everything below expects one. */
  if (applyCors(req, res)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  const ip = clientIp(req.headers, req.socket?.remoteAddress);
  if (!byAddress.allow(ip)) {
    return tooManyRequests(
      res,
      byAddress.retryAfterSeconds(ip),
      'Too many requests. Try again in a minute.'
    );
  }

  const name = actionOf(req);
  /* Own keys only (route.ts): `constructor` is on every object, and was
     called as an action that never answered. */
  const action = pickAction(ACTIONS, name);

  if (!action) {
    return res.status(404).json({ message: `Unknown action "${name ?? ''}"` });
  }

  /* Before the token and before a claim is made: a deployment without R2
     has nothing to sign or delete, and saying so is not a failure to report.
     The app's own `isConfigured()` keeps it from asking; this is the answer
     for whoever asks anyway. */
  if (!isR2Configured()) {
    return res.status(501).json({ message: 'R2 is not configured on the server' });
  }

  try {
    const userId = await authenticateUser(req);
    return await action(req, res, userId);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error(`R2 ${name} error:`, error);
    if (!(error instanceof AuthError)) await report(error, { route: `r2/${name}` });
    return res.status(error instanceof AuthError ? 401 : 500).json({ message });
  }
}
