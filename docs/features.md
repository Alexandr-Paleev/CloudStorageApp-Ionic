# Features

## 📋 Project Description

Cloud Storage App is a full-featured cloud file storage that allows users to:

- Securely store files in the cloud (PDFs, images, documents)
- View and manage files through a user-friendly interface
- Use the app in a browser, as an installable PWA, or as a native iOS or Android build
- Automatically expand storage via Google Drive when the limit is exceeded
- Upgrade to a paid tier for more space and additional providers

## 📸 Screenshots

<p align="center">
  <img src="screenshots/dashboard.png" alt="Dashboard with the storage meter, the Pro badge, a search box, filters by type, folders and a list of files" width="820">
</p>

| Upload — several files at once, and Pro users pick the backend                                                                                                                              | Plans — Stripe in test mode                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="screenshots/upload.png" alt="Upload screen with a provider picker: Auto, Cloudinary, Cloudflare R2, Supabase, Google Drive, Dropbox" width="420"> | <img src="screenshots/pricing.png" alt="The plans page under a demo mode notice: Free as the current plan, Pro with an upgrade button, and Dropbox listed as coming soon" width="420"> |

| File view                                                                                                 | What a share link opens                                                                                                            |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| <img src="screenshots/file-view.png" alt="File view with preview, metadata and actions" width="420"> | <img src="screenshots/shared-file.png" alt="Public share page showing the file name, size and a download button" width="420"> |

Share links are listed on the file they belong to, with their state and a way to revoke them:

<p align="center">
  <img src="screenshots/share-links.png" alt="Share links panel showing an active link with its creation and expiry dates and a revoke button" width="820">
</p>

A change made with no network is written down rather than lost. The file is
already gone from the list — the queue is applied over the cached listing at
render — and the banner says the deletion has not reached the server yet:

<p align="center">
  <img src="screenshots/offline-queue.png" alt="Dashboard offline: a banner reading one change waiting for the network with a Try now button, and the deleted file already absent from the list" width="820">
</p>

<p align="center">
  <img src="screenshots/dashboard-mobile.png" alt="The dashboard on a phone-sized viewport" width="300"><br>
  <sub>The same dashboard as an installed PWA</sub>
</p>

## ✨ Key Features

### 🔐 Authentication

- ✅ Email/Password registration and login
- ✅ **A way back from a forgotten password** — "Forgot?" mails a link to
  `/new-password`, which works in any browser; from the native shells it is
  finished on the web app
- ✅ Google Account sign-in
- ✅ **One-click demo** — a throwaway account, seeded and signed in, no sign-up
- ✅ Protected routes (authorized users only)
- ✅ **Account deletion from inside the app**, at `/account`. Files, folders,
  share links, profile and login, in the order the missing foreign keys demand —
  bytes first, rows second, the user last. A Pro subscription ends first, with
  the Stripe customer that held it; if Stripe cannot be reached, nothing is
  deleted. Demo accounts, cleared a day after they are made or sooner to make
  room, are erased the same way, Stripe included

> **What account deletion does not reach.** Files the app placed in *your own*
> Google Drive or Dropbox stay where they are. They live in a storage account
> you control, put there under your own OAuth grant, and this app holds no
> standing authority to delete from either — the Dropbox refresh token is
> erased along with the row that held it. Everything the app stores on your
> behalf — Supabase Storage, Cloudflare R2, Cloudinary — goes.

### 📁 File Management

- ✅ Several files at once — picked or dropped onto the page — uploaded one after
  another, with progress per file and a failure that stops that file rather than the queue
- ✅ Search by name, six orderings and a filter by type. All three change the
  query, not the fifteen rows already on screen
- ✅ **Search by meaning**, for the files whose name is `IMG_4821.jpg`. A model
  writes one sentence about a file when you ask it to, the sentence becomes a
  vector, and Postgres ranks by distance with pgvector — inside your own rows,
  under RLS, from the browser. Indexing is a button rather than something an
  upload triggers, because every description is a paid request. Which models
  run depends on which keys the deployment has, and a deployment with none —
  every fresh clone — does not show the mode at all
  ([ADR 0013](decisions/0013-search-by-meaning-is-indexed-on-demand.md))
- ✅ **Ask your files a question.** "When does my lease end?" is answered from
  the pieces of your own files nearest to it, as it is written, with each
  claim citing the piece it comes from, in the language you asked in. Free on
  Workers AI for any account, the demo's included, within a daily limit
  ([ADR 0019](decisions/0019-questions-are-answered-from-pieces-of-the-files.md))
- ✅ **The dates ahead in your files.** The dashboard says the next one, a lease
  that ends or the day a bill is charged, with the file's own words and a file
  for your calendar. It reads what is indexed and asks no model
- ✅ **Your assistant can read them too.** Claude and other assistants connect
  over MCP after you let them in, on a page that says what they may do, and
  they only read: search, ask, list. The account page takes one back
  ([Connect an assistant](../README.md#-connect-an-assistant))
- ✅ Nested folders with a breadcrumb path back to any level; folders can be renamed and deleted,
  and a file moved from one to another
- ✅ PDF, image and text preview
- ✅ File renaming and deletion — removed from the provider, not just from the list
- ✅ A file in Google Drive can be deleted after Drive's one-hour token has run out: the
  app asks to connect Drive again and deletes it there, or takes it off the list and
  leaves it in your Drive
- ✅ **Renames and deletions survive being offline.** The change is written to
  IndexedDB, applied to the screen immediately, and sent when the connection
  returns — coalesced, retried, and reported if it is finally refused
- ✅ Metadata display (size, upload date, type)

### 💾 Storage

- ✅ **500 MB** free per user, **5 GB** on Pro
- ✅ Five backends: Cloudinary, Supabase Storage and Google Drive, plus Cloudflare R2
  and Dropbox (Pro), which are written and tested and not on the demo yet
- ✅ Images routed to Cloudinary, other files to R2/Supabase — Pro users can pick a provider by hand
- ✅ Each provider's size limit asked before a byte travels: an image Cloudinary would refuse goes
  to R2 or Supabase Storage, and a file no hosted provider takes is offered Google Drive
- ✅ Where R2 is set up, files over 16 MB go to it in parts, and can be paused and resumed — including after a reload
- ✅ Any other upload can be cancelled, and one that stops moving for a minute is given up and tried again,
  so a connection that died halfway no longer holds the queue
- ✅ Automatic Google Drive connection when the limit is exceeded
- ✅ Visual storage usage indicator, honest about accounts that are over the limit
- ✅ Quota is enforced in the database, on every path. A file exists in this app
  only once its row lands in `files`, whichever bucket holds the bytes, so a
  trigger there is what actually holds the line — including for uploads that go
  from the browser straight to a provider. `/api` refuses over-quota uploads
  before the bytes travel; the trigger is what makes that refusal binding.
  Google Drive and Dropbox are not counted: those files live in the user's own
  cloud, which is what makes overflowing into a connected Drive work at all.
- ✅ The size the trigger checks is the provider's, not the browser's
  ([decision 0017](decisions/0017-the-server-weighs-an-upload.md)). The
  bytes still go from the browser straight to the provider, under Vercel's
  4.5 MB request limit, and nothing has to see them: the database reads a
  Storage file's size from the bucket when its row is written, and the row of
  a Cloudinary or R2 file is written by a function that asks the provider
  first. A browser may not insert those rows at all.
- ✅ What a row does not say is found at night
  ([decision 0018](decisions/0018-a-nightly-reconciliation.md)). Once a
  day `/api/account/reconcile`, called by Vercel Cron, holds each provider
  against the rows: an object with no row is removed after a day, a row whose
  size is not its object's is given the object's, and `bytes_used` is
  recounted from the rows. It runs dry until the deployment says otherwise
  (`RECONCILE_APPLY=true`), and it will not remove most of a provider at once.
- ✅ A signed upload is a claim until it is confirmed
  ([decision 0021](decisions/0021-an-upload-is-claimed-until-it-is-confirmed.md)).
  An account holds five open uploads of a provider at a time, two for a demo
  account, counted in the database; what a stale claim left in Cloudinary or
  R2 is removed before the account's next signature.
- ⚠️ Until then, bytes stored with no row are counted by nothing: an upload
  never confirmed, an object put into Storage and never recorded, or a second
  asset a Cloudinary signature put, in the hour it lives, under a name it had
  already confirmed, in another namespace. Each object is at most 50 MB in
  Storage. What an account can leave this way in Cloudinary and R2 is its open
  uploads, and those second assets: as many as it can sign for, each removed
  by the night once it is a day old.

### 💳 Billing

- ✅ Free and Pro ($9/mo) tiers backed by Stripe
- ✅ Stripe Checkout for upgrades, Customer Portal for management
- ✅ Webhook keeps the tier in sync both ways — upgrade and cancellation
- ✅ Storage limits and allowed providers driven by the tier, not hardcoded

### 🔗 Sharing

- ✅ Public share links — send a file to someone without an account
- ✅ Links expire (7 days by default) and can be revoked from the file page
- ✅ Each file lists its links with their state: active, expired or revoked
- ✅ The recipient sees the file and nothing about its owner
- ✅ A link opens a page of the public site, rendered on a server: a messenger
  that unfurls the link shows the file's name, and the recipient does not
  download the app to read it
- ✅ That page has **Report this file**: a letter to the deployment's contact
  address, with the link in it. Demo accounts cannot make links at all

> **What revoking does, precisely.** It stops `/s/:token` from opening. It cannot
> withdraw a file someone already downloaded, and on providers that serve
> permanent public URLs (Cloudinary, Dropbox, Google Drive) the direct file
> address keeps working for anyone who opened it. R2 and Supabase Storage are
> signed per request and do expire. The UI says this rather than promising a
> clean revoke.

> **Acting on a report.** The letter carries the link, and the token in it is
> the one thing that finds the file: `shared_links` keeps only its SHA-256. In
> the SQL editor,
> `update shared_links set revoked_at = now() where token_hash = encode(sha256(convert_to('<token>', 'UTF8')), 'hex') returning file_id, created_by;`
> stops the link and names the file and the account behind it.

### 📱 Platforms

- ✅ **Web** — works in any modern browser
- ✅ **PWA** — installable on phone or computer. Offline it serves the shell and
  the last listing _and_ accepts renames and deletions, which wait in IndexedDB
  until the network comes back
- ✅ **iOS** — built with Capacitor 8 and run on an iPhone 17 simulator
  (iOS 26.5); `ios/` is in the repository
- ✅ **Android** — built with the same Capacitor 8 and run on a Pixel 7
  emulator (Android 15); `android/` is in the repository — see
  [Mobile app](mobile.md)

> 📱 **PWA Ready!** Install the app on your device: [Testing Guide](../PWA_TESTING.md)

### 🎨 Interface

- ✅ Responsive design (works on all screen sizes)
- ✅ Modern UI based on Ionic components
- ✅ Dark/light theme, following the system setting
- ✅ Smooth animations and transitions

> **The dark theme was only half wired**, and it is worth writing down because
> nothing failed loudly. Nineteen rules across four stylesheets were written
> under `body.dark`, and no code ever added that class — so every one of them
> was dead. Meanwhile a `prefers-color-scheme` block set `--ion-text-color` to
> near-white on `:root`, which _did_ apply. An operating system set to dark
> therefore got near-white text on cards that stayed white: measured at
> **1.05:1** in the login form, meaning what you typed was invisible unless you
> selected it. `theme/dark-mode.ts` now syncs the class, which makes the
> existing CSS do what it always said it did, and the palette swaps `dark` and
> `light` the way Ionic's own dark theme does — `color="dark"` names a palette
> entry, not the text colour, so every `<IonText color="dark">` had gone
> near-black on a near-black card. Three more contrast failures found by
> measuring rather than looking are fixed alongside it.

## 💎 Pro Tier

Shipped in [v3.0.0](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/releases/tag/v3.0.0). Upgrading happens in the app, through Stripe Checkout.

|                        | Free                                                                 | Pro — $9/month                      |
| ---------------------- | -------------------------------------------------------------------- | ----------------------------------- |
| Storage                | 500 MB                                                               | **5 GB**                            |
| Providers              | Cloudinary, Supabase Storage, Google Drive, R2 (not on the demo yet) | **+ Dropbox** (not on the demo yet) |
| Choose upload provider | —                                                                    | ✅                                  |
| Google Drive overflow  | ✅                                                                   | ✅                                  |

Manage or cancel a subscription from the Stripe Customer Portal, reachable from
the plans page. Cancelling there keeps Pro until the end of the period already
paid for, and the tier then drops back to Free — see
[Limits](architecture.md#-limits-and-restrictions) for what happens to files already stored.
When a cancellation takes effect is a setting of the portal, which lives in
Stripe and not in this repository.

> **The public demo runs on Stripe test keys.** Real cards are declined; use
> `4242 4242 4242 4242` with any future expiry and any CVC. Nothing is charged.

### Not built (and not promised)

Earlier versions of the README advertised OneDrive, AWS S3, team collaboration
and white-labelling as "coming soon". None of that exists, and none of it is
planned — the list is gone rather than left to age.
