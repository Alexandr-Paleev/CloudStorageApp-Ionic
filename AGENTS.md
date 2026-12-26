# AGENTS.md — CloudStorageApp-Ionic

## Rules for agents (read first)

They hold for every agent working here (Claude Code, Codex). The owner's personal preferences live outside the repository.

- **Git is the owner's.** Edit files and stop there: no commit, push, merge, tag, switch, rebase, stash or reset, and no `gh pr create/edit/merge/comment` or `gh release create`. Hand over one block of commands per PR, only the one that can run now: `git switch main && git pull --ff-only`, the branch, the commit, the push, `gh pr create --body-file <file>`. No `Co-Authored-By` trailers. Run `npm ci` as `HUSKY=0 npm ci`: its `prepare` script otherwise writes git config.
- **When to ask.** Do not narrow a task with a question: cover the variants and say where they differ. Ask only when the options exclude each other and the wrong one would make the work useless. Before the first edit, say in a sentence or two what you will do and what it costs: an announcement the owner can cancel, not a question, and as strict as the change is hard to undo. Wait for an explicit yes before anything that changes the production database, deletes data, deploys or writes to an outside service (Stripe, Supabase, Vercel).
- **Change only what the task needs.** No drive-by refactors, renames, reformatting or new dependencies (a new one needs a yes; `npm run size` holds the budgets). Remove what your change left unused. Comments must stay true: fix the ones your change makes wrong, leave the rest.
- **Do not touch unless asked:** an applied migration (write the next number instead); `ios/` and `android/` beyond what `npx cap` writes; `.env*`; `package-lock.json` by hand; `apps/web/content/*.md`; released sections of `CHANGELOG.md`. Never print a secret's value, only its name.
- **Done means checked.** Before saying done: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`; the site's own scripts for a change under `apps/web`; `uv run pytest` in `evals/` for a change there; `npm run test:e2e`, `npm run size` and `npm run smoke` when the change can move them; `gitleaks dir` over the changed files. A fix comes with a test that fails on `main` without it. Quote failures; never write "works" without the output that shows it.
- **CI decides the merge.** `main` requires two checks, `check` and `e2e` in `ci.yml` (on GitHub "Lint, types, unit tests" and "Playwright"), and every conversation resolved. `evals` in `ci.yml` runs on every push to a branch, and `codeql` and `gitleaks` in `security.yml` run on pull requests, pushes to `main` and every Monday; none of the three is required: a red one leaves the merge button on, so read them yourself. A CodeQL comment is a conversation, so it blocks the merge until resolved; the usual causes here are removing tags with a regex (parse through the DOM) and a host regex without anchors (compare `URL.hostname`). gitleaks scans the branch's whole history: a random-looking literal next to the word token or key, even in a test, fails it, and only rewriting that commit clears it.

## Project overview

Freemium SaaS Cloud Storage App built with Ionic + React + TypeScript. The current
version is whatever `package.json` says — it moves most days, so it is not repeated here.
Multi-provider file storage: Supabase Storage, Cloudinary, Cloudflare R2, Google Drive, Dropbox (Pro).
Stripe billing with Free (500MB) and Pro ($9/mo, 5GB) tiers. Deployed on Vercel as a PWA.

## Tech stack

- **Framework:** Ionic React 9 + React 19 + TypeScript 5.9
- **Auth & DB:** Supabase (auth + Postgres)
- **Storage providers:** Supabase Storage, Cloudinary, Cloudflare R2, Google Drive, Dropbox (Pro)
- **Billing:** Stripe (subscriptions, Checkout, Customer Portal)
- **State management:** TanStack Query v5
- **Build:** Vite 8 (Rolldown) + vite-plugin-pwa
- **Analytics:** Google Analytics 4 (react-ga4) + Hotjar
- **Error tracking:** Sentry
- **Deployment:** Vercel (with serverless functions in /api)
- **Mobile:** Capacitor 8 — `ios/` and `android/` are both in the repo; iOS runs on an iPhone 17 simulator (iOS 26.5), Android on a Pixel 7 emulator (Android 15)

## Commands

- `npm run dev` — start dev server
- `npm run build` — type-check (tsconfig.build.json + tsconfig.api.json) + vite build
- `npm run lint` — ESLint 9, flat config in `eslint.config.mjs`; covers the app, `api/` and `libs/`, not `apps/`
- `npm run <dev|build|lint|test|smoke> --workspace @cloud-storage/web` — the public site in `apps/web` (Next.js 16)
- `npm run typecheck` — types for the tests and e2e, which `npm run build` does not read
- `npm run format` — Prettier (2 spaces, src/**/*.{ts,tsx,json,css,scss})
- `npm test` / `npm run test:coverage` — Vitest (the app's two projects, node and jsdom; the site's third, `site`, runs from its own `npm test`)
- `npm run test:e2e` — Playwright (projects: chromium, mobile, chromium-r2)
- `npm run size` — bundle budgets; `npm run smoke` — the built bundle actually boots
- `npm run audit:prod` — production-dependency audit that survives a registry outage

## Project structure

```
src/
├── analytics/       # Consent, and the collectors it lets start (GA4, Hotjar) — see ADR 0015
├── components/      # Shared components (PrivateRoute, PageViewTracker, UpgradeBanner, ProviderSelector)
├── contexts/        # React contexts
├── hooks/           # Custom hooks (useAnalytics for GA4, useProfile for billing)
├── native/          # Capacitor-only code (deep links for OAuth in the shell)
├── observability/   # Sentry bootstrap (loads when idle)
├── pages/           # Route pages (Dashboard, Login, PasswordReset, Upload, FileView, Ask,
│                    # Account, Pricing, SubscriptionSuccess, DropboxCallback, Legal, NotFound,
│                    # OAuthConsent)
├── providers/       # Storage provider abstraction layer
│   └── impl/        # CloudinaryProvider, R2Provider, GoogleDriveProvider, SupabaseStorageProvider, DropboxProvider
├── schemas/         # Zod schemas (file metadata)
├── services/        # API service layers: auth, account, billing, share, ai, one per provider, uploads
├── supabase/        # Supabase client config
├── theme/           # CSS variables and global styles
├── types/           # TypeScript type definitions (billing.types.ts, analytics.types.ts)
├── utils/           # Utilities (retry, thumbnail, apiUrl for the native origin)
└── env.ts           # Environment variables (Zod-validated)

apps/web/            # The public site: Next.js (App Router), an npm workspace, its own
                     # Vercel project and origin. Holds no secrets. See ADR 0014

libs/                # Shared code, unit-tested next to the source — see ADR 0014
├── core/src/        # What more than one side uses (tiers, plans, origins, share-link,
│                    # format, multipart, safe-url, ai, stored-path and the rest).
│                    # A module joins when a second side needs it
├── server/src/      # What only api/ may use (auth, cors, quota, share, rate-limit,
│                    # account-erase, erase-providers and the rest)
└── boundaries.test.ts  # Holds the lint rule between the projects to its job

api/                 # Vercel serverless functions
├── account/         # [action].ts — delete the caller's account; reconcile, the nightly check of storage
├── ai/              # [action].ts — index a file, embed a search query, answer a question,
│                    # name the index's model, and /mcp's tools (ADR 0020), in one function
├── cloudinary/      # [action].ts — sign and delete in one function
├── demo/            # session.ts — opens a demo account; sweeps expired ones on the way
├── dropbox/         # callback, token, disconnect (code is complete, no app configured)
├── r2/              # [action].ts — presign, multipart and delete in one function
├── stripe/          # create-checkout, create-portal, webhook
└── share.ts         # create, open and revoke share links
                     # 12 of Vercel's 12 Hobby functions are used: a new route has to
                     # join an existing one as an action — see ADR 0008

e2e/                 # Playwright specs, one account per test (fixtures.ts)
migrations/          # Numbered SQL, applied in order
docs/decisions/      # ADRs — read these before changing a decision they cover
```

## Key patterns

- **Storage provider pattern:** Abstract `StorageProvider` interface in `providers/storage.provider.ts`, concrete implementations in `providers/impl/`. Routes images to Cloudinary, files to R2/Supabase. Pro users can manually select a provider via `preferredProvider`.
- **Billing:** Stripe Checkout for upgrades, Customer Portal for management. Webhook updates `profiles` table. `useProfile()` hook provides tier/limits to components. The limits are what the webhook writes to `profiles` from `TIER_LIMITS` (`libs/core/src/tiers.ts`).
- **Environment config:** All env vars validated via Zod in `src/env.ts`. Analytics vars (GA4, Hotjar) are optional.
- **Error handling:** every failed query and mutation reaches GA4 through the `onError` of both caches in `src/query-client.ts`. Sentry for crash reporting.
- **A function reads its request through `libs/server/src/route.ts`:** an action is picked with `pickAction` (own keys only: `constructor` is on every object) and fields come off `bodyOf(req)` (a POST without JSON has `undefined` for a body). A request that cannot be one is a 400, never a TypeError's 500.
- **Analytics safety:** All GA4 calls wrapped in `safeAnalyticsCall()` to prevent ad-blocker crashes. GA4 and Hotjar start only in a production build, and only after the visitor says yes (`src/analytics/consent.ts`, `ConsentBanner`).
- **Pre-commit:** Husky + lint-staged runs ESLint --fix and Prettier on staged .ts/.tsx files.
- **The native shell has its own origin:** a Capacitor WebView serves the page from `capacitor://localhost`, so every call to a function goes through `apiUrl()` (`src/utils/api.utils.ts`) and `VITE_API_ORIGIN` rather than a bare `/api/...` path. See ADR 0010.
- **Five Nx projects, kept apart by lint:** the app (root), the site (`apps/web`), `api/`, `libs/core`, `libs/server`. `src/` and `apps/web` import core by name (`@cloud-storage/core/<module>`, from `tsconfig.base.json`) and must not import `libs/server` at all. `api/` and `libs/server` import the libraries by **relative path, never by name**: Vercel's builder builds a named import without an error and the function then fails to load. `eslint.config.mjs` draws the Nx graph itself, because the boundary rule silently checks nothing without one.
- **CI has two pipelines in one job:** `scripts/ci-affected.mjs` sets `AFFECTED_APP` and `AFFECTED_WEB`. A change under `apps/web` must not run the app's e2e (30 accounts in the live database). The root project's Nx inputs name `api/` and `libs/` explicitly: `{workspaceRoot}/**/*` would mark it touched by every file, and a negative pattern does not undo that.
- **The site has its own `apps/web/vercel.json`, and needs it:** without one, Vercel built the site with the root `vercel.json`, which is the app's (`framework: vite`, `outputDirectory: dist`), and the first deployment failed after a successful `next build`. Anything about how the site is built on Vercel goes in that file, not in the dashboard.
- **The functions run in `fra1`, beside the database:** both `vercel.json` files say `"regions": ["fra1"]` (a Hobby project may choose one region). The database is in Supabase's `eu-central-1`, Frankfurt; from Vercel's default `iad1` each query cost about 290 ms, from `fra1` about 66 ms (measured 30.10.2026, #236). A fork with its database elsewhere moves the region with it.
- **The site must build when installed alone:** Vercel runs `npm install` inside `apps/web`, which installs that workspace only. Anything the site's build needs goes in `apps/web/package.json`, TypeScript included (Next installs the newest one if it finds none).
- **The terms and the privacy policy are pages of the site:** the only copy is `apps/web/content/*.md`, read by `apps/web/lib/markdown.ts`; a test fails on markdown that reader does not know. The app links to `SITE_ORIGIN` (`libs/core/src/origins.ts`), its `/terms` and `/privacy` forward, and `vercel.json` redirects six old addresses there, which `libs/core/src/origins.test.ts` holds to the constant. If the site's domain changes: that constant and those redirects.
- **The site's test files are excluded from `apps/web/tsconfig.json`:** `next build` must not need Vitest. They are type-checked by the root `npm run typecheck`, which CI runs for a site change too.
- **A share link's address is the site's, and nothing asks a request for it:** `shareLinkUrl` in `libs/core/src/share-link.ts`. `/api/share` issues links there; the app has no page for a link. A link at the app's old address, `/s/<token>`, is sent on by a redirect in `vercel.json` and, under the service worker, by the first lines of `src/main.tsx` — before analytics start, because GA4, Hotjar and Sentry are told the page's address and at that address the address is the token. Do not turn that forward into a route or a page. It can go a year after 5в shipped (no link lives longer than 365 days).
- **No collector is told an address that carries a secret (ADR 0015):** Google Analytics and Hotjar read the address themselves, so `src/analytics/collectors.ts` starts them only when the address has no query string and no fragment (asked again on every route change and on `hashchange`); `PageViewTracker` and the Hotjar hook report `pathname` only. Sentry starts at any address and `src/observability/scrub.ts` cuts every address in an event at `?` and `#`, and a stored file's name out of every address and path (what follows the owner's id, so a new provider lays its objects out under `ownerPrefix` or Sentry gets the names). A new route must not keep a secret in its query string, and a return address (Stripe, OAuth) carries only what the app reads. `npm run smoke` asks the built bundle with made-up tokens; CI's build has no collectors, so there only the unit tests hold it.
- **A stored address is handed out only if it is its provider's (`libs/server/src/stored-url.ts`):** `files.download_url` is the browser's writing for Storage, Drive and Dropbox rows, and the constraint on it asks only for http(s). `/api/share` reads the provider from the row as it stands when the link is opened (the owner can rewrite the row after sharing it): Cloudinary's host and the owner's folder, `www.dropbox.com`, `drive.google.com`. R2 and Supabase Storage are signed from the path and their stored address is never used. Anything else is refused. A new provider that stores a delivery URL needs its host there, or its files cannot be shared.
- **A hosted file's size is never the browser's (ADR 0017, migration 020):** the quota trigger counts `files.size`. For Supabase Storage the database reads it from `storage.objects` when the row is written; Cloudinary and R2 rows are written only by `/api/cloudinary/confirm` and `/api/r2/confirm`, which ask the provider (`SERVER_RECORDED` in `libs/core/src/file-rules.ts`, held to 020's policy by its test). A new hosted provider is weighed by one of the two, or its rows are refused, and is listed in `libs/server/src/reconcile-providers.ts`, or its bytes with no row stay forever. Deploy a change to either before the migration that depends on it.
- **The nightly reconciliation removes what no row names (ADR 0018, migration 021):** `/api/account/reconcile`, called by Vercel Cron (`crons` in `vercel.json`, once a day: Hobby allows no more), with `CRON_SECRET`. It only reports until `RECONCILE_APPLY=true`; turning that on deletes from production, and is the owner's yes. Nothing outside `users/` in Cloudinary and R2 is listed, nothing younger than a day is removed, and it removes nothing when most of a provider has no row, or when rows and objects miss each other on the same night, in most of the accounts (ADR 0021): a key that reads no rows (the anon one), or paths read in another shape, would otherwise empty the buckets, and one account must not hold the night for everyone. A Cloudinary asset is matched to its row by namespace as well as public_id, the namespace read from the row's `download_url`, which must stay Cloudinary's `secure_url`: a row whose address names no namespace holds every night (ADR 0021).
- **A signed upload is a claim until it is confirmed (ADR 0021, migration 027):** every route that signs an upload to a hosted provider calls `claimAfterCleaning` (`libs/server/src/upload-claims.ts`) first, and settles the claim when the upload is recorded or refused. The code refuses to sign what it cannot claim, so 027 goes to production before the code. A new hosted provider whose uploads a function signs claims them too, or what it leaves unconfirmed is bounded by nothing.
- **The Storage bucket is held by a trigger, not a policy (ADR 0021, migration 032):** the browser signs its own uploads, and Storage completes an upload sent with a signed token as the service role, so a policy on `storage.objects` is asked only at signing, before there are bytes. `hold_storage_bucket` fires whoever writes: an object with an owner is refused when its account's folder would pass the account's limit, row or no row, or the bucket 800 MB, under the free plan's 1 GB for the whole organization. On a paid plan, raise it in a new migration. What the server writes with the service-role key has no owner and is not held.
- **The share page is the one page of the site rendered on demand:** `apps/web/app/s/[token]`. Its server side asks `/api/share?…&describe` and keeps the answer for a strict minute in memory (`apps/web/lib/share.ts`), never in Next's `fetch` cache: that one keeps a 200 until a newer 200 replaces it, and a revoked link answers 410. The address of the file is asked for from the browser (`apps/web/lib/open-share.ts`); nothing rendered on a server may hold one. No `loading.tsx` beside the page: it would turn the 404 for a missing link into a 200.
- **The site's smoke test builds the site itself, against a stand-in for `/api/share`:** the real one answers a browser on the production site's origin only. `npm run smoke --workspace @cloud-storage/web` builds with `NEXT_PUBLIC_APP_ORIGIN` pointing at `apps/web/scripts/stub-api.mjs` and leaves that build in `.next`. The stand-in is a copy of what `api/share.ts` answers: a change to one is a change to the other.
- **`apps/web/next.config.ts` cannot import `@cloud-storage/core`:** Next resolves a tsconfig's `baseUrl` against `apps/web`, and ours is in `tsconfig.base.json`. The app's address is written there a second time, and `apps/web/next.config.test.ts` holds it to `libs/core/src/origins.ts`.
- **Majors are taken by hand:** `dependabot.yml` ignores them; they arrive on their own branch with before/after measurements. See ADR 0011.
- **CSP lives only in production:** the headers in `vercel.json` are sent by Vercel alone; `npm run dev`, which the e2e run on, sends none, and `libs/server/src/csp.test.ts` checks only what it lists. A new frame, script or font source is checked in Chrome against a build served with those headers, or it breaks first in production (4.0.0–4.7.2 blocked the PDF preview of files on Supabase, R2 and Cloudinary).
- **A new table's grants are written in its migration:** the project's default privileges (`pg_default_acl`, checked 07.12.2026) still give a new table in `public` every right for `anon` and `authenticated`, and only Supabase's `ensure_rls` event trigger, which turns RLS on, keeps it closed. So the migration that creates a table revokes everything on it from `PUBLIC`, `anon` and `authenticated` and grants each role what it needs, `service_role` included, as 017, 022, 026 and 027 do. A new function gets `EXECUTE` for `anon` and `authenticated` the same way, and `REVOKE … FROM PUBLIC` does not take it back: name the roles.
- **Every function pins its `search_path` (009):** `SET search_path = ''`, or a list that ends with `pg_temp`, in its definition or by `ALTER FUNCTION … SET` after it. Unpinned, it resolves names through the caller's path, and a `SECURITY DEFINER` one can be made to run against a shadow with its owner's rights (Supabase's linter: `function_search_path_mutable`). A `CREATE OR REPLACE` that leaves the `SET` out unpins it. `libs/migration-search-path.test.ts` holds this.
- **An assistant's token only reads (ADR 0020, migrations 024 and 025):** Supabase's OAuth server issues an assistant the same JWT as the browser's, plus `client_id`. `authenticate` (`libs/server/src/auth.ts`) refuses such a token unless the route asks for `'agent'`, which only `/mcp` does; a new route checks its token through `authenticate`, never `getUser` alone. A new table or bucket a person may write, or one that holds more than their files, gets 024's restrictive policy too; one an assistant may read gets 025's. To Supabase Auth itself the token would be the person's whole session (it could set their password): 025's Custom Access Token hook gives it a `session_id` Auth has no session for, so Auth refuses it, and `/mcp` asks the database (`assistant_session_alive`) instead of `getUser`. The hook must be on before the OAuth server is.
- **Every AI call is recorded (stage 4, migration 026):** a route that asks a model opens a `Meter` (`meterFor` for the app, `meteredTool` for `/mcp` in `api/ai/[action].ts`) and marks its steps with `step`; a backend reports what its provider said a request cost with `reportUsage` (`libs/server/src/ai-meter.ts`). A new action or backend that skips this is spent and never counted. The rows hold no account, question or file name; keep it so. The day's counters in `ai_usage` do hold the account's id: they are kept ninety days and forgotten with the account (`forget_ai_usage`, migration 028), and a new table that holds an account's id is erased with it too: a `user_id` column references `auth.users` with `ON DELETE CASCADE`, or cascades from a table that does (036; `libs/migration-account-erase.test.ts` holds it).
- **`anon` holds nothing (`012_revoke_inherited_grants.sql`):** whatever runs without a session uses the service-role key on a server, in a function or in a workflow. Before taking any further grant away, list the consumers that run without a session (`keepalive.yml` broke on exactly this).
- **Android's origin is `https://localhost`** (`androidScheme: 'https'`), iOS's is `capacitor://localhost`; both are in `libs/server/src/cors.ts`. A test of that list proves nothing unless it matches what the device sends.

## Style conventions

- 2-space indentation, single quotes, 100 columns: Prettier reads `.prettierrc`
- CSS uses lowercase hex colors (e.g. `#4f46e5`)
- Commits follow conventional commits: `feat:`, `fix:`, `chore:`, `style:`, `refactor:`

## Important notes

- `.env` is gitignored — must be set up manually with Supabase, Cloudinary, R2 keys
- Vercel env vars must use `VITE_` prefix for client-side access
- Server-only Vercel env vars (no `VITE_` prefix) are read in `api/` and `libs/server` alone: Stripe's three, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, Cloudinary's three, R2's four, the AI keys (`ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, Cloudflare's two), `DROPBOX_APP_KEY`, `DEMO_ENABLED`, `SENTRY_DSN`, `CRON_SECRET`, `RECONCILE_APPLY`. Optional limits: `AI_INDEX_DAILY_LIMIT`, `AI_EMBED_DAILY_LIMIT`, `AI_ASK_DAILY_LIMIT`. `grep -rhoE 'process\.env\.[A-Z0-9_]+' api libs/server | sort -u` lists every name read there, Vercel's own and a few `VITE_` fallbacks included.
- Stripe webhook endpoint: `/api/stripe/webhook` — configure in Stripe Dashboard
- A new Supabase project takes every file in `migrations/`, in number order; `001` (`profiles`) is only the first
- Supabase project can pause after inactivity — restore from dashboard if login fails with DNS error
- Releases are cut by hand: close `[Unreleased]` in CHANGELOG.md, bump package.json, tag, publish. Work that ships without this is invisible to anyone reading the repo.
