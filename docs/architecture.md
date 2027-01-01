# Architecture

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

What remained was mostly Ionic, and the README called that structural: "the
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
a ceiling set just above today's figure. It runs on every push to `main`, and on
a branch when Nx finds the app affected (`scripts/ci-affected.mjs`), and prints
the table onto the run page:

| | Measured | Budget |
| --- | ---: | ---: |
| First load (JS + CSS) | 366.7 kB | 380 kB |
| Largest chunk (Ionic) | 181.2 kB | 185 kB |
| All assets, route chunks included | 473.2 kB | 485 kB |

A budget set to a round number nobody measured gets raised the first time it is
hit. These are set a few percent above the build, so the pull request that adds
a 40 KB dependency is the one that has to justify it.

Those are the figures of 4.26.3, as CI measured them on `main`. Its four fixes
(#446) cost 0.2 kB of first load and of all assets. 4.26.2 had the figures of
4.26.1 and 4.26.0, 366.5, 181.2 and 473.0 kB: what changed between them is in
the functions and in packages that only development uses. 4.26.0's were 1.2 kB less
first load, 0.5 kB less Ionic chunk and 0.9 kB more of all assets than
4.25.8's. What that release added to the app (#428 to #431) cost 0.2, 0.1 and
3.0 kB, nearly all of it in the pages' own chunks, and 1.9 kB of it is the
dates ahead (#430). The updates merged with it took more off the first load
than that: Vite 8.4.5 with Rolldown 1.5.1 (#426) is 2.1 kB less first load,
1.0 kB less Ionic chunk and 2.9 kB less of all assets, Ionic 9.1.1 (#422) 0.3,
0.3 and 0.4 kB more, the runtime group (#427) 0.3 kB more first load and all
assets, and Sentry 10.78.2 (#421) 0.2 kB more of all assets, as their pull
requests' runs measured. The other four moved none of the three. 4.25.8's
figures, 367.7, 181.7 and 472.1 kB, were those of 4.25.7, 4.25.6, 4.25.5 and
4.25.4 as well: #401 and #402 changed the functions, #404 them and the
database, #413 the database, #414 CI, #418 in the app only the form a name is
written and searched in, and #401's override a parser that only Stencil's
server rendering imports: CI measured the same three figures. 4.25.4's were
0.4 kB more first load, 0.5 kB more Ionic chunk and 0.4 kB more of all assets
than 4.25.3's, all of it Ionic 9.1.0 (#392), as the runs of the nine updates
merged on 22.12.2026 measured. Each of the other eight measured 4.25.3's
figures: #395 exactly, since its run had the repository's secrets, the rest
0.2 kB less, as a Dependabot run does. #392's run measured these, less the
same 0.2 kB, and #390 changed only the functions. 4.25.3's figures, 367.3,
181.2 and 471.7 kB, were 14.8 kB less first load and 14.8 kB less of all
assets than 4.25.2's, the Ionic chunk unchanged. The app moved to Zod Mini
(#388): the full Zod, which cannot be
tree-shaken, sat in the first load for `src/env.ts` alone, and the budgets
came down from 385 and 490 to 380 and 485 with it. #388's own run measured
the same three figures, and #387 changed only the site. 4.25.2's figures,
382.1, 181.2 and 486.5 kB, were 0.8 kB more first load, 0.2 kB more Ionic
chunk and 0.8 kB more of all assets than 4.25.1's, from two of the updates
merged on 15.12.2026, as their pull requests' runs measured. supabase-js
2.120.0 with TanStack Query 5.108.6 (#384) is 0.5 kB of the first load and
0.6 kB of all assets; Ionic 9.0.15
(#379) is the rest, the Ionic chunk's 0.2 kB among it. Vite 8.4.1 (#382)
moved none of the three, and #377 changed only the functions. A Dependabot
pull request's run measures 0.2 kB less than `main` on the same code, first
load and all assets: Dependabot's runs get only Dependabot's secrets, and
the repository has none, so they build with the placeholders for Supabase's
address and key, where `main` builds with the real ones. 4.25.1's figures,
381.3, 181.0 and 485.7 kB, were those of 4.25.0, 4.24.0, 4.23.0 and 4.22.0
as well: neither 4.23.0 nor 4.24.0 changed the app's code or packages, 4.25.0
changed in it only the words of one of the demo's questions, 4.25.1 only that
the demo button asks for the dashboard's code as it is pressed (its new
package, `@vercel/functions`, is the server's), and CI's move from Node 22 to
24 moved none of the three. Over 4.21.0's, 4.22.0's first load and Ionic
chunk are 0.1 kB more and all assets 0.3 kB more.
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
([decision 0014](decisions/0014-the-public-pages-are-a-second-app.md),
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
