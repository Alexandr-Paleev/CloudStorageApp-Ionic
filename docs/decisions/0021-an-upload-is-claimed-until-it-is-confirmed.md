# 0021 — An upload is claimed until it is confirmed

Accepted · unreleased ·
[`migrations/027`](../../migrations/027_claim_uploads.sql),
[`libs/server/src/upload-claims.ts`](../../libs/server/src/upload-claims.ts),
[`libs/server/src/reconcile.ts`](../../libs/server/src/reconcile.ts),
[`api/cloudinary/[action].ts`](../../api/cloudinary/[action].ts),
[`api/r2/[action].ts`](../../api/r2/[action].ts)

## Context

[0017](0017-the-server-weighs-an-upload.md) made the quota count bytes that
exist: the row of a Cloudinary or R2 upload is written by `confirm`, with the
size the provider reports. It named what it left, bytes with no row, and left
them to the signing limits and to the nightly reconciliation
([0018](0018-a-nightly-reconciliation.md)). Neither bounds how much:

- **The limits say how fast, not how much.** Sixty signatures a minute per
  account, in each instance's memory ([0007](0007-rate-limits-are-per-instance.md)),
  all day. `sign` checks the quota against the size the browser names.
- **One Cloudinary signature takes three files.** "`file`, `cloud_name`,
  `resource_type`, and `api_key` are never part of the string to sign"
  (Cloudinary's authentication signatures page): the namespace is the address
  the browser posts to. With `overwrite` off a signature makes one asset per
  namespace, an image, a raw file and a video under one public_id, and a video
  may be far larger than an image.
- **The reconciliation removes a thousand objects a night**, after a day.
- **And it held the whole provider on a sign any account could make.** It
  removed nothing on a night that found an object with no row and a row with no
  object: what paths read in another shape look like. Any account makes the
  second of its own files: an upload confirmed, then its asset deleted through
  `/api/cloudinary/delete`, which checks the folder and destroys. From the next
  night, nothing in Cloudinary was removed, the account's own leftovers
  included. So does a deletion whose row could not be removed after its asset
  was.

The demo hands an account to anyone who opens the site, so "any account" is
anyone.

## Decision

**A signature is a claim in the database, and an account holds a few open
claims at a time.**

- **`claim_upload` (027) before every signature.** `sign`, `presign-upload`
  and `multipart-create` claim the path they are about to sign. An account
  holds five claims of a provider that can still bring bytes, two for a demo
  account, and is refused the sixth with 429 and `Retry-After`. A claim can
  bring bytes for two hours (a signature's hour, and an upload that began late
  in it), a resumable upload's for a day. Counted in the database, under a
  lock per account, where every instance sees the same number, as the AI
  budget is ([017](../../migrations/017_bound_ai_spend.sql)).
- **What stale claims left is removed before the next signature.** A claim past
  its lifetime can bring no more bytes; what it brought and never confirmed is
  destroyed then, in all three Cloudinary namespaces or by its R2 key, rather
  than a day later. A claim whose path has a row is settled and never removed,
  whatever became of its `confirm`.
- **A claim settles with its upload.** `confirm` settles it; a refused upload
  settles once it is destroyed; `multipart-abort` settles it. A confirmed
  Cloudinary public_id is destroyed in the two namespaces it was not confirmed
  in, where only a second upload with its signature could have put anything.
- **The reconciliation's hold asks how many accounts look misread.** A misread
  is everyone's: rows read with a key that sees none, or paths in another
  shape, leave every account's objects without rows. It holds when the rows
  that miss their objects and the objects that miss their rows share most of
  the accounts with rows, or when a row with no object names no account at all,
  which no row the app writes does (013). The count threshold, more than
  twenty orphans and more than half of what a provider holds, now also asks for
  most of the accounts holding anything there.

## Consequences

- **A signature still works for the rest of its hour after its upload is
  confirmed.** Used again for another namespace, it makes an asset under a
  recorded name: no claim is open for it, and the reconciliation removes
  nothing that has a row's name. It weighs the row by that name instead, by
  the last namespace it lists (video), so the account's quota pays for what
  was put there, from the next night. Bounded by the quota, like any upload;
  removed only with the account's folder.
- **What an account can leave uncounted at once is its open claims**: five
  uploads, two for a demo, each at most what the provider takes in one file. A
  demo account is erased with its folder when its place is taken or its day is
  up.
- **An account that finishes its uploads holds one claim at most**: the app
  uploads one file at a time and confirms it before it signs the next. Five
  uploads that failed halfway within two hours stop the sixth until one
  settles, and the 429 says when.
- **Signing is two database calls longer**, and a few Upload API requests when
  stale claims are there. **Confirming a Cloudinary upload is two Upload API
  requests longer**, in parallel. The Upload API has no hourly limit.
- **027 goes first.** The code refuses to sign what it cannot claim, as the AI
  budget refuses to spend what it cannot count; 027 alone changes nothing the
  app does.
- **No limit for the whole deployment.** One would let a single person stop
  everybody's uploads for a day. The per-account limit, and the demo's erasure,
  are the bound.

## Alternatives

- **`allowed_formats` in the signature.** It would keep an image's signature
  from taking a video. But a signed field the browser does not send fails the
  upload, and a tab opened before a deploy, or a native build, sends only the
  fields it knows; and the list of Cloudinary's image formats would have to be
  complete or a real photo is refused. Worth doing with the client first, and
  a release between.
- **Count the size the browser names against the quota until `confirm`.** For
  Cloudinary that size binds nothing: it is the number the signature already
  trusts.
- **Cloudinary's notification URL.** Every upload would be reported, confirmed
  or not. A public webhook route, and the plan's twelve functions are used
  ([0008](0008-two-actions-one-function.md)).
- **Reconcile more often.** Once a day is what a Hobby project may schedule.
