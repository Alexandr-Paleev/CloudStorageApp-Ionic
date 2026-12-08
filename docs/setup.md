# Setting it up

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
   ([ADR 0020](decisions/0020-agents-read-the-files-through-mcp.md)).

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
> rows. See the [postmortem](postmortems.md#-postmortem-the-anon-key-that-was-named-supabase_service_role_key)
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
