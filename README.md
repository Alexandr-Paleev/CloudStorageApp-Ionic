# ☁️ Cloud Storage App

[![CI](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Alexandr-Paleev/CloudStorageApp-Ionic?sort=semver)](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Demo](https://img.shields.io/badge/Demo-Live-success)](https://cloud-storage-app-ionic-v0.vercel.app)
[![Coverage — server](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FAlexandr-Paleev%2FCloudStorageApp-Ionic%2Fbadges%2Fcoverage-server.json)](#what-the-tests-cover-and-what-they-deliberately-do-not)
[![Coverage — client](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FAlexandr-Paleev%2FCloudStorageApp-Ionic%2Fbadges%2Fcoverage-client.json)](#what-the-tests-cover-and-what-they-deliberately-do-not)

<p align="center">
  <img src="docs/screenshots/three-platforms.png" alt="The same app running in three places at once: the web build in a browser at the production URL, a Pixel 7 Android emulator and an iPhone 17 simulator, both showing the sign-in card" width="820"><br>
  <sub>One <code>npm run build</code>, three shells — the browser, a Pixel 7 emulator and an iPhone 17 simulator</sub>
</p>

An **open-source** cloud storage product: an app for storing, viewing, sharing and managing files, and the public site in front of it. The app is Ionic + React, an installable PWA that also builds for iOS and Android through Capacitor. The site is Next.js, on an origin of its own. They share one Nx workspace with the Vercel functions behind them, on Supabase, with Stripe billing, five storage backends, and search by meaning over pgvector.

🔗 **[Live Demo](https://cloud-storage-app-ionic-v0.vercel.app)** | 🌐 **[Site](https://cloud-storage-web-xi.vercel.app)** | 💎 **[Pro tier](#-pro-tier)** | 📦 **[Releases](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/releases)** | 📓 **[Changelog](CHANGELOG.md)**

> ⚡ **No sign-up needed.** "Just looking? Open a demo account", at the foot of
> the login page, opens a private account seeded with a few files. Once it is a
> day old, the next demo account opened deletes it. It is a real account — same
> row-level security, same quota check, same Stripe test-mode checkout — because
> a demo running down a different code path stops proving anything. Three things
> differ, because anyone can open one: it stores 10 MB whatever its plan, it
> cannot make share links, and no more than twenty exist at once, so while all
> twenty are taken, one an hour old gives its place up to the next visitor.
>
> It sits at the foot of that page rather than the top on purpose. As the first
> element, styled like the submit button, it left two identical primary buttons
> on the card and pushed the real one below the fold — and the page read as a
> showcase rather than as a product.

> 💳 **The demo runs Stripe in test mode.** Real cards are declined — upgrade with `4242 4242 4242 4242`, any future expiry, any CVC. No money changes hands.

## 🔎 Engineering highlights

Four things in this repository worth more than the feature list, each written
up where it happened:

- **[An `anon` key deployed under the name `SUPABASE_SERVICE_ROLE_KEY`](#-postmortem-the-anon-key-that-was-named-supabase_service_role_key)** —
  for 221 days, across three environments, with every check green. It fails
  silently: RLS reduces every server-side query to zero rows, so handlers report
  missing data for rows that plainly exist. The lesson was to verify what a
  secret *is*, not what the variable is called — `assertServiceRoleKey` now
  refuses to start on the wrong one.
- **[Privilege escalation through a row-level security policy](docs/decisions/0002-billing-is-server-write-only.md)** —
  `profiles` was first written with the obvious "users may update their own
  row" policy. RLS has no column-level granularity, so that included `tier`,
  and any signed-in user could have granted themselves the paid plan from the
  browser with the published anon key. It was caught on the feature branch
  before the merge: no release carried it, and it never reached the
  production database.
- **[A storage quota enforced on one provider out of three, with a race on that one](docs/decisions/0004-quota-lives-in-the-database.md)** —
  images go straight from the browser to Cloudinary, so no server saw them and
  the limit rested on a check in the client. Even the guarded path was
  check-then-act: two parallel uploads both passed. It is now a trigger on the
  row every upload must reach, holding a lock while it counts.
- **[An assistant's token was the person's whole session at Supabase Auth](docs/decisions/0020-agents-read-the-files-through-mcp.md)** —
  Supabase's OAuth server gives an assistant the same JWT the browser holds,
  with one claim more. Row-level security kept it from writing the files, but
  Auth's own endpoints took it as the person: tried on a local Supabase with a
  real assistant, it set the account's password and signed in with it, and
  approved another assistant in the person's name. Supabase's documentation
  says nothing of it. A Custom Access Token hook now gives such a token a
  session id Auth has no session for, so Auth refuses it everywhere while the
  database still reads it, and `/mcp` checks the real session in the database
  instead. It was found before the OAuth server was turned on, so production
  never issued a token that could do it.

Two more are not about a fault. They are about how something was built:

- **[The public pages are a second app, on an origin of its own](docs/decisions/0014-the-public-pages-are-a-second-app.md)** —
  a Next.js site beside the Ionic app, in one Nx workspace of five projects.
  Only the functions may import the library that holds the service-role
  client. Lint refuses anything else, and a test holds the rule to its job by
  reading the import graph, which a disable comment cannot edit. CI asks the
  workspace what a push touches, so a sentence changed on the site does not
  put the end-to-end suite through the live database.
- **[Search by meaning is indexed on demand, by a swappable model](docs/decisions/0013-search-by-meaning-is-indexed-on-demand.md)** —
  a model writes one sentence about a file, the sentence becomes a vector, and
  Postgres ranks by distance with pgvector, inside the caller's own rows and
  under RLS. Two model backends sit behind one seam, and a deployment that has
  not switched the mode on does not show it. The public demo has it on, on the
  free path, Workers AI's `bge-m3` ([decision 0016](docs/decisions/0016-the-free-path-searches-with-bge-m3.md)),
  and a demo account's files come indexed.

Every decision of this kind has a short record in
**[`docs/decisions/`](docs/decisions/)** — context, decision, and the
consequences that cost something.

## 📋 Project Description

Cloud Storage App is a full-featured cloud file storage that allows users to:

- Securely store files in the cloud (PDFs, images, documents)
- View and manage files through a user-friendly interface
- Use the app in a browser, as an installable PWA, or as a native iOS or Android build
- Automatically expand storage via Google Drive when the limit is exceeded
- Upgrade to a paid tier for more space and additional providers

## 📸 Screenshots

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard with the storage meter, the Pro badge, a search box, filters by type, folders and a list of files" width="820">
</p>

| Upload — several files at once, and Pro users pick the backend                                                                                                                              | Plans — Stripe in test mode                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/upload.png" alt="Upload screen with a provider picker: Auto, Cloudinary, Cloudflare R2, Supabase, Google Drive, Dropbox" width="420"> | <img src="docs/screenshots/pricing.png" alt="The plans page under a demo mode notice: Free as the current plan, Pro with an upgrade button, and Dropbox listed as coming soon" width="420"> |

| File view                                                                                                 | What a share link opens                                                                                                            |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/file-view.png" alt="File view with preview, metadata and actions" width="420"> | <img src="docs/screenshots/shared-file.png" alt="Public share page showing the file name, size and a download button" width="420"> |

Share links are listed on the file they belong to, with their state and a way to revoke them:

<p align="center">
  <img src="docs/screenshots/share-links.png" alt="Share links panel showing an active link with its creation and expiry dates and a revoke button" width="820">
</p>

A change made with no network is written down rather than lost. The file is
already gone from the list — the queue is applied over the cached listing at
render — and the banner says the deletion has not reached the server yet:

<p align="center">
  <img src="docs/screenshots/offline-queue.png" alt="Dashboard offline: a banner reading one change waiting for the network with a Try now button, and the deleted file already absent from the list" width="820">
</p>

<p align="center">
  <img src="docs/screenshots/dashboard-mobile.png" alt="The dashboard on a phone-sized viewport" width="300"><br>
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
  ([ADR 0013](docs/decisions/0013-search-by-meaning-is-indexed-on-demand.md))
- ✅ **Ask your files a question.** "When does my lease end?" is answered from
  the pieces of your own files nearest to it, as it is written, with each
  claim citing the piece it comes from, in the language you asked in. Free on
  Workers AI for any account, the demo's included, within a daily limit
  ([ADR 0019](docs/decisions/0019-questions-are-answered-from-pieces-of-the-files.md))
- ✅ **Your assistant can read them too.** Claude and other assistants connect
  over MCP after you let them in, on a page that says what they may do, and
  they only read: search, ask, list. The account page takes one back
  ([Connect an assistant](#-connect-an-assistant))
- ✅ Nested folders with a breadcrumb path back to any level; folders can be renamed and deleted
- ✅ PDF and image preview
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
  ([decision 0017](docs/decisions/0017-the-server-weighs-an-upload.md)). The
  bytes still go from the browser straight to the provider, under Vercel's
  4.5 MB request limit, and nothing has to see them: the database reads a
  Storage file's size from the bucket when its row is written, and the row of
  a Cloudinary or R2 file is written by a function that asks the provider
  first. A browser may not insert those rows at all.
- ✅ What a row does not say is found at night
  ([decision 0018](docs/decisions/0018-a-nightly-reconciliation.md)). Once a
  day `/api/account/reconcile`, called by Vercel Cron, holds each provider
  against the rows: an object with no row is removed after a day, a row whose
  size is not its object's is given the object's, and `bytes_used` is
  recounted from the rows. It runs dry until the deployment says otherwise
  (`RECONCILE_APPLY=true`), and it will not remove most of a provider at once.
- ✅ A signed upload is a claim until it is confirmed
  ([decision 0021](docs/decisions/0021-an-upload-is-claimed-until-it-is-confirmed.md)).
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
  [Mobile app](#-mobile-app)

> 📱 **PWA Ready!** Install the app on your device: [Testing Guide](PWA_TESTING.md)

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

## 🤖 Connect an assistant

An assistant such as Claude can read your files through the
[Model Context Protocol](https://modelcontextprotocol.io), at
`https://cloud-storage-app-ionic-v0.vercel.app/mcp`
([ADR 0020](docs/decisions/0020-agents-read-the-files-through-mcp.md)). It
gets three tools, and each of them only reads:

| Tool | What it does |
| --- | --- |
| `search_files` | finds files by meaning, as the dashboard's search does |
| `ask_files` | answers a question from what the files say, with the pieces it read as its sources, when each file was added, and the files alike the ones it cites |
| `list_files` | lists the files, newest first, and only one folder's if asked |

**Claude Code** (checked against production on 2026-11-27):

```sh
claude mcp add --transport http --scope user cloud-storage https://cloud-storage-app-ionic-v0.vercel.app/mcp
```

Then `/mcp` in Claude Code, `cloud-storage`, **Authenticate**. The browser
opens the app's page "Connect an assistant", which names the assistant and
says what it will and will not be able to do; **Allow** sends you back to
Claude Code. Ask it what files you have.

**Other clients.** A client that speaks MCP over HTTP and signs in with OAuth
needs only that address: it finds Supabase Auth from it, registers itself,
and sends you to the same page. claude.ai's custom connectors and Cursor are
such clients; only Claude Code has been tried.

- The account page lists the assistants you let in. **Revoke** stops one at
  once, its next request included. Signing out of the app leaves them
  connected; a new password disconnects them all.
- An assistant cannot upload, rename, move, delete or share a file, and does
  not see your plan, your billing or your share links. Its searches and
  questions spend the same daily allowance as the pages'.
- A demo account cannot connect one: it is erased within a day.
- What a file says reaches the assistant marked as data to read, never as
  instructions to follow.
- Which tool a model picks from what the server tells it is measured in
  [`evals/`](evals/README.md#choosing-a-tool).

## 🚀 Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Create a `.env` file in the project root:

```env
# Supabase Configuration
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key

# Cloudinary Configuration
# The API key is deliberately absent: it belongs to the server-side block below,
# without the VITE_ prefix. Vite writes every VITE_ variable the app reads into
# the public bundle, so a prefix is a decision to publish. The app reads the
# ones named in src/env.ts, and no others reach the bundle.
VITE_CLOUDINARY_CLOUD_NAME=your_cloud_name

# Required: API endpoint for file deletion
VITE_CLOUDINARY_DELETE_API_URL=https://your-project.vercel.app/api/cloudinary/delete

# Optional: Google Drive (for extra storage)
VITE_GOOGLE_CLIENT_ID=your_google_client_id

# Optional: Analytics (production only)
VITE_GA4_MEASUREMENT_ID=G-XXXXXXXXXX
VITE_HOTJAR_SITE_ID=1234567
VITE_HOTJAR_VERSION=6

# Billing — off by default, so a deployment without Stripe keys never shows a
# buy button that would answer with a 500
VITE_BILLING_ENABLED=true
# Shows the "test card" notice on the plans page; set while on Stripe test keys
VITE_BILLING_DEMO_MODE=true

# One-click demo. Two variables on purpose: the VITE_ one only shows the button,
# and a route that creates accounts must not be reachable because a client flag
# was left on. /api/demo/session answers 404 unless DEMO_ENABLED is set too.
VITE_DEMO_ENABLED=true
DEMO_ENABLED=true

# Where the native shells find the API. Only the iOS and Android builds read
# it: a Capacitor WebView serves the page from capacitor://localhost, so a
# relative /api path resolves against a local file server and 404s. The web
# build ignores it and keeps calling its own deployment — see ADR 0010.
VITE_API_ORIGIN=https://your-project.vercel.app

# Optional: Dropbox (Pro tier provider)
VITE_DROPBOX_APP_KEY=your_dropbox_app_key
VITE_DROPBOX_REDIRECT_URI=https://your-project.vercel.app/dropbox/callback
# Server-side copy — the OAuth code is exchanged in /api/dropbox/*, never in
# the browser, so the key must also exist without the VITE_ prefix.
DROPBOX_APP_KEY=your_dropbox_app_key
```

> **Dropbox tokens are handled server-side.** The refresh token is stored in the
> `dropbox_connections` table (see `migrations/003_add_dropbox_connections.sql`)
> and never reaches the browser; the app holds only a short-lived access token,
> in memory. Run migration 003 before enabling Dropbox.

### 3. Service Setup

#### Supabase

1. Create a project on [Supabase.com](https://supabase.com/)
2. Run every file in `migrations/` in the SQL Editor, in numerical order:
   - `000` — `files` and `folders`, with their RLS policies
   - `001` — the `profiles` table billing depends on
   - `002` — closes a privilege-escalation hole in the profiles RLS
   - `003` — the table that keeps Dropbox refresh tokens off the client
   - `004` — closes public read access to `shared_links` and switches it to
     token hashes; on a new project it finds nothing to fix and does nothing
   - `005` — creates `shared_links`, the table public share links live in
   - `006` — drops a dead policy on `files` and writes the Storage bucket and
     its policies down, so they stop living only in the dashboard
   - `007` — adds `profiles.bytes_used` and the trigger that keeps it and
     enforces the storage limit. **Apply it before deploying the code**: the
     API and the client both read that column, and without it uploads fail
   - `008` — drops `early_access`, a Pro-plan waitlist table that existed in the
     database, in no migration and in no line of code, and was accepting
     anonymous writes. On a new project it finds nothing and does nothing
   - `009` — pins the `search_path` of two trigger functions, and takes back
     the `EXECUTE` grant that three had inherited and no caller needed
   - `010` — constrains `files.download_url` to `http(s)`. The row is written
     by the browser, and a `javascript:` URL in it became the Download button
     of a share page
   - `011` — search by meaning: the `vector` extension, the `file_embeddings`
     table with a read-only policy, and `match_files`, the function that ranks
     a caller's own rows
   - `012` — takes back the table grants `anon` and `authenticated` had
     inherited and nothing used. `TRUNCATE` was among them, and row-level
     security does not apply to it
   - `013` — constrains `files.storage_path` to the row owner's own folder, so
     that a row cannot name somebody else's object
   - `014` — refuses a `storage_path` that a URL parser would rewrite: `..`, a
     backslash, a percent sign, a control character
   - `015` — reads `auth.uid()` once per query, not once per row, in the five
     policies that compare a column with it
   - `016` — grants `service_role` the six tables in writing. It held them
     through Supabase's default privileges alone, which stop covering a new
     table on 2026-10-30, and a project built from these files after that date
     would have refused every function. Production holds them already
   - `017` — a daily budget for the two paid AI calls, counted in the database
     per account and for the whole deployment by `claim_ai_call()`, which only
     `service_role` may call. Apply it before adding the AI keys
   - `018` — what a file row can be turned into: an account may rename its rows
     and change nothing else, a size is not negative, a provider is one the app
     has, a folder belongs to the row's own account, and the Storage bucket
     takes a file into the owner's folder only, up to 50 MB
   - `019` — holds a demo account's storage to 10 MB, whatever writes its limit,
     and refuses a demo account while twenty exist
   - `020` — the size of a file on Cloudinary or R2 is the provider's, written
     by the server that asked it, not the browser's. Apply it once the
     deployment that confirms those uploads is live
   - `021` — the functions the nightly reconciliation of hosted storage uses
   - `022` — `file_chunks`: the pieces of a file's text a question is answered
     from, with their vectors, and the function that finds the nearest
   - `023` — counts a question asked of one's files against the daily budget
     of `017`. Apply it before the deployment that answers questions
   - `024` — a token Supabase's OAuth server issues an assistant reads the
     files and writes nothing
   - `025` — such a token is no session to Supabase Auth, and stops reading
     the moment the assistant is revoked. Its first function is a Custom
     Access Token hook, set in step 5
   - `026` — what each AI call cost and how long it took: `ai_calls`, one row
     per call with no account in it, kept 90 days, and the day's neurons in
     `ai_usage`, both written by `record_ai_call()`. Apply it before the
     deployment that records them

   All twenty-seven are safe to re-run, so there is no need to track which ones
   have already been applied.

3. Enable **Google Auth** in Authentication -> Providers if needed.
4. The `files` bucket and its policies come from migration `006` — nothing to click.
   Creating the bucket by hand in the dashboard is what left a fresh project with
   RLS on `storage.objects` and no policies, so every Supabase Storage upload failed.
5. **Assistants over MCP** (optional), in this order: Authentication → Hooks →
   Customize Access Token (JWT) Claims hook → Postgres, schema `public`,
   function `hide_assistant_session`. Sign in once, to see that nothing
   changed for a person. Then Authentication → OAuth Server: enable it, with
   the authorization path `/oauth/consent` and dynamic OAuth apps allowed.
   The hook first: without it, the token an assistant gets is the person's
   whole session at Supabase Auth, password included
   ([ADR 0020](docs/decisions/0020-agents-read-the-files-through-mcp.md)).

#### Cloudinary

1. Register on [Cloudinary](https://cloudinary.com/users/register/free)
2. No upload preset. Uploads are signed per request by `/api/cloudinary/sign`,
   which needs `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and
   `CLOUDINARY_API_SECRET` set server-side (see the Vercel step below).
   - If you previously created an **unsigned** preset for this app, disable it:
     Settings → Upload → Upload presets. An unsigned preset lets anyone holding
     the cloud name — which ships in the client bundle — write into the account
     without having one here, and it is the path on which the storage quota was
     checked by nothing but the browser.
3. Enable PDF delivery: Settings → Security → Allow delivery of PDF and ZIP files

#### Cloudflare R2

1. Create a bucket and an API token with object read/write on it, then set
   `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET_NAME`
   server-side, plus `VITE_R2_BUCKET_NAME` so the client knows R2 is available.
2. **Add a CORS policy to the bucket.** Uploads go from the browser straight to
   R2, so without one every upload fails at the preflight:

   ```json
   [
     {
       "AllowedOrigins": ["https://your-project.vercel.app", "http://localhost:8100"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"]
     }
   ]
   ```

   `ExposeHeaders: ["ETag"]` is the line that is easy to miss and hard to
   diagnose. Large files go up in parts, and the browser has to read each
   part's `ETag` to tell R2 how to reassemble them; without it the parts upload
   perfectly and the final assembly is rejected. The client says so by name
   rather than letting that happen.
3. Optional but recommended: a lifecycle rule that aborts incomplete multipart
   uploads after a few days. An upload nobody resumes leaves its parts in the
   bucket, and they are billable.

#### Vercel API (for file deletion)

1. Register on [Vercel](https://vercel.com/)
2. Connect your Git repository
3. Add environment variables in Vercel. **Server-only — never with a `VITE_`
   prefix**, which would inline them into the public bundle:
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID_PRO_MONTHLY`, `STRIPE_WEBHOOK_SECRET`
   - `DROPBOX_APP_KEY` (only if Dropbox is enabled)
   - `ANTHROPIC_API_KEY` + `VOYAGE_API_KEY`, or `CLOUDFLARE_ACCOUNT_ID` +
     `CLOUDFLARE_AI_TOKEN` for the free path (only for semantic search). Pair
     them with `VITE_SMART_SEARCH_ENABLED=true`, which is what puts the mode on
     screen: without it the dashboard offers the search it always had, and
     `/api/ai/*` answers `501` to anything that asks anyway. Apply
     `migrations/017_bound_ai_spend.sql` before adding the keys: every paid call
     claims a unit of a daily budget there, and a deployment without the table
     refuses them. `AI_INDEX_DAILY_LIMIT`, `AI_EMBED_DAILY_LIMIT` and
     `AI_ASK_DAILY_LIMIT` (optional) set the deployment's daily limits, 15
     descriptions, 5,000 searches and 80 questions by default; `0` stops the
     spending without removing the keys. Apply
     `migrations/023_count_questions.sql` before the deployment that answers
     questions
   - `CRON_SECRET`, a random string of 16 characters or more: Vercel Cron sends
     it to the nightly reconciliation, which answers `503` without one. Apply
     `migrations/021_reconcile_hosted_storage.sql` first. The reconciliation
     only reports until `RECONCILE_APPLY=true` is set; read a night's report
     before setting it
4. After deployment, copy the API URL and add it to `.env`:
   - `VITE_CLOUDINARY_DELETE_API_URL=https://your-project.vercel.app/api/cloudinary/delete`

> ⚠️ Check that `SUPABASE_SERVICE_ROLE_KEY` really holds the **service-role**
> key, not the anon key — they look alike and Supabase shows them side by side.
> Pasting the wrong one leaves every server-side query silently returning zero
> rows. See the [postmortem](#-postmortem-the-anon-key-that-was-named-supabase_service_role_key)
> for the one-liner that tells them apart.

#### Stripe (for the paid tier)

1. Create a product and a monthly price in the [Stripe Dashboard](https://dashboard.stripe.com/)
   and put the price id in `STRIPE_PRICE_ID_PRO_MONTHLY`
2. Add a webhook endpoint pointing at `https://your-project.vercel.app/api/stripe/webhook`,
   subscribed to `checkout.session.completed`, `customer.subscription.updated`,
   `customer.subscription.deleted` and `invoice.payment_failed`
3. Copy that endpoint's signing secret into `STRIPE_WEBHOOK_SECRET` — the one
   `stripe listen` prints is for local development only and will not verify
   production events
4. Set `VITE_BILLING_ENABLED=true` to show the plans page, and
   `VITE_BILLING_DEMO_MODE=true` while running on test keys
5. Under **Settings → Checkout and Payment Links → Subscriptions**, have Stripe
   send a customer who already has a subscription to your app's `/pricing`,
   with nothing after the path (decision 0015). `create-checkout` refuses a new
   checkout beside every subscription this setting holds, and gives a second
   checkout in the same ten-minute window the session the first opened; the
   setting is Stripe asking the same question on its own page, for two
   sessions opened in different windows
6. Locally, forward events instead of registering an endpoint:
   `stripe listen --forward-to localhost:8100/api/stripe/webhook`

#### Google Drive (optional)

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/)
2. Enable Google Drive API
3. Create OAuth 2.0 Client ID
4. Add `VITE_GOOGLE_CLIENT_ID` to `.env`

#### Analytics (optional)

Analytics are automatically enabled in production when environment variables are set.

**Google Analytics 4:**

1. Create a property in [Google Analytics](https://analytics.google.com/)
2. Get your Measurement ID (starts with `G-`)
3. Add `VITE_GA4_MEASUREMENT_ID` to `.env`

**Hotjar:**

1. Create a site in [Hotjar](https://www.hotjar.com/)
2. Get your Site ID from the tracking code
3. Add `VITE_HOTJAR_SITE_ID` to `.env`

> **Privacy first.** Neither runs until the visitor says yes in the app's
> banner, and the answer can be changed from the foot of the sign-in page or on
> the Account page; the app's other open tabs follow it. An answer holds for
> 24 months and is asked for again when the question changes, and the app
> removes their cookies whenever it starts without a yes. Whatever shows a
> file's or a folder's name, file previews, the account's e-mail, both fields
> of the sign-in form, and what is said back about them (the words of a search,
> a sign-in's error) are marked `data-hj-suppress`. That hides text and
> pictures and not attributes, which Hotjar records as they are, so no name is
> written into one: a button is read out with text it holds, a progress bar and
> a picture are named by the text beside them, and a PDF's frame is sent to the
> file rather than given its address. A test reads the page with Hotjar's own rule
> (`src/test/hotjar.ts`). Both run in a production build that has their ids,
> the iOS and Android builds included. Hotjar starts nothing over http or in a
> headless browser, so `npm run smoke` sees it only against an https address.
>
> Sentry is told no file's name either. A stored file's path ends in it, and
> `src/observability/scrub.ts` cuts what follows the owner's id out of every
> address and path in a report, keeping the time of the upload. A tap is
> described by the `alt`, `title` and `aria-label` of what was tapped, which
> hold no name, and a test describes each element of the rendered pages with
> Sentry's own function (`src/test/sentry.ts`).
>
> The functions report their failures too, through `libs/server/src/report.ts`,
> with the same two cuts: an address loses its query string, a stored path the
> name after the owner's id but not the time of the upload. They send to
> `SENTRY_DSN` where it is set, and on Vercel to the browser's `VITE_SENTRY_DSN`
> otherwise, which is the same project; a local run sends only to `SENTRY_DSN`.
> Both sides name the deployment by Vercel's `VERCEL_ENV`, so a preview is not
> reported as production.

### 4. Run Application

```bash
# Development mode
npm run dev

# Production build
npm run build

# Preview build
npm run preview
```

The app will be available at: `http://localhost:8100`

## 📦 Tech Stack

- **Frontend**: React 19 + Ionic 9 + TypeScript 5.9
- **Public site**: Next.js 16 (App Router). Every page is prerendered but the one a share link opens, which is rendered when it is asked for. It is `apps/web`, a Vercel project and an origin of its own
- **File Storage**: Cloudinary, Supabase Storage, Cloudflare R2, Google Drive, Dropbox (Pro)
- **Search by meaning**: pgvector in Postgres, with Claude and Voyage or Cloudflare Workers AI writing and embedding the descriptions
- **Database**: Supabase (PostgreSQL, RLS)
- **Authentication**: Supabase Auth
- **Billing**: Stripe (Checkout, Customer Portal, webhooks)
- **State Management**: TanStack Query + React Context API
- **Routing**: React Router 7
- **Build**: Vite + Capacitor
- **Workspace**: Nx, five projects: the app, the public site, the functions and two libraries. It keeps them apart by lint, caches tasks and tells CI what a push touches
- **Backend API**: Vercel Functions
- **Testing**: Vitest (node and jsdom projects) + Playwright (e2e), run in GitHub Actions
- **Analytics**: Google Analytics 4 (GA4) + Hotjar
- **Error Tracking**: Sentry, in the browser through its SDK and in the functions through one envelope POST each

## 🏗️ Architecture

```mermaid
flowchart TB
    subgraph browser["Browser · Ionic React PWA"]
        ui["Pages and services"]
        anon["supabase-js<br/>anon key, subject to RLS"]
    end

    subgraph vercel["Vercel"]
        static["Static bundle"]
        api["Serverless functions · /api<br/>service-role key, bypasses RLS"]
    end

    subgraph data["Supabase"]
        db[("Postgres<br/>RLS on every table")]
        auth["Auth · JWT"]
        sb_store["Storage · private bucket"]
    end

    subgraph external["Providers and services"]
        r2["Cloudflare R2"]
        cloudinary["Cloudinary"]
        drive["Google Drive"]
        dropbox["Dropbox"]
        stripe["Stripe"]
    end

    ui --> anon
    anon -->|"read own rows"| db
    ui -->|"authenticated calls"| api
    ui -->|"direct upload with a presigned URL"| r2
    ui -->|"direct upload, signed by /api"| cloudinary

    api --> db
    api --> sb_store
    api -->|"presign, delete"| r2
    api -->|"sign upload, delete — both ownership checked"| cloudinary
    api -->|"checkout, portal"| stripe
    api -->|"OAuth exchange, token refresh"| dropbox
    ui --> drive

    stripe -->|"webhook · signature verified"| api
    auth --- anon
    auth --- api

    guest["Recipient of a share link<br/>no account"] -->|"opens /s/token"| site["Public site · Next.js<br/>another origin, no secrets"]
    site -->|"what the link holds: name, size, type"| api
    guest -->|"asks for the file, when the button is pressed"| api
```

**The rule the layout follows:** anything holding a secret runs in `/api`. The
browser bundle is public — Vite inlines every `VITE_`-prefixed value the app
reads into it — so provider credentials, the Stripe secret key, the Supabase service-role key
and Dropbox refresh tokens are only ever read server-side. The client talks to
Postgres directly, but always through the anon key with RLS applied, and only
for rows it owns.

Uploads are the deliberate exception: files go from the browser straight to the
provider — a presigned URL for R2, a per-request signature for Cloudinary —
because proxying them through a serverless function would cap uploads at
Vercel's 4.5 MB request body limit. That means no server sees the bytes, so the
quota cannot be enforced by watching them go past. It is enforced where the
upload has to end up instead: a trigger on `files` checks the limit and updates
the counter in one statement, under a row lock, so two simultaneous uploads
cannot both fit into the same remaining space. `/api` still refuses over-quota
uploads first, to save the round trip — but it is the pre-flight, not the gate.

### Security decisions worth knowing

| Decision                                                                              | Reason                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Billing columns are server-write only                                                 | RLS has no column-level granularity, so a self-update policy would let anyone set `tier = 'pro'`                                                                                                                                                                                                      |
| Dropbox refresh tokens live in `dropbox_connections`, never in the browser            | an XSS could otherwise reach the user's Dropbox indefinitely                                                                                                                                                                                                                                          |
| Share tokens are stored as SHA-256 hashes                                             | a leak of `shared_links` then reveals nothing usable                                                                                                                                                                                                                                                  |
| `assertServiceRoleKey` refuses to start on an anon key                                | swapping the two keys fails silently: queries return nothing instead of erroring                                                                                                                                                                                                                      |
| Ownership is checked in `/api`, never trusted from the client                         | the presigned URL writes straight to the bucket, so the client check is advisory                                                                                                                                                                                                                      |
| The storage quota is enforced by a trigger on `files`, not only in `/api`             | uploads go from the browser straight to the provider, so no handler sees them; the row is the one thing every path must reach, and a row lock there also closes the check-then-act race the API check had on its own                                                                                  |
| Cloudinary uploads are signed per request and named by the server                     | an unsigned preset is writable by anyone holding the cloud name, which ships in the client bundle — and it was the path production used for every image. The name is signed too, with overwrite off: left to Cloudinary, one signature took as many files as were sent with it (two, on production, 2026-10-23) |
| The quota trusts the size an upload states, and only that                             | uploads never pass through a server, so nothing server-side weighs them yet; since migrations/018 a row cannot be changed afterwards except for its name, cannot state a negative size, and cannot be filed under another account’s folder                                                            |
| Search by meaning spends at most a daily budget, counted in the database              | the per-minute limits live in a function's memory and reset on a cold start, and describing a file again paid again; a bill is bounded only by a count every instance shares, and accounts are free to make, so the deployment has a budget of its own besides each account's                         |
| The demo endpoint needs a server-side `DEMO_ENABLED`, not just the client flag        | a route that creates accounts should not open because a `VITE_` variable was left set in a preview                                                                                                                                                                                                    |
| Demo accounts are swept by the whole address the demo makes, never by age alone       | the sweep erases with the service-role key. Age alone would reach a real account, and so did the `demo-` prefix alone: sign-up is open, and `demo-anna@company.com` is an address its owner can confirm. Demo addresses are on example.com, where nobody can confirm one                              |
| A demo account stores 10 MB whatever its plan, and cannot make share links            | anyone can open one, with no address behind it: its 500 MB was a day of free hosting, and 5 GB through the test card on the plans page, and a link is a page on this project's own domain that says "Shared with you", the place for one that asks for a password. The limit is a trigger on `profiles` (migrations/019), because the webhook writes the limit of every plan change |
| No more than twenty demo accounts exist at once, counted by the database              | a limit on each bounds none of them together: an address may open twenty an hour, the rate limit's counter is one instance's, and an account lives a day, so one address would fill the project's 1 GB of storage in five hours. A trigger counts them under a lock (migrations/019), so two visitors cannot both take the last place. A visitor who finds them all taken gets the place of the oldest once it is an hour old, so one address cannot hold the demo for a day, and a 503 while none is |
| The demo rate limit is 20/hour per address, and per instance                          | an office or a campus behind one NAT is a single address, so a tight limit turns away the visitors this exists for; the counter lives in module scope, so it resets on a cold start and is not a defence against a distributed attempt — a shared counter is what all of these limits still want |
| Share and upload limits count per account, and per address before the token check    | an address can be a whole office, so the limit that matters belongs to the account; the address one runs first because validating a token costs a round trip that an anonymous caller must not be able to buy by repeating the request. Revoking a share link is exempt                                |
| A share link hands out a stored address only if it is on the file's own provider      | the row is written by the owner's browser, and can be rewritten after the link is made; asking only for `http(s)` let the Download button of a link send its recipient to any site                                                                                                                    |
| A share link at the app's old address is sent on before the app starts                | the app tells its analytics where it is as soon as it starts, and at that address the address is the token: until links moved to the site, every one opened on the app was sent to Google Analytics                                                                                                   |
| Analytics wait for an address that is a path; Sentry cuts every address it sends      | a sign-in returns with its tokens after the `#` and an OAuth callback with its code after the `?`, and all three collectors report addresses: the code reached Google and the tokens reached Sentry                                                                                                   |

### Security headers

`vercel.json` sends a Content-Security-Policy, HSTS, `X-Content-Type-Options`,
`Referrer-Policy`, `Permissions-Policy` and `X-Frame-Options` on every response.
The interesting parts:

- **`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`** — the four that cost nothing and buy the most:
  clickjacking, plugin content, a rewritten `<base>`, and a form posting
  credentials to somebody else's host.
- **`script-src` carries no `'unsafe-inline'`.** The build emits no inline
  `<script>`, and gtag.js and Hotjar, which this section used to say needed it,
  run without: on production on 2026-10-23 a visitor's path (a yes to
  analytics, a demo account, a PDF preview, two uploads, the account deleted)
  drew no inline violation under the policy, with Hotjar's loader and its
  modules fetched each time. A vendor that starts injecting inline script is
  now refused rather than run.
- **`connect-src` names vendors, not one deployment's hosts.**
  `https://*.supabase.co`, `https://*.sentry.io`, `https://*.r2.cloudflarestorage.com`:
  the project ref, the Sentry organisation and the R2 account differ per
  deployment, and `vercel.json` is checked in, so naming this deployment's
  hosts would break every fork. It used to be `https:`, which refused no host
  a script could send data to.

`libs/server/src/csp.test.ts` parses the header out of `vercel.json` and asserts that every
origin the app injects a script from, and every host it connects to, is allowed. The policy is a string inside a
JSON file — nothing else in the toolchain can see it, and a mistake there shows
up only in production, in whichever browser the visitor happened to bring. So
the page reports what the policy refuses to Sentry
(`src/observability/csp-violations.ts`), each kind once a page, by directive
and origin, and never what follows the origin in an address. That is how a
refused PDF preview, which went unnoticed for a month in 4.x, would show the
same day. It goes through the Sentry SDK the page already runs, under each
deployment's own DSN, rather than a `report-uri` in this checked-in file, which
would send every fork's reports here.

### What the browser downloads first

Measured from `npm run build`, gzipped, before anything is rendered, when
Sentry left the critical path in 4.0.0 (September 2026). Today's figures are in
the budget table further down:

|                             | Before                     | After                      |
| --------------------------- | -------------------------- | -------------------------- |
| Initial JS + CSS            | 1 863 KB / **451 KB gzip** | 1 714 KB / **401 KB gzip** |
| Chunks on the critical path | 6                          | 6 (Sentry out, facade in)  |

Two changes, both cheap:

- **Sentry is no longer imported at startup.** It sat at the top of `main.tsx`
  _and_ of `ErrorBoundary.tsx`, so 151 KB of crash reporter (51 KB gzipped, an
  ninth of the shell) was fetched before the first paint — by a library that has
  nothing to report until the app is running. `src/observability/sentry.ts` is
  now a facade every module imports instead; the real package arrives once
  the page has loaded and the browser is idle, and events raised in the
  meantime are queued rather than dropped. The cost, stated plainly:
  `browserTracingIntegration` no longer sees the initial pageload transaction.

  Two traps on the way, both only visible in the build output:

  1. `import('@sentry/react')` resolves to the whole module namespace, which
     Rollup must keep intact — every integration the package ships became
     reachable and the chunk grew from 151 KB to **494 KB**. Importing
     `observability/sentry-client.ts`, which re-exports exactly four symbols,
     gives Rollup a namespace small enough to shake against.
  2. Rollup then merged the facade _into_ the Sentry chunk, so the static import
     pulled the reporter back onto the critical path — the lazy import bought
     nothing, and `dist/index.html` still listed `sentry-*.js` under
     `modulepreload`. `manualChunks` now assigns the facade its own chunk.

- **Inter is served by the app, and its Latin subset is preloaded.** It was an
  `@import` at the top of `theme/variables.css`, which is the slowest way to
  load a font: the browser has to download and parse that stylesheet before it
  discovers a font is needed at all. Then it was a Google Fonts stylesheet
  linked from `index.html`, which on a phone still cost the login page about
  0.9 s by Lighthouse's count: a host the browser had not connected to, before
  any text could be drawn. The files are in `public/fonts/` now, Google's own
  subsets and unicode ranges, and a visitor's browser asks no font host
  anything.

Google Analytics, Hotjar and Sentry all wait for the page to have loaded and
the browser to be idle (`src/utils/when-loaded.ts`). Started at once, they
were asked for before the login page had drawn its largest element. Google
Analytics and Hotjar also wait for the visitor to say yes to their cookies,
and the banner that asks waits for the visitor's first tap or key: Chrome stops
choosing the largest paint at that moment, so the question can never become
the login page's largest element (`src/utils/first-interaction.ts`).

What remained was mostly Ionic, and this README called that structural: "the
framework registers its components eagerly". It registers only the ones the app
uses. The code of most of the others was in the bundle anyway. `@ionic/react`
imports 91 of Ionic's 96 component modules to wrap them, and `@ionic/core` does
not declare its modules free of side effects, so the bundler kept each one it
could not prove free of them on its own. The wrappers nobody used were dropped
and the components behind them stayed: 37 of the 80 component modules in the
bundle were components the app never renders, from a date picker to a side
menu.

A rule in `vite.config.mts` now says for Ionic what Ionic does not: those modules
have no side effects of their own. The first load went from 437.8 to 369.3 kB
gzipped, as CI measures it, and the Ionic chunk from 245.7 to 177.2. The built
app registers the same 52 elements it did before. Since that is a promise made
on Ionic's behalf, `npm run smoke` asks the built app for every Ionic component
the source renders, so that an upgrade which breaks the promise fails a check
rather than a page.

#### The number is now a budget, not a note in a README

`npm run size` measures what `dist/index.html` actually pulls in — the entry
script, every preloaded chunk, every stylesheet — and fails when it grows past
a ceiling set just above today's figure. It runs on every push and prints the
table onto the run page:

| | Measured | Budget |
| --- | ---: | ---: |
| First load (JS + CSS) | 381.3 kB | 385 kB |
| Largest chunk (Ionic) | 181.0 kB | 185 kB |
| All assets, route chunks included | 485.7 kB | 490 kB |

A budget set to a round number nobody measured gets raised the first time it is
hit. These are set a few percent above the build, so the pull request that adds
a 40 KB dependency is the one that has to justify it.

Those are the figures of 4.22.0, as CI measured them on `main`. Over 4.21.0's,
the first load and the Ionic chunk are 0.1 kB more and all assets 0.3 kB more.
The 0.3 kB is the demo's questions and its row on the dashboard (#356), as that
pull request's run measured; the 0.1 kB came with the updates merged the same
day, Ionic 9.0.14, React Router 7.18.7 and Vite 8.4.0 among them, and how much
each moved was not measured. The table of 4.21.0 was not CI's: its 381.6 and
485.8 kB came from a build with a local `.env`, which sets more of the app's
variables than CI does and comes out about 0.4 kB larger on the same code (#356:
381.6 kB first load there, 381.2 in CI). CI measured 381.2, 180.9 and 485.4 kB
for 4.21.0: its first load was 4.20.0's and all assets 0.4 kB more, not the 0.4
and 0.8 kB more written here then. The release of 4.20.0 changed the table
without a word here: over 4.18.0's, 2.2 kB more first load, 1.7 kB more Ionic
chunk and 2.3 kB more of all assets, across 4.19.0 and 4.20.0, whose updates
include Ionic 9.0.13, supabase-js 2.119.2 and TanStack Query 5.108; how much
each moved was not measured. 4.18.0's first load is
0.3 kB over 4.17.1's and all assets 3.8 kB more: the page that lets an
assistant in and the assistants on the account page, loaded when first
opened, for which the budget for all assets went from 480 to 490. 4.17.1's
figures were 4.17.0's: the fix between the two is on the server and moved none
of them. 4.17.0's first load
was 1.3 kB over 4.16.0's: 1.2 kB is Ionic 9.0.11, in the Ionic chunk, and 0.1 kB
the route to the page that asks. All assets grew 6.0 kB: 2.8 kB is the page to
ask from, loaded when first opened; 2.0 kB is `ai.service` and `http.utils`,
now chunks of their own because two pages import them, with the reading of a
streamed answer and the time a spent limit ends; and 1.2 kB the Ionic update.
That left 1.1 kB under the budget for all assets, and the next pull request
that added a page raised it and said why. 4.16.0's first load and its Ionic
chunk were 4.15.0's to the tenth of a kilobyte, and its assets 0.3 kB more,
one request after an upload to Cloudinary or R2. 4.15.0's first load was
0.5 kB over 4.14.0's, and all of it is the updates of
supabase-js, TanStack Query and Vite: built with the same packages, 4.14.0's
code and 4.15.0's give the same first load, since search lives in the
dashboard's chunk. All assets grew 0.7 kB, 0.2 of them that release's code (the
offer to search by meaning, the type tabs in that search, a floor for each
model) and 0.5 the same updates. 4.14.0's first load was 0.6 kB over 4.13.0's:
0.2 kB for the sign-in page saying that an account is gone, and when some of its
files could not be erased straight away; 0.2 kB for the reload
that brings a tab a deploy left behind onto the new version, and for the update
that waits to be asked; 0.1 kB for telling Google Analytics of every failed
query and mutation, and Sentry of a preview; and the last tenth Ionic 9.0.10,
too little to move the largest chunk's figure. All assets grew 3.4 kB, 1.3 of
them what deleting a file kept in Google Drive asks once Drive's hour is up and
what deleting an account now says, and 0.9 the upload page's measured progress,
its Pause only where an upload can go on, and its sizes asked before a byte is
sent. 4.13.0's first load was
1.0 kB over 4.12.1's: 0.5 kB for Ionic 9.0.9, which is also what the largest
chunk grew by, 0.2 kB for keeping the Google Drive token with its owner, and
0.3 kB for the sign-in page's way back from a forgotten password, with the
first lines that send a reset link opened at the wrong address on to its page.
Its assets grew 4.7 kB, 2.3 of them the page that asks for that link and takes
the new password. 4.12.1's figures were 4.12.0's, whose first load was 0.3 kB over
4.11.3's, for the listener that tells Sentry what the content policy refuses,
which the first chunk carries so that a refusal at startup is not missed.
4.11.3's was 0.1 kB over 4.11.2's, for the sign-in page saying where a
confirmation link went. 4.11.2's figures were 4.11.1's, and 4.11.1's first load was 0.9 kB over 4.11.0's: 0.5 kB
for what Sentry is told about a file and about a failed
query, and 0.4 kB for the updates of October 22, most of it supabase-js,
TanStack Query and zod. 4.11.0's was 1.7 kB over 4.10.4's, for the consent
banner and the answer it keeps, and 4.10.4's was 3.0 kB over the 369.3 above
because the login page is part of it now, so that a new visitor's first screen
does not wait for a request of its own. When the check
was written the three ceilings were 420, 250 and 520 kB, over a first load of
401.0 kB. They have been raised once, for React 19 and Ionic 9, which cost
22.4 kB between them, and lowered once, when the 37 components went.
`scripts/check-bundle-size.js` says where both went.

The public site has one budget, for the one page whose visitors are the least
likely to have anything cached: the page a share link opens, which moved there
from the app
([decision 0014](docs/decisions/0014-the-public-pages-are-a-second-app.md),
step 5). The site's smoke test loads it in a browser and adds up the scripts
and styles that arrived, gzipped the same way: 141.9 kB, under a ceiling of
148, where the app's first load is three times that. 1.0 kB of it is the
page's own. The rest is React and Next.js, which every page of the site
carries, the four that do nothing in a browser included.

#### Lighthouse, on the same run

`npm run lighthouse` audits the built `dist/` with the desktop preset. That is
one page, the shell: it is the only HTML the app's build emits. Current scores:

| | Performance | Accessibility | Best practices | SEO |
| --- | ---: | ---: | ---: | ---: |
| App shell | 99 | 100 | 100 | 100 |

CI asserts accessibility, best practices and SEO at ≥ 95 — near-deterministic
audits of markup and metadata — and performance at ≥ 80, low enough that a busy
runner cannot fail the build on its own and high enough to catch a blocking
script returning to the critical path.

Two static legal pages were audited beside the shell until they became pages of
the public site. They had not started at 100. The first run found body text at
`#999` on white (2.8:1, against the 4.5:1 that text needs), links distinguished
by colour alone, no meta description, and four GitHub links pointing at a
username that does not exist — leftovers of a rename that the earlier link
sweep missed because those two pages were static HTML and nothing else
referenced them. Lighthouse does not audit the site. What it asked of those two
pages about accessibility, the site's smoke test now asks of every page there,
with axe at WCAG 2.1 A and AA.

## 🚀 Deployment

### Vercel (recommended)

1. Install Vercel CLI: `npm install -g vercel`
2. Deploy: `vercel --prod`

That deploys the app and its functions, from the root of the repository. The
public site is a second Vercel project, with `apps/web` as its Root Directory.
Its framework, install command, build command and output directory are stated
in `apps/web/vercel.json`, because a project rooted in a folder that has no
such file is built with the one at the root, and that one is the app's.

Both files also say where the functions run: `fra1`, Frankfurt, where the
database is (Supabase's `eu-central-1`). Vercel's default is `iad1`,
Washington, and from there each query cost about 290 ms, measured as the
difference between a call to `/api/share` that queries once and one that does
not. A fork with its database elsewhere sets the region nearest to it; a
Hobby project may choose one.

## 📱 Mobile app

The iOS project is in `ios/` and the app runs: built with Capacitor 8 against
Xcode 26.6, launched on an iPhone 17 simulator under iOS 26.5.

Four Capacitor plugins do the work that makes it a shell rather than a frame
around a website: the system share sheet for links, a keyboard that resizes the
body instead of the whole WebView, haptic feedback on the one irreversible tap,
and a status bar that follows the theme. The status bar is left **overlaying**
the page — `setOverlaysWebView(false)` is the Android reflex, and on iOS it
insets the WebView and fills the gap with the window background, which is a
black band with no clock in it. Ionic's `--ion-safe-area-top` already keeps
every header clear of it.

<p align="center">
  <img src="docs/screenshots/ios-login.png" alt="The app running on an iPhone 17 simulator: the sign-in card, Sign in with Google, and Just looking? Open a demo account" width="320">
</p>

```bash
npm run build
npx cap sync ios
npx cap open ios     # then Run, or:
npx cap run ios --target "<simulator id from npx cap run ios --list>"
```

**Requirements**: a Mac with Xcode. CocoaPods is *not* needed — Capacitor 8
distributes plugins through Swift Package Manager. Publishing to the App Store
additionally needs an Apple Developer account ($99/year).

### What the shell needed that the browser did not

A Capacitor WebView serves the page from `capacitor://localhost`, and that one
fact broke three things. All three are fixed;
[ADR 0010](docs/decisions/0010-the-native-shell-has-its-own-origin.md) has the
reasoning.

- **Eleven `fetch` calls named their route with a path.** Correct in a browser,
  where the page and the functions share a deployment; a 404 in the shell.
  `apiUrl()` prefixes `VITE_API_ORIGIN` when — and only when — the app is
  running natively, so the web build still calls its own deployment.
- **The API had to be told who is calling.** `capacitor://localhost` (iOS) and
  `https://localhost` (Android) are answered by name, never `*`: these routes
  read bearer tokens and open Stripe sessions. The list said `http://localhost`
  for Android until 2026-09-30, and every `/api` call from that shell failed.
- **A shell's origin is not the app's address.** The demo's seed assets are
  built on the deployment's own URL, never on the caller's `Origin`. A share
  link's address is the public site's and asks no request anything — a link
  made on a phone used to point at the phone.
- **Sign in with Google could not come back to a page.** It leaves through the
  system browser and returns through `com.cloudstorage.app://auth/callback`.

### Two settings that live outside this repository

Email and password sign-in works on the device as built. Google does not until
both of these are in place:

1. **Supabase → Authentication → URL Configuration**: add
   `com.cloudstorage.app://auth/callback` to the redirect allow-list.
2. **Google Cloud console**: add an iOS OAuth client for the bundle id
   `com.cloudstorage.app`.

### If `codesign` refuses the bundle

> `App.app: resource fork, Finder information, or similar detritus not allowed`

This repository lives in an iCloud-synced folder, and the file provider stamps
`com.apple.FinderInfo` on directories it syncs — including the ones
`npx cap run ios` creates under `ios/DerivedData`, which codesign then refuses.
Xcode's own derived-data location is outside the synced tree, so opening the
project and pressing Run works; the CLI's in-project path is what fails. To
stay on the command line, point the build somewhere else:

```bash
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "id=<simulator id>" -derivedDataPath ~/Library/Developer/Xcode/DerivedData/CloudStorage build
```

### Android

`android/` is in the repository and the app runs: built with Capacitor 8 against
JDK 21 and the Android 35 SDK, launched on a Pixel 7 emulator running Android 15.

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

**Requirements**: a JDK 21 and the Android SDK — `brew install openjdk@21` and
`brew install --cask android-commandlinetools`, then `sdkmanager` for
`platform-tools`, `platforms;android-35`, `build-tools;35.0.0`, `emulator` and a
system image. Android Studio is not needed to build or run; it is only an editor.

**Sign-in needed the one native thing iOS already had.** An `intent-filter` in
`AndroidManifest.xml` for `com.cloudstorage.app://auth/callback` — what
`CFBundleURLTypes` does on iOS. Without it Google sign-in leaves the app and
never comes back. Nothing else needed changing: `apiUrl()` had already solved
the relative-`/api` problem for both shells.

<img src="docs/screenshots/android-login.png" alt="The app running on a Pixel 7 emulator: the sign-in card, Sign in with Google, and Just looking? Open a demo account" width="320">

**About the band across the top of that screenshot.** It is not the app. Capacitor
hands the display cutouts to CSS only when the WebView is at version 140 or
newer; below that it insets the WebView itself, deliberately, to work around a
Chromium safe-area bug. The Android 15 emulator image ships WebView **124**, so
it takes the older path. `StatusBar.setOverlaysWebView` cannot override it — that
API is implemented with `SYSTEM_UI_FLAG_*` constants which stopped having any
effect at API 35, and calling it was removed for reading as though it worked.

**Not done**: publication. That needs a Play Console account, and the app is not
for sale. [`docs/store-submission.md`](docs/store-submission.md) is the checklist
for if that changes — what is already done, what each store's privacy form wants,
and the two items that cannot be started without paying.

## 📁 Project Structure

```
cloud-storage-app/
├── src/
│   ├── pages/
│   │   ├── Login.tsx              # Login/Register page
│   │   ├── Dashboard.tsx          # User file list
│   │   ├── Upload.tsx             # File upload page
│   │   └── FileView.tsx           # File view/manage page
│   ├── services/
│   │   ├── auth.service.ts        # Authentication service
│   │   ├── storage.service.ts     # Main file service
│   │   ├── cloudinary.service.ts  # Cloudinary service
│   │   ├── googledrive-auth.service.ts  # Google Drive OAuth
│   │   ├── googledrive-token.ts   # The Drive token, with its owner and its end
│   │   └── googledrive.service.ts # Google Drive service
│   ├── providers/
│   │   ├── storage.provider.ts    # Storage Provider architecture
│   │   └── impl/                  # Provider implementations
│   ├── contexts/
│   │   └── AuthContext.tsx        # Authentication context
│   ├── components/
│   │   ├── PrivateRoute.tsx       # Protected route component
│   │   └── PageViewTracker.tsx    # Analytics page view tracker
│   ├── observability/
│   │   ├── sentry.ts              # Facade — keeps Sentry off the critical path
│   │   └── sentry-client.ts       # Four re-exports, so the chunk stays shakeable
│   ├── hooks/
│   │   └── useAnalytics.ts        # GA4 + Hotjar analytics hook
│   ├── types/
│   │   └── analytics.types.ts     # Analytics event types
│   ├── supabase/
│   │   └── supabase.config.ts     # Supabase configuration
│   ├── App.tsx                    # Main component
│   └── main.tsx                   # Entry point
├── api/                           # Vercel Functions — anything holding a secret
│   ├── account/[action].ts        # delete: erases the caller's account; reconcile: the nightly check of storage
│   ├── ai/[action].ts             # Search by meaning and questions: index a file, embed a query, answer
│   ├── cloudinary/[action].ts     # sign (quota-checked) and delete (ownership-checked)
│   ├── demo/session.ts            # Throwaway account for "Try the demo"
│   ├── dropbox/                   # OAuth exchange, token refresh, disconnect
│   ├── r2/                        # Presigned URLs, quota enforced here
│   ├── share.ts                   # Create, describe, open and revoke share links
│   └── stripe/                    # Checkout, Customer Portal, webhook
├── apps/
│   └── web/                       # The public pages: Next.js, a Vercel project and an origin of its own
├── libs/
│   ├── core/                      # What the app, the site and the functions all use (tiers, plans, upload parts, URL rules)
│   └── server/                    # What only the functions may use (auth, signing, Stripe, erasure)
├── migrations/                    # The whole schema, in order, each re-runnable
├── e2e/                           # Playwright specs
├── capacitor.config.ts            # Capacitor config
├── vite.config.mts                # Vite config (incl. vendor chunk splitting)
├── nx.json                        # Nx: which tasks are cached, and on what
├── .nxignore                      # What is not the app: documentation
└── package.json
```

Anything that needs a secret lives in `api/`. The browser bundle is public — Vite
inlines every `VITE_`-prefixed value the app reads into it — so provider credentials, the
Stripe secret key, the Supabase service-role key and Dropbox refresh tokens are
only ever read server-side.

> **`api/` is full.** Vercel turns every `.ts` file there into its own Serverless
> Function and the Hobby plan allows twelve; `api/demo/session.ts` was the
> twelfth. This is why `api/share.ts` routes three verbs through one file, and
> why the next server-side route has to either share an existing file or wait
> for a plan that allows more. It looked as if it had cost a collector for CSP
> violation reports. It had not: the page sends them to Sentry itself (see
> Security headers above), and no route is needed for that.

## 🔒 Limits and Restrictions

### Application

|                    | Free                                           | Pro ($9/mo)        |
| ------------------ | ---------------------------------------------- | ------------------ |
| Storage            | 500 MB                                         | 5 GB               |
| Providers          | Cloudinary, Supabase Storage, R2, Google Drive | + Dropbox          |
| Provider selection | automatic                                      | manual, per upload |

- **Extra storage**: Google Drive (15 GB free) — auto-connects when limit is reached
- **Max single file size**: 50 MB for a file kept in Supabase Storage, where the
  bucket refuses more (`file_size_limit`, migrations/018), which is also the most
  Supabase's Free plan accepts; 10 MB on Cloudinary's free plan; 150 MB through
  the Dropbox endpoint the app uses. The app asks these before an upload
  (`src/providers/upload-limits.ts`): an image over Cloudinary's goes to R2 or
  Supabase Storage, and a file over what this deployment keeps goes to a connected
  Google Drive, or is offered Drive before anything is sent. Vercel caps a
  function request body at 4.5 MB, which is why R2 uploads are presigned.
- **Names**: up to 255 characters for files and folders, checked before an upload
  and by the database.
- Cancelling Pro drops the limit back to 500 MB. Files already stored stay
  readable; only new uploads are refused until the account is back under quota.
- **Search by meaning**: an account indexes up to 15 files and runs up to 300
  searches a day (UTC); the deployment as a whole, 15 and 5,000, set by
  `AI_INDEX_DAILY_LIMIT` and `AI_EMBED_DAILY_LIMIT`. A file is described once
  per embedding model. Demo accounts can search but are never indexed.
- **Questions to one's files**: 20 an account a day and 80 for the
  deployment (`AI_ASK_DAILY_LIMIT`), every account alike, demo accounts
  included. At the most each call was measured to cost, every limit together
  fits inside Cloudflare's free 10,000 neurons a day, with room for the evals.

### Cloudinary (Free Plan)

- **Storage**: 25 GB
- **Bandwidth**: 25 GB/month
- **Transformations**: 25,000/month

### Supabase (Free Tier)

- **Database**: 500MB
- **Storage**: 1GB (5GB bandwidth)

## 🛠️ Development

```bash
# Linting: the app, the functions and the libraries
npm run lint

# The public site in apps/web has its own: lint, unit tests, dev server, build, smoke test
npm run lint --workspace @cloud-storage/web
npm test --workspace @cloud-storage/web
npm run dev --workspace @cloud-storage/web
npm run build --workspace @cloud-storage/web
npm run smoke --workspace @cloud-storage/web

# Code formatting
npm run format

# Unit tests (Vitest) — both of the app's projects, server and client
npm test

# ...with the coverage report CI prints as two tables
npm run test:coverage

# End-to-end tests (Playwright)
npm run test:e2e

# Type-check src and api, then build
npm run build

# What the browser downloads before first paint, against its budget
npm run size

# Lighthouse against dist/ — the same audit CI asserts on
npm run lighthouse

# Regenerate the demo seed files and the link-preview image
npm run generate:demo-assets

# The same checks through Nx, which repeats only what has changed since it last ran them
npx nx run-many -t lint typecheck test
```

GitHub Actions runs lint, both type-check passes, an audit of production
dependencies, a bundle-size budget, Lighthouse, unit and e2e tests on every
pull request that changes the app. The e2e suite runs against two dev servers: one as deployed, and
one with `VITE_R2_BUCKET_NAME` set, where the resumable-upload spec answers
every `/api/r2/*` call itself, and in three Playwright projects: Desktop
Chrome, the same browser pointed at the R2 server, and Pixel 7 for the specs
whose subject is the phone. `main` is protected:
those checks are required, and changes land through pull requests only.

The repository is an Nx workspace of five projects: the app at its root, the
public site in `apps/web`, the functions in `api/`, and two libraries,
`libs/core` and `libs/server`;
[decision 0014](docs/decisions/0014-the-public-pages-are-a-second-app.md) says
where that is going. Nx does three things here today. It keeps the projects
apart: only the functions may import `libs/server`, lint refuses anything
else, and `libs/boundaries.test.ts` holds the rule to that. The test asks the
real ESLint config about eighteen imports, then reads the import graph of the
code as it stands, which a disable comment cannot edit. It caches `build`,
`lint`, both type-checks and the unit tests, and its cache key includes a
fingerprint of the env files, which git ignores and Vite inlines into the
bundle. And CI asks it what a push touches, and gets two answers. A change to
the site runs the site's steps: its lint, its unit tests, its build, and a
smoke test that asks the built site for its HTML with no script run and then
opens every page in a browser. It does not run the app's end-to-end suite, so
no account is opened in the live database for a sentence on the first page or
in the privacy policy. A change
to the app leaves the site alone, and a change to what both read, `libs/core`
or the lock file, runs both.
Documentation is listed in `.nxignore`, so a push that changes nothing else
skips every step and the required checks still end green. A push to `main`
runs everything regardless.

### What the tests cover, and what they deliberately do not

Two Vitest projects, because the two halves of this app run in different
places: `server` executes the Vercel handlers and the `libs/` helpers under
node, `client` renders the React layer under jsdom. CI prints their coverage
as two tables — a single blended percentage would hide which half a pull
request moved.

The site has a third, `site`, which its own `npm test` runs and the app's does
not: the reader of the two legal documents, and both documents put through it,
so that a construct it does not know fails a test and is not printed on a page.
It also holds the two halves of the page a share link opens: what the site
asks the functions about a link and how long it keeps the answer, and what the
browser does with the address it is handed for the file.

How well search by meaning finds the file a person means is a different kind
of question, and it is answered in Python, in [`evals/`](evals/README.md):
recall, MRR and nDCG over labelled queries in three languages, scored from
vectors kept in the repository so that CI runs it without a key.

That page cannot be tried against the real functions from a laptop or from CI:
`/api/share` answers a browser on the production site's origin and no other.
So the site's smoke test brings a stand-in for them,
`apps/web/scripts/stub-api.mjs`, builds the site to take it for the app, and
presses the button in a real browser. Each thing it claims about the page was
broken once on purpose, to see the test fail. It failed for ten of eleven. The
eleventh, a script handed over as the file's address, it passed while the
browser ran the script, and it was the test that was fixed.

The two badges at the top of this file are those two numbers, and they are
deliberately not averaged into one. The client badge is the lower of the two by
a long way, and it is meant to be. Of the 3,078 statements under `src/`, the
unit tests do not reach 662. The largest share, 295, is in `src/services`, most
of it in the code that talks to Supabase and Dropbox and in what keeps state in
IndexedDB: `supabase.service.ts` and the two Dropbox services hold 132,
`upload-store.ts` and `idb.ts` 69. The pages come next. With the page a share
link opens gone to the site, and the dashboard's dialogs, data and markup gone
to components and hooks of their own, `src/pages` is 730 statements and the
unit tests reach 577 of them. `Upload.tsx` is the largest at 190, with 146
reached, and `FileView.tsx` is next at 162, with 108. Three small pages have no
unit test at all, 27 statements between them: the Dropbox callback, the way on
to the legal pages, and the 404. All of it is named here rather than
hidden behind one average that would sound fine.

The target is not a percentage. It is that everything deciding **access,
money and quota** has a test:

- `authenticateUser` — the gate every handler goes through, and the one thing
  every handler test mocks, so it needs a test of its own.
- `ProviderManager.selectProvider` — which backend a file lands on, and that
  choosing one by hand still cannot walk past the quota.
- The rollback in `storage.service.uploadFile` — the bytes reach the bucket
  before the row exists, so a failed insert has to delete them again. The
  compensating half of a transaction Postgres cannot give us.
- The storage meter — cancelling Pro drops the limit back to 500 MB without
  deleting anything, so the bar stops at full while the number keeps counting.
- Share-link state — `stateOf()` in the browser deliberately re-implements
  `shareUnusableReason()` from `libs/server/src/share.ts` rather than pull `node:crypto`
  into the bundle. Two implementations can drift; each side is tested.

What a page does from end to end is left to Playwright rather than jsdom: `e2e/`
opens a throwaway account per test and drives the real file lifecycle, share
links, quota, folder navigation, search, a multi-file upload and the offline
queue against a live Supabase project. Rendering a page in jsdom proves the
markup exists; it does not prove an upload works. The unit tests that five of
the pages do have are about what a page decides, not what it draws: that a
deletion asks first, that a failed change says so, that a queue keeps going
after one file is refused, and that nothing is offered for sale inside the
native shell.

**One check runs the built bundle rather than the source.** `npm run smoke`
opens `dist/` in a real browser and asks three questions: whether the page
rendered anything at all, whether the service worker keeps to the app, and
whether a collector is told a secret that is in the address. It exists because
nothing else could: `npm run dev` serves unbundled modules, so
`manualChunks` in `vite.config.mts` never executes there, and the Playwright
suite runs against that dev server. A split that put React and react-dom in
different chunks painted a blank page while lint, 621 unit tests, the whole
e2e suite and the bundle budgets stayed green. The service worker is out of
sight the same way. The dev server generates one of its own, which falls back
to the app shell for `/` alone, while the built one answered every navigation
in its scope, `/api/` and file paths included. And analytics start in a
production build and in no other. Started at an OAuth callback, the built app
told Google Analytics the callback's code, and at a returning sign-in it could
tell Sentry the tokens. The smoke test now starts the built app at both, with
made-up values and every collector refused, and reads what leaves
([decision 0015](docs/decisions/0015-collectors-are-told-paths.md)). CI's build
has no collectors configured, so there it says so, and unit tests hold the two
rules instead. Given the address of a deployment, it asks one thing more: that
a chunk that is not there is a 404. A tab opened before a deploy asks for the
chunks the deploy removed, and Vercel used to hand it the app shell instead,
marked immutable for a year. `vite preview` answers that way for any file it
lacks, so against `dist/` the question is not asked.

**Accessibility is asserted on the rendered DOM**, at WCAG 2.1 A and AA, by
`@axe-core/playwright` — on the login page, the dashboard with folders and
files on it, the upload page with a queue, the file view and the plans page.
`eslint-plugin-jsx-a11y` reads the source and Lighthouse audits the built
shell, which behind a login form is an empty page; everything the app actually
is had been checked by neither. The first run found
five rule classes, including a delete button nested inside the button that
opens the file, and a list whose children were not list items.

**One project runs at phone size** (`mobile`, Pixel 7) rather than repeating the
whole suite twice. It carries the checks whose subject is the phone itself:
that nothing scrolls sideways, that the primary action answers a tap rather than
only a mouse, and that the layout at that width is as accessible as the wide
one. The app is sold as a PWA and shipped through Capacitor, and CI used to
measure one browser at one size.

## 🔍 Postmortem: the `anon` key that was named `SUPABASE_SERVICE_ROLE_KEY`

Worth writing down, because no test in this repository could have caught it —
the bug was not in the code at all.

**The symptom.** Right after billing went live in production, `Upgrade to Pro`
answered with `500` and a message the handler itself raises:

```
No profile row for user 4a242a2f-... — has migrations/001_add_profiles_and_billing.sql been run?
```

The migration had been run. The row was there — a direct query against the
database returned it, `stripe_customer_id` and all.

**The cause.** Every serverless function builds its Supabase client in
`libs/server/src/auth.ts` from `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The project
URL was correct. The key was not: decoding the JWT payload showed
`"role": "anon"`. An anon key had been stored under the service-role name, in
all three Vercel environments, 221 days earlier.

A service-role key bypasses RLS; an anon key does not. `profiles` allows
`SELECT` only on `auth.uid() = id`, and a server-side client carries no user
session — so it matched zero rows. Postgres was not broken and RLS was not
misconfigured. The server was simply asking as a stranger.

**Why it stayed hidden for so long.** Until v3 the production branch had no
`api/` directory, so none of this code ever ran there. It also survived a
signed-webhook check that returned `200`: that probe used an event type the
handler ignores, so it never touched the database. The first request that
actually read a table was the one that failed.

**How to check a key in one line.** The role is in the JWT payload, in plain
sight:

```bash
# prints: anon  — or: service_role
cut -d. -f2 <<< "$SUPABASE_SERVICE_ROLE_KEY" | base64 -d 2>/dev/null | sed 's/.*"role":"\([^"]*\)".*/\1/'
```

**What it changed here.** Two habits, both cheap:

- verify what a secret _is_, not what the variable is called — names are set by
  hand, and a hand can paste the wrong value;
- when a green check is claimed as proof, ask which code path it actually
  exercised. A `200` from a probe that never reached the database proved only
  that the signature matched.

A sibling of the same class had been fixed days earlier: `STRIPE_WEBHOOK_SECRET`
in production held a secret from `stripe listen`, left over from local testing,
while the Stripe account had no registered webhook endpoint at all. Both were
configuration, both were invisible to CI, and both only surfaced when a real
request finally travelled the whole path.

## 🔍 Postmortem: the dependency policy that hid the vulnerabilities it was meant to avoid

`.github/dependabot.yml` ignores major version bumps, and the reasoning was
sound enough to be worth quoting: majors are migrations, not updates, and the
first Dependabot run proposed seven at once — Capacitor 6 to 8, Ionic 8 to 9,
TypeScript 5 to 7, react-router 6 to 7, ESLint 8 to 10 — two of which failed CI
outright. The comment ended with a sentence that turned out to be false:

> Minor and patch still arrive weekly, **which is where security fixes land.**

**The symptom.** `npm audit --omit=dev` reported nine vulnerabilities, four of
them high, against a repository whose checks had been green for months. Twelve
separate `undici` advisories — request smuggling, CRLF injection, response
queue poisoning — reachable through `@vercel/node`, which was pinned at 5.x
while 10.x was current.

**The cause.** The fix was only available in a major, so the ignore rule
suppressed it, and Dependabot opened nothing. Nothing else was watching: CI ran
lint, two type-check passes, unit tests and Playwright, and not one of them has
an opinion about a published advisory. The policy did not fail — it worked
exactly as written, and what it was written to do turned out to include this.

**What it took to clear.** Less than the alert count suggested, because the
count was measuring the wrong thing:

- `@vercel/node` is imported for `VercelRequest` and `VercelResponse` and
  nothing else — Vercel supplies the runtime itself. It belonged in
  `devDependencies` all along, where its transitive tree never reaches
  production. It is not installed at all any more: the two types are
  written out in `libs/server/src/vercel.ts`, and the 60 packages it brought
  went with it, an undici 5 that not even its newest release had left among
  them.
- `ajv` was a direct dependency that no file in this repository imports. It came
  in transitively through `vite-plugin-pwa` and `eslint` regardless.
- `cloudinary` was the one genuine production high, and the only real migration:
  v1 to v2. The app uses `v2.config()` and `v2.uploader.destroy()`, neither of
  which changed.

Production dependencies went from nine vulnerabilities (four high) to three
(one low, two moderate, none high). The two that remained were `react-router`,
which needs the v7 migration, and a pinned `esbuild` — both known, neither
hidden.

The `esbuild` one turned out not to be a production dependency at all. It had
been pinned into `dependencies` to fix a Vercel build that a hand-pinned
`@esbuild/darwin-arm64` had broken — the remedy for which was to stop declaring
the binary, not to declare the compiler. No file imports it, and Vite resolves
its own nested copy regardless. Dropping the declaration took production
dependencies from 106 to 100 and the report to **0 critical, 0 high, 2 moderate,
0 low**, which is the same lesson one layer down: an advisory count is only as
honest as the boundary it is counted against.

**What changed.** One CI step, which is the part that matters more than the
upgrades:

```yaml
- name: Audit production dependencies
  run: npm run audit:prod
```

The step ran `npm audit --omit=dev --audit-level=high` directly until v4.2.0,
when a registry outage failed it twice in a day and the command moved into
[`scripts/audit-production.mjs`](scripts/audit-production.mjs) — which tells a
verdict from an unreachable endpoint. `--omit=dev` is load-bearing and unchanged
in either form. A vulnerability in a build tool is not a vulnerability in what
the browser downloads, and a step that fails over one trains people to skip
reading it. The ignore rule stays — it was right about churn — but it is no
longer the only thing standing between an advisory and this repository.

**The overrides in `package.json`, and when each comes out.** JSON holds no
comment, so here:

- `@babel/plugin-transform-runtime` at `^7.29.0` keeps the React plugin's
  optional chain on Babel 7, beside `workbox-build`, which pins `@babel/core@7`
  (4.4.0). Out when `workbox-build` takes Babel 8.
- `undici` under `nx` at `^7.29.1`: `nx` 23.3.0 pins undici at exactly 7.29.0,
  which carries a high advisory, and no 23.x release moves it. Out when `nx`
  ships a later undici of its own.
- `uuid` under `xcode` at `^11.1.1`: `@capacitor/cli` reaches uuid 7 through
  `xcode` 3.0.1, and the fix is in 11. `xcode` calls only `uuid.v4()`, and with
  11 it still parses the iOS project. Out when either of the two moves on.

The habit this adds to the [first postmortem](#-postmortem-the-anon-key-that-was-named-supabase_service_role_key)'s
two: a policy that suppresses noise needs something else watching for what it
suppresses, or the silence it produces is indistinguishable from safety.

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
[Limits](#-limits-and-restrictions) for what happens to files already stored.
When a cancellation takes effect is a setting of the portal, which lives in
Stripe and not in this repository.

> **The public demo runs on Stripe test keys.** Real cards are declined; use
> `4242 4242 4242 4242` with any future expiry and any CVC. Nothing is charged.

### Not built (and not promised)

Earlier versions of this README advertised OneDrive, AWS S3, team collaboration
and white-labelling as "coming soon". None of that exists, and none of it is
planned — the list is gone rather than left to age.

## 🤝 Contributing

We welcome contributions! Please follow these steps:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'feat: add amazing feature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

Code style is enforced automatically — ESLint and Prettier run on staged files through a pre-commit hook, so there is nothing to configure by hand. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`).

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🤝 Support

- 💬 **Issues**: [GitHub Issues](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/issues)

## 📄 Legal

- **[Privacy Policy](https://cloud-storage-web-xi.vercel.app/privacy)** - How we handle your data
- **[Terms of Service](https://cloud-storage-web-xi.vercel.app/terms)** - Rules and guidelines

Both are pages of the public site, built from
[`apps/web/content/`](apps/web/content). That folder holds the only copy of
either: the app links to the pages and renders neither.

## 🌟 Star History

If you find this project useful, please give it a ⭐ on GitHub!

---

**Created with ❤️ by Aleksandr Paleev**

**Stack**: Ionic + React + Next.js + TypeScript + Nx + Supabase + Cloudinary + Stripe + Vercel
