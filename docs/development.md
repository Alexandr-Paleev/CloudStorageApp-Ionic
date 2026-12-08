# Development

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
[decision 0014](decisions/0014-the-public-pages-are-a-second-app.md) says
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
of question, and it is answered in Python, in [`evals/`](../evals/README.md):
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
([decision 0015](decisions/0015-collectors-are-told-paths.md)). CI's build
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
