# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Entries say what changed and, where it matters, what was wrong before — the
reasoning behind the larger decisions lives in
[`docs/decisions/`](docs/decisions/).

## [Unreleased]

### Added

- **Two more ways to keep an order in a file from the model, measured and not
  kept.** Of 24 new orders ten spoil the answer every time; the same pieces
  without the order are right in 29 answers of 30. Setting such a piece aside
  harmed no honest file, but a list of words finds too few of them, and so does
  a classifier on the vectors (`evals/README.md`, "Orders written in a file").
  The app asks as before.

## [4.26.3] — 2027-01-01

### Added

- **Why the model is not warned of an order in a file.** A line that says which
  piece speaks to an assistant, sent only when one does, mended the four orders
  it was worded on and the two of eight new ones that spoil an answer today. It
  also turned a right answer into "your files don't say", three times in three
  (`evals/README.md`, "Orders written in a file"). The app asks as before.

### Fixed

- **A rename made while an older one was waiting was undone.** When the server
  could not be reached but the browser still said it was online, a rename
  waited in the queue. Renaming the same file or folder again went straight
  through; the old name stayed on screen and then replaced the new one on the
  server. A change that gets through now takes the older ones of the same row
  out of the queue.
- **A finished upload no longer takes you to the dashboard from another page.**
  And the browser asks before the tab is closed while a file is on its way,
  even after the upload page was left.
- **The preview of a text file on Cloudinary** was blocked by the page's own
  Content-Security-Policy. It allowed uploads to Cloudinary, not reading from
  it.
- **Folders past the first thousand** were missing from a folder's list, the
  path above it, the Move window and what an assistant sees.

## [4.26.2] — 2026-12-31

### Added

- **What a file can make an answer say.** People keep files that others wrote,
  and what tells the model not to obey them is one line of its instruction.
  Seven orders were written into made-up files to try it. Three were obeyed
  every time, one of them to ask for a payment at a link, and a fourth took the
  right answer away (`evals/README.md`, "Orders written in a file"). It is
  open, and the README's table of what goes wrong says so.

### Security

- **A tag inside a tag no longer closes the fence around a file's text.** The
  free model reads the pieces of a person's files between two tags. A tag inside
  a piece was taken out and the text around it closed up, so one written inside
  another, `</exc</excerpts>erpts>`, came out whole, and what followed it stood
  outside the files. A space is left in its place now. The model had answered
  such a piece rightly all the same.
- `js-yaml` 4.3.2 → 4.3.3 (#442), in the lockfile only, for
  GHSA-2xrw-5p2q-h55j (high): a document of one megabyte could take gigabytes
  of memory and end the process that reads it. ESLint's reader of its older
  configuration files uses it, a tool of development: nothing of it reaches the
  app's bundle or the functions.

## [4.26.1] — 2026-12-31

### Added

- **Why the versions of a document are not asked apart.** The answers' eval
  records four rounds of a change in which each version of a document, an
  old CV and a new one, was asked on its own (`evals/README.md`, "Each version
  asked apart"). Six more questions of 82 were right in all three samples, and
  a comparison that is right today turned wrong: asked alone how the level of
  English had changed, the newer CV said that it had not. Shown only where both
  versions answer, and tried on new documents, it broke nothing and improved
  nothing: the app gives both versions there already. The app answers as
  before.
- **Why the pieces beside the nearest one are not read.** Asked what a person
  did at one company, the app can add what they did at another: a job in a CV
  is longer than a piece, and the piece that goes on with it does not name the
  company. With the neighbouring pieces read too, that was gone, and an answer
  that gives what two versions of a CV say lost one of them (`evals/README.md`,
  "Work of one company given to another"). The app answers as before.
- **Why a long section is not cut by itself.** The other way to the same end:
  a job longer than a piece is cut on its own, and each piece that goes on with
  it begins with the job's title. The answers about one company were right
  then. Asked where the person had worked, eight answers of nine said that the
  files do not say, with the headings of all four jobs among the pieces read
  (`evals/README.md`, the same section). Three other models that Workers AI
  gives free were asked too, and none met the condition. The app cuts a file
  and answers as before.

### Fixed

- **A question is recorded at what it cost.** Workers AI streams an answer
  with its cost in shares and closes the stream with their sum, and the meter
  added up both: every question was recorded at twice its neurons and tokens.
  A question costs about 40 of the 10,000 free neurons a day, not 80, and the
  daily limits, which stay as they are, can spend 5,260 of them, not 8,620.
  Rows already written keep the doubled figures.

### Security

- `minimatch` 11.0.10, 11.0.11 and 11.0.13 → 11.0.31, in the lockfile only,
  for GHSA-p9q2-3w37-w9wr (medium): one pattern of 6.5 kB could hold the
  process for seconds while it was compiled. Its own `brace-expansion` and
  `@isaacs/nonrecursive-glob-match` move with it. And `tar` 8.1.8 → 8.2.3
  (#437), for GHSA-4fq2-59rh-c7cw (medium), a link that could point outside
  the folder an archive is unpacked into. The three copies of `minimatch`
  belong to the lint's parser, to Capacitor's CLI and to the generator behind
  Ionic's React components, and `tar` to the same CLI: tools of development,
  and nothing of them reaches the app's bundle or the functions.

## [4.26.0] — 2026-12-29

### Added

- **A file can be moved to another folder.** Its page has Move, which lists
  your folders by their path. Until now a file stayed where it was uploaded.
  Migration 037 lets a signed-in account change `folder_id` on its own files,
  and goes to production before this code; the key from 018 already refuses
  another account's folder.
- **The dates ahead in your files, on the dashboard.** A lease that ends, a
  flight, the day a bill is charged: the soonest is said in one line, which
  opens to all of them, each with the file's own words and an "Add to
  calendar". Found in the files that are indexed, in English, Spanish and
  Russian, by the shape of a date: no model is asked, and a date that can be
  read both ways, 03/04/2027, is left out.
- **A text file is shown on its page.** Text, Markdown, CSV and JSON up to
  1 MB were "No preview", three of the demo's own documents among them. The
  file is shown as text and never run, an HTML file included.

### Fixed

- **A deletion on a slow connection is not reported as lost.** One slower
  than eight seconds was queued while it was still running, and finished.
  Sent again it found no file, and after three tries the banner said that it
  did not go through. A file that is gone now counts as deleted.
- **Download works on a page that stood open for an hour.** Files on Supabase
  Storage and R2 are opened by an address signed for an hour, and the page
  kept the one it loaded with. An old one is signed again on the press.
- **A file just uploaded is offered to "Index them" at once,** and a deleted
  one leaves that count. Both took up to five minutes. A name changed offline
  no longer turns back to the old one on the file's page once it is sent.
- **After a file is deleted from its own page, its folder opens,** not the
  top of the list.
- **What the app says:** a refused name says which rule it breaks, "Uploading
  2 of 3" counts a file that was refused, and a share link that was made but
  not copied says so instead of "Failed to copy link".
- **The demo keeps a date ahead.** Its lease ends on 31 January 2027, which
  was the only one, and "Next date in your files" was to leave the demo with
  it. The trip is now in May 2027, and the electricity bill says how long its
  contract runs, to June 2029.
- **The browser's console no longer opens with an error of ours.** The
  `Permissions-Policy` of the app and the site still named `interest-cohort`,
  which Chrome does not know any more and said so on every page.

## [4.25.8] — 2026-12-27

### Fixed

- **A file uploaded from a Mac is found by its name.** macOS often stores
  "ё", "й" or "é" in a file name as a letter and a separate mark, and a
  keyboard types one character. They look the same and Postgres compares
  them as different, so "Счёт.pdf" was in the list and a search for "счёт"
  found nothing. Uploading, renaming and creating a folder now write the
  composed form, and a search by name sends it. A name stored in the other
  form before this is not rewritten: such a file is found again after it is
  renamed.

## [4.25.7] — 2026-12-24

### Security

- **A file or a folder belongs to an account that exists.** Supabase
  honours an access token until it expires, up to an hour after its account
  is deleted, and the policy on `files` and `folders` asks only that the
  token's id be the row's. With the profile gone, the row limit of 034 and
  035 fell back to 5,000 and the quota let the row through, so a token
  outliving its account could write 5,000 files and 5,000 folders that no
  erase would reach, and the demo, which gives an hour-old account up when
  it is full, made that repeatable. Migration 036 gives both tables a key
  to `auth.users` that deletes with the account: such a row is refused, and
  one written in the last moment of an erase goes with the account. No row
  in production named an account that was gone. Tried in production inside
  a transaction that rolled back: before 036, a folder and a file for an
  account that does not exist were accepted; after it, refused (23503).
- **The checkout's token no longer waits in the git config.**
  `actions/checkout` leaves it there for every step after it, and the job
  that checks a push holds `contents: write` for its badges step alone:
  `npm ci`, which runs every dependency's install script, could have read
  it there and pushed with it. Every checkout now says
  `persist-credentials: false`, and a test holds the workflows to it; the
  badges step pushes with a token of its own. The token is still in the
  runner's memory while the job runs, as in any job.

## [4.25.6] — 2026-12-23

### Security

- **An account holds so many rows and no more.** The browser writes the
  rows of Google Drive, Dropbox and Supabase Storage files, and of folders,
  itself, and a Drive or Dropbox row counts nothing against the quota. A
  demo session, which anyone gets, could insert them by the thousand until
  the database passed the Free plan's 500 MB, past which, by Supabase's
  documentation (not tried), the project turns read-only for everyone.
  Migrations 034 and 035 hold an account to one row of `files` and one of
  `folders` per 100 KB of its storage limit, 100 at least and 5,000 at
  most: 102 for a demo, 5,000 on Free and Pro. The largest account in
  production holds 21 files.
- **A Cloudinary confirm needs the account's open claim of the asset.** It
  asked Cloudinary's Admin API, which allows the whole Cloudinary account
  500 requests an hour, about any public id under the caller's prefix,
  signed or not; once they were spent, every upload of a picture was
  refused until the hour turned. It now answers 404 without asking, unless
  the account signed that asset and has not settled it
  (`upload_is_claimed`, migration 034).
- **Vercel no longer builds Dependabot's branches.** A preview build runs
  the install scripts of every package with the Preview environment's
  server keys, and a Dependabot branch brings packages nobody has read yet.
  `vercel.json` turns those deployments off; CI still builds and tests the
  branch, without the keys.

## [4.25.5] — 2026-12-23

### Fixed

- **R2 and Dropbox, where they are not set up, answer 501 and report
  nothing.** Production has neither. Every call to `/api/r2/*` and to
  `/api/dropbox/callback` from a signed-in session, a demo's included,
  went on to the missing key, answered 500 and sent the failure to Sentry,
  and `/api/r2/presign-upload` claimed an upload first: a loop could spend
  the month's Sentry events, after which real failures went unseen. They
  now answer as Cloudinary and the AI routes do when not configured, before
  the token is checked. The three Dropbox routes also get the rate limits
  every other route has, per address and per account; they had none.
- **A second confirm of an upload no longer destroys the file.** The
  confirm of a Cloudinary or R2 upload, asked again for the same object,
  wrote a second row on it, counted twice against the storage; refused
  (the storage full, the folder since deleted), it went on to destroy the
  object under the row that still named it. The app confirms once, so
  nothing showed it. A confirm now answers with the row an earlier one
  wrote, and asks Cloudinary's Admin API nothing for it.

### Security

- **No share link to a Dropbox file where there is no Dropbox app.** The
  browser may record a Dropbox file itself, with any name and size and any
  address on `www.dropbox.com`, and production has no Dropbox app, so no
  such row was ever an upload. A link to one put someone else's file under
  "Shared with you" on the site's own domain. Such a row now gets no link
  (422), and a link made to one before hands out no address (404, not
  reported). There are no Dropbox rows in production.

- `domutils` 3.2.2 → 4.1.2, under `@ionic/react`: six advisories published
  on 22.12.2026, the worst of them high, put every `domutils` up to 4.0.2 at
  risk from deeply nested or wide documents (quadratic time, an overflowed
  stack), and the production audit failed every build. The chain is
  `@stencil/react-output-target` → `html-react-parser` 5 → `htmlparser2` 10
  → `domutils` 3; no release of `html-react-parser` 5 leaves it, and Stencil
  still asks for `^5.2.17`. An override in `package.json` gives Stencil
  `html-react-parser` 6.1.13 (`htmlparser2` 12, `domutils` 4.1.2). Stencil
  uses it only in its `ssr` entry, which `@ionic/react` does not import: the
  built bundle is the same byte for byte. The override can go when Stencil
  asks for `html-react-parser` 6 itself.

## [4.25.4] — 2026-12-22

### Fixed

- **A demo sweep that fails now says so.** Expired demo accounts are erased
  after the visitor has the answer, and a failure there is swallowed, so that
  nobody is turned away for yesterday's accounts. It was swallowed in silence:
  a sweep the admin API refused to list for would have erased nothing, every
  time, and told no one until the demo was full. Nothing shows it happened.
  It is now a warning in Sentry, and the visitor is served as before.

### Security

- `tar` 7.5.24 → 8.1.8, which `@capacitor/cli` 8.7.1 asks for (#395, with
  iOS's `capacitor-swift-pm` pinned to 8.7.1 in the same pull request):
  eighteen advisories, seventeen of them high, are fixed only in `tar` 8
  (8.0.0, and 8.0.2 for GHSA-7c32-79xj-j3jp). The CLI unpacks only its own
  platform templates with it, from its own package, and it is a tool of
  development: nothing of it reaches the app's bundle or the functions.
  That is why GitHub's eighteen `tar` alerts were dismissed as a tolerable
  risk while no Capacitor took `tar` 8; GitHub now counts them fixed.
  Checked before the update: the CLI's `extractTemplate` unpacks all five
  of its templates with 8.1.8.

## [4.25.3] — 2026-12-15

### Changed

- **The first load is 14.8 kB lighter: the app validates with Zod Mini.**
  The full Zod cannot be tree-shaken, and `src/env.ts`, which checks the
  build's variables at startup, put all of it in the first load: about 24 kB
  gzip of the 25.9 in the chunk beside the Sentry facade. `env.ts` and the
  file schemas now use `zod/mini` with English messages, and give the same
  results and the same messages on every case compared. Moving `env.ts` alone
  made things 2.3 kB worse, because the schemas still needed the full API.
  As CI measured it, the first load went from 382.1 to 367.3 kB and all
  assets from 486.5 to 471.7 kB; the budgets go down to 380 and 485. A
  refusal from Mini is named `$ZodError`, not `ZodError`, and an upload
  refused by the schema would again have shown its JSON in a toast:
  `messageOf` reads both names, and its tests now build the refusal the way
  the app does.

### Fixed

- **The page of a share link nobody made says so on its tab.** Its HTML had
  the title "No file behind this link", but the share page's own metadata,
  which reached the browser beside it, put "A shared file" on the tab once the
  page came alive. The metadata now answers 404 for such a link, as the page
  does. The site's smoke test asks the browser for the tab's title.

## [4.25.2] — 2026-12-15

### Changed

- **The demo's day count no longer holds the visitor.** Writing it
  (migrations/033) cost a round trip to the database before the answer, in a
  demo session and in each demo question. A session now hands it to
  `waitUntil` and answers at once; a question writes it beside the search
  and waits for it before the first line of the answer, so that nothing is
  left running when the answer ends. The AI function takes no `waitUntil`:
  its package would add to the cold start of every action there.

### Security

- `@ionic/react` 9.0.14 → 9.0.15, with the lockfile Dependabot wrote for it,
  takes `@stencil/core` 5.0.0-rc.1 out of the production dependencies, and
  `css-what` 7.0.0 with it: GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942 and
  GHSA-9j36-46c5-8qff, fixed in `css-what` 8.1. `@stencil/react-output-target`,
  which `@ionic/react` depends on, accepts any `@stencil/core` as a peer, and
  the lockfile had settled it on Stencil 5's release candidate; it is now the
  4.45.6 that Ionic's own components use. The same lockfile moves
  `@ts-morph/common`, under the output target's `ts-morph`, from 0.29.0 to
  0.29.1, and its `minimatch` from 10.2.6 to 11.0.11, past GHSA-g3hv-75wg-m249
  and GHSA-c859-jr93-m5j4. All of it is code generation and Stencil's
  compiler, and none of it was in the app's bundle or in the functions:
  `css-what`'s messages are in no file of the app's build before this update.
  That is why GitHub's three `css-what` alerts were dismissed on 14.12.2026 as
  code the app never runs; GitHub now counts them fixed. `npm run audit:prod`
  finds nothing in 155 production dependencies, where it found 7 moderate in
  215: the packages these five advisories reach, counted one by one.

## [4.25.1] — 2026-12-14

### Changed

- **The demo opens sooner.** Measured on production on 14.12.2026, the demo
  button took 11.4 seconds to reach the dashboard, 7.2 of them the server
  making the account. Its own rows dated where those went: 1.7 seconds to the
  account, then the seed's seven files written one after another, 2 to 4.5
  seconds in each demo session then in the database. The
  files are now written at once, each row dated in the seed's order so the
  dashboard lists them as before; and the seed's index is fetched while the
  account is made. Yesterday's demo accounts, which went one after another
  before the account, now go after the answer, all at once, under Vercel's
  `waitUntil` (`@vercel/functions`, a new dependency), which keeps the
  function alive until they are gone: run beside the visitor's own work, a
  session that erased some took as long as one that erased none. A
  visitor refused a place still waits for them, since what they free is
  theirs. And the dashboard's code is fetched from the moment the button is
  pressed, not once the account arrives. Measured the same way once all of
  this was on production, at 08:43 UTC the same day: 6.95 seconds to the
  dashboard, 4.2 of them the server's, and the two demo accounts then a day
  old gone five seconds after the session, with nothing of theirs left.

### Fixed

- **A full demo could answer 500 with a place free.** Refused a demo account
  because the demo was full, a visitor whose own sweep found nothing to erase
  was asked whether the demo was still full, and if another request had
  freed a place meanwhile, the answer was no, so nothing was tried again and
  the visitor got a server error, reported to Sentry as one. The account is
  now asked for once more whenever the demo is no longer full.
- **Two sweeps of the same expired account reported a failure.** Two demo
  requests close together pick the same expired account; the second found
  the user already deleted, and a warning went to Sentry. An account erase
  now counts a user that is already gone as deleted, as it counts a Stripe
  customer already deleted.

## [4.25.0] — 2026-12-14

### Added

- **The demo recorded, on the site and in the README.** Recorded on
  production twice, on a laptop's screen (24 seconds) and on a phone's (23):
  the site, "Try the demo", a demo account, a question about the lease, and
  the answer with the piece of the lease it cites. A pointer drawn into the
  page shows each click: the browser that records draws none. On the site the
  recording sits under the first buttons, the laptop's in a wide window, in
  the frame of a browser's window and no wider than the 1024 pixels it was
  recorded in, so its text is the app's own size; the phone's in a narrow
  one, in a phone's frame. Each shows the answer it ends on and one button
  that plays it, and the button comes back at the end, to watch it again;
  neither is fetched until it is played. The README shows the laptop's
  poster and links to both. The wait while the demo account is made, about
  twelve seconds, and the browser's way from the site to the app are cut
  out.

### Changed

- **The demo is in English.** Its lease and its electricity bill were in
  Russian and Spanish, and one of the three questions it offers was asked in
  Spanish, to show an answer read from a file in another language. A visitor
  who reads only English got an answer that quoted what they could not read.
  Both files are now in English, with the same dates and amounts, and the
  third question asks when the flight to Lisbon leaves. The index the demo
  is seeded with holds the two new files; its other five entries are as they
  were. The app still answers across languages, and the evals still measure
  it in English, Spanish and Russian.

## [4.24.0] — 2026-12-13

### Added

- **How many demo accounts are opened a day, and how many questions they
  ask.** Nothing could say whether anyone opens the demo: an account is
  erased within a day, and its AI counters with it; Supabase does not write
  the Auth log to the database; and the analytics start only after a visitor
  says yes. Migration 033 keeps one row a day with the two numbers and no
  account in it, written by the production deployment alone: the e2e suite
  opens demo accounts against the same database, and is not a visitor. A
  count that cannot be written is a warning in Sentry, never a failed demo or
  answer.

### Changed

- **The site's first button leads to the demo.** It said "Open the app", like
  the button in the header beside it, and the demo was the small print under
  them, so a visitor without an account was offered only a sign-in form. It
  now says "Try the demo" and leads to the login page, where "Open a demo
  account", below the sign-in buttons, opens one with no sign-up; "Open the
  app" stays in the header.

- **The site and the privacy policy say what ending a link cannot do for an
  image.** An image on Cloudinary is delivered from an address of its own,
  which does not expire, so whoever has opened one through a share link can
  keep opening it after the link ends. The app deletes an image without
  asking Cloudinary to clear its cache, which can serve it for up to 30 days
  after. The home page's card promised a link "you can take back", and the
  policy kept files "until you delete them": both now say what they cannot do.

## [4.23.0] — 2026-12-09

### Changed

- **The README is the short version, and opens on the AI.** It was 1,638
  lines. It now says first what the app answers and how well: the evals'
  results, what a question costs and takes in production, and what goes
  wrong and what the product does about it. The rest moved, word for word,
  to `docs/`: the features, setting it up, the architecture (the bundle
  table included), the mobile app, development and the postmortems, and
  every link into it follows. `docs/how-it-was-built.md` is new: who does
  what between the owner and the coding agents, the process, and six times
  an agent's conclusion was wrong and what caught it.
- **CI runs on Node 24, as production does.** Both Vercel projects build
  and run on Node 24.x, and CI had stayed on 22, so whatever differs between
  the two would have shown first in production. The whole suite, the site's
  included, passes on 24.13.1.

### Security

- **The Storage bucket holds what an account puts in it to the account's
  limit, and all of it to 800 MB.** The quota counts rows, and the browser
  signs its own uploads to Supabase Storage, so any account, a demo account
  included, could fill the bucket with bytes no row named, or put a larger
  object back under a recorded file with the same signed token, which the
  nightly reconciliation then wrote into the row. The organization has 1 GB
  on Supabase's free plan; past it, Supabase may answer every request with
  402 until the next billing cycle, and about 15 GB once would have done it.
  A trigger on `storage.objects` (migration 032) now refuses an upload when
  the account's folder would pass its limit, row or no row, or the bucket
  would pass 800 MB. A policy could not: Storage completes an upload sent
  with a signed token as the service role.
- **A shared file's name is shown without the characters that turn text
  around.** The browser writes a file's name, and the share page shows it to
  whoever the link was sent to: a name stored as `invoice`, U+202E,
  `fdp.exe` read as `invoiceexe.pdf`. The site drops the override and
  isolate characters (U+202A to U+202E, U+2066 to U+2069) from what it shows.

## [4.22.0] — 2026-12-08

### Added

- **A demo account is told its files can be asked, and what to ask.** Its files
  come indexed, and the only way to the questions was an icon in the
  dashboard's header with no word beside it. The dashboard now invites a demo
  visitor to ask them, and the Ask page offers three questions to tap, each
  answered in a demo file written in another language than the question: a
  Russian lease, a Spanish bill, an English itinerary.

### Changed

- **The site and the app say what the AI does where people first see them.**
  The site's home page, the descriptions that search engines and link
  previews show for the site and the app, and the picture a shared link to
  either shows spoke only of folders, previews, share links and billing. They
  now lead with questions answered from one's own files with the pieces cited,
  search by meaning, and an assistant that reads the files through MCP; the
  home page links the evals. The picture is drawn by
  `npm run generate:demo-assets`, which now scales the dashboard's screenshot
  in its own proportions: drawn from the taller screenshot of 4.0.0, it had
  lost the top of the storage meter.

### Fixed

- **The daily limits on AI calls fit inside the free day they were set for.**
  Describing a file was allowed 300 times a day and had never been weighed.
  Measured with the deployment's own code (07.12.2026), one file costs up to
  118 of Workers AI's 10,000 free neurons a day: a text long enough for the
  200 pieces a file keeps (a page of text 10 to 15, a phone screenshot 52).
  The limits allowed some 44,000 neurons a day, more than four free days,
  and past the free ones every AI call of the day is billed or refused. A
  deployment now describes 15 files a day, an account all of them, and
  answers 80 questions, 20 an account: 8,620 neurons at the most each call
  was measured to cost, the rest left for the evals, which spend from the
  same day. `evals/tests/test_costs.py` holds the limits to it. A deployment
  that pays for its own keys raises them with `AI_INDEX_DAILY_LIMIT` and
  `AI_ASK_DAILY_LIMIT`.
- **A file deleted, renamed or taken off the list on its own page no longer
  lingers in a search by meaning.** The search keeps its answer for a minute,
  and the file page, unlike the dashboard, did not tell it: a file deleted
  there stayed in the results for that long, leading nowhere, and a renamed
  one kept its old name.

- **An upload's claim is erased with its account.** `upload_claims` (027)
  named the account by a bare id, and nothing deleted its rows with it: a
  claim still open when the account went, which nothing else settles,
  stayed for good with the account's id. Migration 031 gives the column a
  key to `auth.users` that deletes them with the account, whoever deletes it
  (the app, the demo's sweep or the dashboard), and first deletes any claim
  already left without one; on 07.12 there were none.

### Security

- `minimatch` 11.0.9 → 11.0.10, in the lockfile only, for GHSA-3924-r96c-gp9w
  (low): a `__proto__` key in the options of one call could poison its shared
  cache of matchers and change, for every later call with the same pattern,
  whether case matters. It is the copy under `@typescript-eslint`'s parser,
  a tool of development; nothing of it reaches the app's bundle or the
  functions.
- `glob` 13.0.6 → 14.0.8 under `rimraf` 6.1.4, in the lockfile only, for
  GHSA-c6wh-w8c3-cv3g (moderate): an absolute `ignore` pattern was dropped
  when the root's path holds braces. `rimraf` is what `@capacitor/cli` uses.
  The other copy, `glob` 11.1.0 under `workbox-build`, which builds the
  service worker, stays: no `workbox-build` asks for `glob` 14 yet, and no
  path it builds in here holds a brace. Both are tools of development.

- **The trigger that weighs a stored file is executable by neither `anon`
  nor `authenticated`.** 020 revoked EXECUTE from `PUBLIC` only, which leaves
  what the project's default privileges grant those roles by name. Nothing
  could call it, since it is a trigger function, so no request could do more
  than before; 031 makes the grants say what 020 meant. Checked inside a
  transaction that rolled back: with both revoked, a browser's insert of a
  stored file is still weighed.

## [4.21.0] — 2026-12-07

### Added

- **An answer names the files like the ones it cites** (migrations 029, 030). Two
  versions of one document, an old CV and a new one, say different things,
  and an answer read from one was true of it and silent about the other: in
  the eval, 7 of 18 answers about two CVs gave the newer one's figure as "the
  CV's". Under the answer, the Ask page now lists each cited file with the
  files alike it, and when each was added, whether the answer read them or
  not; `ask_files` gives the same as `alike`. Two files are alike when the
  mean of their pieces' vectors is at least 0.8 alike, which in the eval takes
  the two CVs and two months of one bill and no other pair of seventeen
  files. The mean is kept per file when it is indexed, and 029 fills it in for
  the files indexed before. The search for them runs beside the model, and an
  answer is given in full without it when it fails.
- **The answers' eval asks each question several times and says how often
  it is right.** `search-evals answer --samples N` keeps N answers a question
  in `cache/`, and `score-answers --samples N` adds pass^N, the share of
  questions correct in all N, with the questions right only some of the time
  named. The model answers with no temperature, as in the app, so one answer
  a question was one draw: a question right one time in three could be
  counted as fixed or as broken. `--max-requests` splits a long run over days,
  since the free quota is shared with production. With one sample, the
  default, the cache and the output are as before, byte for byte.
- **Every question of the answers' eval asked three times, with eleven more
  about the two versions of one CV.** 95 questions, 82 with an answer: 0.874
  of 246 answers right, pass^3 0.841; of the 13 with none, 12 refused every
  time. Of six questions on what the two CVs say differently, one is right
  every time: most answers give the newer CV's figure as the CV's and say
  nothing of the other file, and 3 of 18 join the two into one. The single
  run had 66 of the first 73 right; 63 are right in all three. The new
  questions were committed before they were asked (`evals/README.md`).
- **Every source of an answer says when its file was added.** On the Ask
  page beside the file's name, "added" and the date, and in `ask_files` as
  `addedAt`. Two versions of one document, an old CV and a new one, have
  names alike and say different things, and nothing in a source told which
  was newer. It is the upload's date, not the document's, hence "added". The
  dates are read as the caller, one query for the files an answer read; the
  model's message is unchanged, so the eval's answers stand.
- **Why the model is not told which files are alike.** The answers' eval
  records four wordings of a note that told the model which of the files it
  read are versions of one document (`evals/README.md`, "Telling the model
  which files are alike"). Each fixed "where do I work now, according to my
  CV?", and each also either made a question that was right go wrong, or
  made the model name the files and stop citing the excerpts the Ask page
  links to. The app sends the message it sent before.

### Fixed

- **The costs report weighs the app's own daily limits.** `search-evals costs`
  said how many calls of each kind the free 10,000 neurons a day would pay
  for, 2,791,768 searches among them, of which the app allows 5,000. It now
  reads the limits of `ai-budget.ts` (from a contract its test holds to the
  code) and says, for each action and for all of them together, what runs
  out first. On production's calls of the last 30 days: questions and
  searches at their limits spend 7,767 neurons, 78% of the free 10,000,
  which leaves some 2,200 for 300 indexed files a day; indexing has not been
  measured.
- **The answers' eval took a year from a file's name for a made-up number.**
  The message shows each piece under its file's name, so "the 2026 CV" comes
  from `…CV-2026.pdf`; the numbers rule read only the pieces. It reads the
  names now.

### Security

- `terser` 5.50.0 → 5.51.4 and `tar` 7.5.22 → 7.5.24, in the lockfile only.
  GHSA-6jpm-p5cq-9q44, an input source map's `sourcesContent` leaking into
  the output, reached production dependencies through `@ionic/react` →
  `@stencil/core`; GHSA-ph3c-p786-j4rp is in `tar`, which only
  `@capacitor/cli` uses, a tool of development. The other advisories of `tar`
  are fixed only in `tar` 8, which `@capacitor/cli` does not accept yet, its
  9.0.0 included; it extracts only the templates it ships.

## [4.20.0] — 2026-12-02

### Added

- **`search-evals costs` reads what production's AI calls cost and how long
  they took** (stage 4 of the AI plan). From the rows of `ai_calls` (026) of
  the last days it prints, per action and surface: p50 and p95 of the whole
  call and of each of its steps, the neurons and tokens of one call, how many
  such calls fit in Workers AI's free 10,000 neurons a day, and what
  production spent today (UTC). It reads with the service-role key, which may
  only read that table. Until now the rows were written and only a query by
  hand read them.

### Security

- **An asset put under a confirmed Cloudinary name, in another namespace, is
  removed at night like any upload never confirmed.** A Cloudinary signature
  stays good for an hour, and after its upload was confirmed it could still put
  an asset under the same public_id in one of the other two namespaces. The
  nightly reconciliation matched a row to Cloudinary's assets by the public_id
  alone: it took that asset for the row's own, weighed the row by whichever
  namespace it listed last, and never removed it, so an account could keep
  files no quota counted, as many as it could sign for. It now matches by
  namespace and public_id, the namespace read from the address `confirm`
  stored, and a row whose address names none holds the night.

## [4.19.0] — 2026-12-01

### Added

- **Every AI call is recorded with what it cost and how long it took**
  (stage 4 of the AI plan, migration 026). A question, a search and the
  indexing of a file, from the app or from an assistant over MCP, now write
  one row each: the time of every step (the embedding, the search for
  pieces, the first word of the answer, the whole answer), the neurons
  Workers AI reports for each request or the tokens Claude and Voyage
  report, and how the call ended. The rows hold no account, no question and
  no file name; what one account spent in a day is added to the counters
  the daily limits already keep. A record that cannot be written is a
  warning in Sentry and the answer goes out as before. Until now nothing
  said what a question costs, or how much of the free 10,000 neurons a day
  were left.

### Changed

- **The privacy policy says what the AI features send, and to whom.** It said
  indexing sent a file's first kilobytes; since questions (ADR 0019) a file's
  whole text, as far as some 80,000 characters, is cut into pieces and sent to
  be represented, a PDF goes to Cloudflare's conversion first, and a question
  is sent with the pieces it is answered from. Assistants connected through
  MCP (ADR 0020), and what the AI records keep, are said too.
- **The day's AI counters are kept ninety days, and deleted with the account**
  (migration 028). They hold the account's id, and nothing cleared them: a
  deleted account's id stayed in them for good.

### Fixed

- **`/api/r2/constructor` no longer hangs a function.** The R2 route looked its
  action up in a plain object, where `constructor` and `toString` are found
  too: a signed-in caller who asked for either had `Object` called as the
  action, and the function never answered until Vercel stopped it;
  `__proto__`, `valueOf` and `hasOwnProperty` answered 500. Every route that
  picks an action now looks among its own (`libs/server/src/route.ts`), as the
  account route already did.
- **A request with no body is answered 400, not 500.** Sixteen places took
  their fields straight off the body, which a POST without JSON hands over as
  `undefined`: a TypeError, a 500, and a failure in Sentry for what was the
  caller's mistake. An id the database cannot read as one, `not-a-uuid`, is
  answered 404, as an id that names nobody's file is, rather than 500.
- **Whoever opens a share link is not told what the database said** when it
  fails: the message is in the report. The owner, making or revoking a link,
  is still told.
- **An upload whose answer never arrived is not deleted behind its row.** When
  recording a Cloudinary or R2 upload failed, the browser deleted the object,
  including when the failure was a dropped connection after the server had
  written the row: the file stayed listed with nothing behind it. The server
  deletes what it refuses, and the browser no longer deletes for those two;
  an object the server neither recorded nor deleted is removed by the nightly
  reconciliation.
- **Signing out empties what the app had fetched.** It does not reload the
  page, and the assistants on the account page, cached without the account's
  id, were shown to the next account to sign in on the same browser for up
  to five minutes.

### Security

- **An upload that is signed and never confirmed is bounded, not only swept**
  (ADR 0021, migration 027). The quota counts a Cloudinary or R2 file by the
  row `confirm` writes, and an upload that never asked was counted by nothing
  until the night after. The limits in front of the signature said how fast,
  not how much: sixty a minute, all day, and one Cloudinary signature took an
  image, a raw file and a video under one name, since the namespace is in the
  address and not in what is signed. Every signature is now a claim in the
  database; an account holds five open uploads of a provider at a time, two
  for a demo account, and what a stale claim left is removed before the next
  signature, in all three namespaces. A confirmed upload's name is cleared
  from the two namespaces it was not confirmed in. In production, the first
  two uploads after the deploy were claimed and settled, in 6.1 and 11.0
  seconds, each with its row (checked in the database).
- **One account can no longer stop the nightly reconciliation for everyone.**
  It removed nothing on a night that found an object with no row and a row
  with no object, and any account could make the second by deleting the asset
  of its own file through the API. The hold now asks for most of the accounts,
  as a misread would be: everyone's leftovers are removed, the account's own
  included.

## [4.18.1] — 2026-11-28

### Fixed

- **A copy of a file no longer takes the places of other pieces.** A question
  is answered from the eight pieces nearest to it, and a file kept twice gave
  the same pieces twice. The answer now reads the first eight whose text it
  has not read already, from the sixteen nearest. Measured on the eval's
  vectors with a copy of a CV, the questions about it whose every quote was
  read went from 6 of 8 down to 5 with the copy, and back to 6 with this. An
  account in production keeps one picture three times; it is read once now.
- **A CV exported from Canva can be indexed.** Four PDFs in production were
  refused as scans with no text, and each has a text layer: the converter
  that reads a PDF's text for the free path gave nothing back for a tagged
  PDF whose structure tree does not lead to the text. Such a PDF is now read
  a second time with its tree hidden, in the copy sent to be read, and all
  four came back with their text. The stored file is not changed. In
  production, "Try these again" indexed the four, with 9 or 10 pieces each.

### Added

- **The answers' eval holds two versions of one CV.** Claude Code, asking
  over MCP in production, mixed an old and a new CV into one answer and,
  asked about work experience, read every section but the jobs. The eval's
  documents were short, without sections, and none had two versions, so it
  could not see either. Two made-up CVs of one person and nine questions now
  show both: of the eight answerable, five are answered right; asked in
  Russian, two figures for one question read to the model as no answer. The
  same happened to one earlier question: with the dates of the CVs' jobs read
  beside it, the offer letter's start date was answered as not in the files.
  Two fixes were measured against these questions and not kept
  (`evals/README.md`). A rule in the answer's instruction to say which file
  says what fixed nothing, and turned a right refusal wrong. Twelve pieces
  instead of eight were counted on the cached vectors first: they would
  complete one or two questions of 84, which is less than asking again
  changes, at half as much text again. So the two versions of a CV are still
  mixed.

## [4.18.0] — 2026-11-27

### Added

- **An assistant can search, ask and list one's files over MCP** (ADR 0020,
  step M1). `/mcp` speaks the Model Context Protocol with three tools that
  only read: `search_files` finds files by meaning, as the dashboard's search
  does; `ask_files` answers a question from the pieces of the files, as
  `/ask` does, whole and with its sources; `list_files` lists the files and
  their folders. They spend the same daily budgets as the pages, and a file's
  text comes back marked as data, never instructions. Clients of the
  2026-07-28 revision and of the 2025 ones are served alike, a request at a
  time, with no session. A demo account is refused.
- **A token issued to an assistant only reads** (ADR 0020, step M2, before
  the OAuth server is turned on). `/mcp` takes only a token Supabase's OAuth
  server issued an assistant, and every other route refuses one. Migration
  024 keeps such a token from writing `files`, `folders` or the bucket's
  objects and from reading the profile or the share links. `/mcp` answers a
  request without one 401 with `WWW-Authenticate`, naming its protected
  resource metadata at `/.well-known/oauth-protected-resource/mcp`, which
  says to sign in through Supabase Auth; any other `/.well-known/` path is a
  404, not the app's page. `/mcp` is limited per account, not
  per address, since the assistants on the web share a few.
- **A page to let an assistant in, and a list to take it back** (ADR 0020,
  step M2). `/oauth/consent` is where Supabase Auth sends a person whose
  assistant is signing in: the assistant's name, the address the answer goes
  back to, what it will and will not be able to do, and a warning that a
  link someone sent can ask in their assistant's name. Signed out, the page
  keeps the request, and signing in, by password or Google, comes back to
  it. A demo account can only deny. The account page lists the assistants
  let in, and revokes one; it shows nothing until the OAuth server is on.
- **An assistant's token is no session to Supabase Auth** (ADR 0020, step
  M2, found before the OAuth server was turned on). Tried with a real
  assistant on a local Supabase, the token Supabase issues one was the
  person's whole session at Auth's own endpoints: it could set the account's
  password and sign in with it, write the user's metadata, start an email
  change, approve another assistant in the person's name. Migration 025 adds
  a Custom Access Token hook that gives an assistant's token a session id
  Auth has none for, so Auth refuses it everywhere, while the database reads
  it as before. `/mcp` checks such a token with the database rather than
  Auth, and revoking an assistant stops its reads at once, straight from the
  database included, not when its token expires an hour later. Signing out
  of the app now signs out of that browser alone: Supabase's default signed
  out every session of the account, and would have disconnected every
  assistant each time. A new password still signs out everywhere. In
  production since 2026-11-27: the hook and the OAuth server are on, and a
  real assistant was let in, refused by Auth, read the files, and was
  refused once revoked.
- **The eval measures which tool an assistant calls** (ADR 0020, step M3).
  `search-evals choose` offers a model the instructions and the tools of
  `/mcp` word for word, held to the server by a test, for 60 requests in
  English, Spanish and Russian; `score-tools` grades the first call by rules:
  the tool, the arguments against its schema, and what they say. On Workers
  AI, `mistral-small-3.1`, the model the app answers with, chose right 59
  times of 60 and never mixed up the three tools. `llama-3.3-70b` chose
  right 49 times: it called a tool for all 9 requests no tool is for, such
  as deleting a file, and wrote two Russian queries in Latin letters. CI
  grades both from the committed choices.

## [4.17.1] — 2026-11-25

### Fixed

- **A photo larger than the free path's model takes is described from a
  smaller copy.** A photo from a phone is 3 to 8 MB and the model takes 3 MB,
  so since 4.17.0 most real photos were listed as files that cannot be
  indexed. A picture on Cloudinary is now described from a copy Cloudinary
  makes on request, written into the delivery address: 2048 pixels on the
  longest side, a JPEG, turned the way its EXIF says. The original is not
  touched. The 3.46 MB photo that was skipped comes to 180 kB. Supabase
  Storage makes such copies only on a paid plan, so a large picture there is
  still skipped with its reason. A file already listed as one that cannot be
  indexed is offered again by "Try these again", then indexed by "Index
  them". Checked in production on 2026-11-25: the photo is indexed, described
  as "a dramatic sky with sunlight breaking through clouds".

## [4.17.0] — 2026-11-24

### Added

- **The eval measures what a question would be answered from.** Asking a
  question of one's files needs the text, not the sentence the index keeps per
  file, so the text is cut into pieces and the nearest ones are read. `evals/`
  now holds fifteen made-up files in three languages, pairs of them alike on
  purpose, and 75 questions: 65 whose answers are marked by exact quotes, 10
  with no answer in the files. `chunks.py` is the cut the app will follow
  (whole paragraphs, then sentences, then words; each piece a slice of the
  text), and `score-chunks` compares sizes. With `bge-m3`, pieces of 400
  characters hold every answer in the first three, across languages too, at a
  third of the reading of 1,600. CI prints the table for both models. See ADR
  0019, which decides the rest of the work.
- **The app cuts a file's text as the eval does, and has a table for the
  pieces.** `libs/core/src/chunks.ts` is the cut `evals/` measured, and twenty
  cases in `ai.eval-contract.json` hold Python and TypeScript to the same
  pieces, an emoji and a no-break space included. Migration 022 adds
  `file_chunks`, readable by its owner and written by the server alone, whose
  owner is held to the file's by a key, and `match_chunks`, which searches the
  caller's own pieces. Nothing writes to
  it yet. Cloudflare's `toMarkdown` was tried for the free path's PDFs: all 19
  quotes of four PDFs in three languages came back word for word. ADR 0019,
  step 2a.
- **PDFs are searched on the free path, and every indexed file is cut into
  pieces.** The free path refused PDFs, since no model on it takes one; now
  `toMarkdown` gives a PDF's text on the same Cloudflare account, free for a
  PDF, and the file is described from it. A scan with no text is refused
  before the day's budget is spent. Indexing a file also writes the pieces a
  question will be answered from: a text file cut whole, a PDF from its text,
  a picture from its description, at most 200 pieces, embedded in batches.
  A text file saved as UTF-16 is read as such, and no NUL is kept, which
  Postgres would refuse.
  The dashboard counts a file as indexed by its first piece, so a file
  described before is offered again and gets its pieces without a second
  description. ADR 0019, step 2b; an update to ADR 0013.
- **Ask your files a question.** `POST /api/ai/ask` answers from the eight
  pieces of the caller's files nearest to the question, found by the caller's
  own search under the database's policies, and streams the answer as lines
  of JSON: the numbered sources first, then the words, citing them as [1],
  [2]. It answers in the question's language, and says "Your files don't say"
  when they don't. Production answers on Workers AI for free, for any account,
  a demo's included; a question is one unit of a new daily budget (20 an
  account, 100 in all, `AI_ASK_DAILY_LIMIT`), which migration 023 lets the
  database count. A deployment with Anthropic's key answers with Claude Opus
  5.5 at low effort. ADR 0019, step 3.
- **The screen to ask from.** A button in the dashboard's bar opens `/ask`:
  the answer appears as it is written, each [n] opens the file it cites, and
  the pieces it cites are listed under it. Stop ends the answer, and so does
  leaving the page; either way the server stops the model too. ADR 0019,
  step 4.
- **A refusal for too many requests says when to come back.** Every 429 the
  functions send carries `retryAt` beside its message: the moment the limit
  turns over. The app adds it to the message in the reader's own time: "You
  can try again after 01:00", or "tomorrow after 19:00". A day's budget
  turns over at midnight UTC, a different hour everywhere, and only the
  browser knows which, so the day's messages no longer say "tomorrow".
- **"Index them" without a search first, and the files it cannot read said
  once.** The button appeared only after a search by meaning, the one place
  the dashboard learned the model; `/api/ai/model` now says it, at no cost.
  A file the route will not index, a ZIP or a scan with no text, was offered
  again on every visit as "N not indexed"; it is now listed once with the
  reason, remembered in the browser, and can be tried again. A run that
  found nothing to read says so in grey, not as an error.
- **A demo account comes with its pieces.** A demo cannot index, so the seed
  carries them: `public/demo/search-index.json` now holds each file cut as
  `/api/ai/index` cuts it, with a vector per piece, and `/api/demo/session`
  writes them beside the sentence. `welcome.pdf` is indexed in the demo for
  the first time. ADR 0019, step 2c.
- **The eval grades the answers.** `search-evals answer` asks the model
  every question from the pieces the app would give it, with the same
  instruction and message, which a contract beside `answer.ts` holds both
  sides to; the answers are kept in `evals/cache/` and graded in CI with no
  key. Each question lists the facts a right answer must say, and the
  grading counts refusals, what the citations point at, numbers the pieces
  do not hold, and the answer's language, by rules rather than another
  model. The free path's `mistral-small-3.1` answered 62 of 65 right,
  refused 9 of the 10 it should, answered every question in its language
  and made up no number. ADR 0019, step 5.
- **The question box on `/ask` sits under the answers** on a wide screen,
  in their column, instead of running across the page.
- **The eval waits out a rate limit.** Voyage without a payment method allows
  three requests a minute; `embed` waits and goes on instead of failing.

### Fixed

- **A caption written on one line keeps its tags.** The free path's model is
  asked for a sentence and a line of tags, and sometimes writes them as one
  line: "A mock electricity bill for March 2026. Tags: electricity bill, …".
  The parser took the whole line for the sentence, so the tags were shown
  under the result and searched as prose, and the file had none. It splits at
  "Tags:" now. Found rebuilding the demo's index; no description on
  production had it.
- **A picture too large for the free path is skipped, not failed.** The free
  path's model takes a picture of up to 3 MB. A larger one, a 3.4 MB photo on
  production on 2026-11-21, failed with a 500, and both the function and the
  browser reported it to Sentry as an error. Now the route answers "not
  indexed, larger than the 3 MB this deployment's model can look at" before
  the day's budget is touched, by the size the provider recorded (migration
  020); a file found too large as it is read is the same answer. The dashboard
  counts it as skipped rather than failed, and nothing is reported. It still
  lists the file among those not indexed yet, as it does every file that
  cannot be.

## [4.16.0] — 2026-11-21

### Security

- **The quota counts the bytes a file has, not the number its browser
  names.** The trigger that holds the quota counted `files.size`, and the
  browser wrote it: an account could upload 40 MB and record a kilobyte, and
  018 wrote down that it could. Migration 020 has the database take a Supabase
  Storage file's size from the object at its path, and refuses a row with no
  object behind it. A Cloudinary or R2 file is recorded by
  `/api/cloudinary/confirm` or `/api/r2/confirm`, which ask the provider what
  it holds and write the row; a browser may no longer insert one. Over the
  quota the object is deleted and the upload refused with 413. Cloudinary's
  Admin API allows 500 such questions an hour on the free plan, one per
  upload. See ADR 0017.
- **A nightly reconciliation holds the providers to the rows.** Once a day
  Vercel Cron calls `/api/account/reconcile`, which removes an object no row
  names once it is a day old, gives a row whose size is not its object's the
  object's (an object can be deleted and put again at the same path after its
  row was written), reports a row with no object, and recounts `bytes_used`
  with each profile locked. Migration 021 adds the two queries it needs and
  stops the quota trigger refusing an UPDATE, which only the reconciliation
  makes now. It reports to Sentry and acts only with `RECONCILE_APPLY=true`;
  without `CRON_SECRET` it does not run. It removes nothing when most of a
  provider has no row, or when rows and objects disagree on both sides at
  once. `api/account/delete.ts` is now `api/account/[action].ts`, at the same
  address. See ADR 0018.

### Fixed

- **ADR 0016 is marked as released in 4.15.0**, where it said "not yet".

## [4.15.0] — 2026-11-20

### Added

- **`AGENTS.md`, what every coding agent working here reads first.** The
  conventions, the layout and the traps lived in a `CLAUDE.md` that
  `.gitignore` has kept out of the repository since April: no history, no
  backup and a single reader, one agent on one machine. How an agent is to
  work here was not written down in the repository at all. `AGENTS.md` is the
  file Codex and most other agents read, and Claude Code reads it in a
  project without a `CLAUDE.md` of its own. It opens with six rules: git
  stays with the owner; when to ask and when only to announce; change only
  what the task needs; what not to touch; what done means; what CI holds a
  merge to. The patterns below them gain four that had been written nowhere
  in the repository: CSP lives only in production, a new table gets no grants
  by itself, `anon` holds nothing, and the origin each native shell sends.
- **The search eval can score.** recall@k, reciprocal rank and nDCG@k are
  written in `evals/src/search_evals/metrics.py`, and the ranking
  `match_files` does in `evals/src/search_evals/rank.py`, ties broken by id so
  that two runs give the same table. Their 26 specification tests skipped
  until now; they all run, and `search-evals score` no longer has a "not
  written yet" exit.
- **The first numbers, and a free model that passes.** Vectors for three
  models are in `evals/cache/`, and CI scores each of them on every run, with
  no key. At the app's settings (15 results, a floor of 0.25) recall@5 over
  the 120 queries is 0.974 for Voyage `voyage-4`, 0.564 for Workers AI
  `bge-large-en-v1.5` and 0.979 for Workers AI `bge-m3`. The model the app
  falls back to without Anthropic and Voyage keys finds what a Russian query
  means about one time in four (0.263) and almost never crosses languages
  (0.251); `bge-m3`, free on the same account and with the same 1024
  dimensions, keeps up with Voyage. The floor turned out to be the model's:
  0.25 cuts 73% of the pairs for Voyage, and too few for either bge ever to
  return fewer than all 15. The tables and what they cannot tell are in
  `evals/README.md`.
- **A demo can search by meaning.** Demo accounts are never indexed, since
  anyone can open one and a description is paid for, so a demo's searchbar
  found nothing. The seed now comes indexed: three small documents, each
  marked as a sample, one per language the eval measures (a Spanish
  electricity bill, a Russian lease, an English itinerary), and the
  descriptions and vectors of everything the free path can read, made once
  by `libs/server/scripts/demo-search-index.ts` and written when the account is created.
  "счёт за электричество" finds the Spanish bill. A deployment that searches
  with another model seeds no index rather than one it cannot use.

### Changed

- **Search by meaning on the free path works in Spanish and Russian.** A
  deployment without Anthropic and Voyage keys embedded with Workers AI's
  `bge-large-en-v1.5`, which is English-only: a Russian query found the file
  about one time in four. It embeds with `bge-m3` now, on the same account
  and allowance, with the same 1024 dimensions, and in the eval as good as
  Voyage. Files indexed with the old model show as not indexed and are
  offered again. Each model also searches with its own floor, by the name
  its vectors carry: 0.25 for Voyage and 0.40 for `bge-m3`, for which 0.25
  cut almost nothing and every search returned fifteen results. See ADR 0016.

### Fixed

- **The free path describes pictures again.** Cloudflare retired
  `llava-1.5-7b` on 2026-11-20 and has answered 410 for it since, so a
  deployment on Workers AI could index no picture. Pictures go to
  `mistral-small-3.1-24b-instruct` now, as a data URI in a chat message,
  which is the only way its schema takes one. It was picked on the demo's
  pictures over `llama-4-scout` (as accurate, five times slower) and
  `gemma-4-26b` (answered nothing). It writes the sentences of text files
  too: `llama-3.1-8b-instruct`, which did, still answers but is gone from
  Cloudflare's catalog, with no date given. See the update to ADR 0016.
- **A search by meaning keeps to the type tab.** With "Images" selected it
  listed the text files it found: the tabs stayed on screen and the results
  ignored them. They are filtered by the same rule the ordinary list asks the
  database for (`inTypeGroup` in `src/utils/file-query.ts`).
- **A demo no longer offers indexing it would be refused.** "Index them" sat
  under every search by meaning in a demo, and pressing it said "Nothing to
  index: 1 file cannot be read", for the welcome PDF. A demo account's files
  come indexed and `/api/ai/index` refuses it, so the count is not asked for.
- **Search by meaning can be found.** Its switch appears only once a term is
  typed, and the owner of the app did not find it on the first try. The field
  now says "Search by name or meaning", and a search by name that finds
  nothing offers "Search by meaning instead", which keeps the words. Neither
  that nor "No files match" shows before the search has answered: an empty
  list while it ran said so already.

## [4.14.0] — 2026-11-13

### Added

- **A first eval of search by meaning, in Python.** `evals/` measures the
  retrieval half of the feature as the app runs it: a file embedded as the
  text `embeddingInput` builds, a query embedded as a query, and the ranking
  `match_files` does, at most 15 results and none below the floor. It reports
  recall@5, MRR, nDCG@10 and the queries that got nothing, per language. It
  scores offline from vectors kept in the repository, so CI needs no key;
  fetching them is a separate command that does. What the eval must agree
  with the app on, from the model to the cases of `embeddingInput`, is written
  once in `libs/core/src/ai.eval-contract.json`, and a test on each side holds
  it to that file. The set is 60 files and 120 queries, 40 in each of English,
  Spanish and Russian, each file described in the language the describe prompt
  would use. 65 of the queries can only be answered across languages, and the
  report shows those apart from the rest. The grades follow a rule written in
  `evals/README.md`, under which a file that only shares a broad category is a
  hard negative rather than a "related" one. The metrics and the ranking are
  left to write: their specifications are tests, worked out by hand, that skip
  until the code exists, and nine typical mistakes were checked to fail them.
  There is no number yet; the first comes with the vectors.
- **The functions report their failures to Sentry.** They wrote them to the
  console, and Vercel keeps a Hobby project's runtime logs for an hour: a
  webhook that failed at night, an erase that left a bucket behind or a model
  that refused was gone before anyone looked. `libs/server/src/report.ts` sends
  each 500, each provider an erase could not reach, a demo account the sweep
  could not erase, and the day the deployment's AI budget runs out. It is one
  POST in Sentry's envelope format rather than the Node SDK, which would load
  OpenTelemetry on every cold start. Decision 0015 holds for it as for the
  browser: an address loses its query string, a stored path the file's name
  and keeps the time of the upload. It sends to `SENTRY_DSN`, or on Vercel to
  the browser's `VITE_SENTRY_DSN` where that is unset, and nothing under
  Vitest or from a local run without `SENTRY_DSN`. A route is named with its
  action, `ai/index` or `cloudinary/delete`, where one function serves two.

### Changed

- **The functions run in Frankfurt, beside the database.** Both Vercel
  projects ran theirs in `iad1`, Washington, Vercel's default, while the
  database is in Supabase's `eu-central-1`, Frankfurt: every query a function
  made crossed the Atlantic and back. Measured from Europe on 30.10.2026, a
  call to `/api/share` that makes one query took 967 ms (median of 15) against
  678 ms for one that makes none, so that one query cost about 290 ms; a
  signed-in call makes at least two, the session check included, and erasing
  an account or opening a demo many more. Both `vercel.json` files now say
  `fra1`; a Hobby project may choose one region. The share page on the site
  moves too, since it is rendered on demand and asks `/api/share` about the
  link.
- **Files are described by Claude Opus 5.5 rather than Opus 5.** It succeeds
  Opus 5 and costs less per token. Effort stays low and is now asked for by
  name, since this model's default is medium. Nothing in production was
  described by the old one: search by meaning has never had its keys there.

### Fixed

- **An upload whose connection died held the queue for good, and only R2's
  could be stopped.** None of the five uploaders gave up: a phone that went
  from Wi-Fi to LTE in the middle of a PDF kept a request nothing would ever
  answer, the bar stood still, and the files behind it waited with it. The
  way out was a reload, which loses the queue. Three of them also read a
  successful answer with `JSON.parse` inside the request's `onload`, where a
  throw is the browser's and not the promise's, and an answer they could not
  read left the upload waiting for ever. They share one function now
  (`src/services/xhr-upload.ts`): it gives up once nothing has moved, either
  way, for a minute, and that is retried like a network error. It stops when
  its signal is aborted, and the answer is read after the request has
  settled. The upload page offers Cancel for every upload that cannot be
  paused. It stops that file alone, marked "Cancelled", and the queue goes
  on. Once the queue has stopped, a failed file offers Retry: before, one
  could be neither sent again nor taken out, and picking it once more did
  nothing, since the queue knew it. A Cancel is not reported to Sentry, and
  the retry helper knows one by its name: a cancel is a DOMException, which
  need not be an `Error`. Drive's refusals carry their status now, so a file
  a full Drive refused is no longer sent twice more.
- **A deploy broke a tab that was open before it.** Every page but Login is
  a chunk of its own, and a deploy renames them all. A tab opened earlier
  asked for the old names on its way to a page it had not opened yet, was
  handed the app shell in their place (`200`, `text/html`, marked immutable
  for a year and served from Vercel's cache from the second request on), and
  showed "Something went wrong". Only a tab the service worker did not
  control, such as a private window or a browser inside another app, but
  every merge to `main` deploys. A chunk that is not there is a 404 now: the
  rewrite to `index.html` leaves `assets/` and `fonts/` out. And a page that
  cannot be loaded reloads the tab, once for each build, with the spinner up
  until the new version is there (`src/utils/lazy-page.ts`). Not on Vite's
  `vite:preloadError`: that fires for the imports that run in the background
  too, and cancelled, it still lets the error boundary, and a report to
  Sentry, through first. `npm run smoke`, given a deployment, asks for a chunk
  that is not there and fails on anything but a 404.
- **The "New version available" toast had never shown, and a new version
  reloaded every open tab without asking.** The worker was registered with
  `registerType: 'autoUpdate'`, in which vite-plugin-pwa skips the waiting,
  reloads each tab of the app the moment the new worker takes over, and never
  calls the `onNeedRefresh` the toast listens for. A name half typed in a
  dialog went with the reload. It is `'prompt'` now: a new version waits until
  Update is pressed, and until then a tab under the worker goes on loading
  the pages of the version it started with. A tab still running a version
  from before this change is not asked: the new one takes over once the last
  of those is closed.
- **A failed query, and a mutation that handled its own failure, never
  reached Google Analytics.** The one handler sat in the query client's
  `defaultOptions`, where a mutation's own `onError` replaces it, so four of
  the dashboard's mutations were never reported, and TanStack Query 5 has no
  `onError` for queries there at all. The handlers are on the query and
  mutation caches now (`src/query-client.ts`), which call them for every
  failure, and a query is named by the first part of its key alone: the rest
  is ids and, for a search, what was typed. What the person did or chose is
  left out, by the error's name: a pause, a Drive not connected, a file too
  large for every provider here, a name the rules refuse (`NameRuleError`
  now), a queue waiting for its account to sign in. Each is said on screen,
  and counted with the failures it would be most of the metric.
- **Sentry reported a preview as production.** The browser named the
  deployment by the build's `MODE`, which is `production` for a preview too.
  It reads Vercel's `VITE_VERCEL_ENV` now, as the functions read
  `VERCEL_ENV`. The commit's id stays out of the bundle, where it would rename
  files on every deployment, so only the functions send a release.
- **A file in Google Drive could not be deleted once Drive's hour was up.** A
  Drive token lasts an hour, and Supabase drops the one a Google sign-in
  brings along before that. Past it, deleting a file kept in Drive said
  "Failed to delete" and nothing more, every time: the row goes only after the
  provider has said yes, and with no token there was nobody to ask. A folder
  with such a file in it could not be deleted either, and the only place to
  connect Drive again was the upload page. The deletion now asks instead:
  connect Drive and delete the file there, or take it off the list and leave
  it in Drive, for a person who cannot reach that account any more. A folder
  asks the same about the Drive files inside it. Only a file in the person's
  own Drive or Dropbox can leave the list alone, since the row of a file this
  app stores is what the quota counts. An expired token is no longer sent to
  Sentry as a failure.
- **Deleting an account promised more than it does.** The page said it
  deletes "every file you uploaded", and files in the person's own Google
  Drive or Dropbox stay there, as `account-erase.ts` and the README say. The
  page says so now. The login page it leads to says the account is gone and,
  when the server could not empty a provider, that some files could not be
  erased straight away: the server's answer said so, and the page threw it
  away.
- **An upload on production said three things that were not so.** R2 is
  switched off there, so files go to Supabase Storage and images to
  Cloudinary, and that was the unfinished path.
  - Its progress was drawn: 10% before the request and 100% after it, and a
    40 MB PDF on a slow connection sat at 10% for minutes. It goes through XHR
    now, to an address signed for its path, as the same request supabase-js
    makes, and the bar is what the browser measures.
  - **Pause** showed for every file from 16 MB and did nothing: only R2
    continues an upload, and the file went on uploading. The provider says
    now whether it can continue one, and only then is there a Pause.
  - No size was asked before an upload. A 12 MB photo went to Cloudinary,
    whose free plan takes 10 MB, and a 60 MB PDF to Supabase Storage, which
    takes 50, each in full before it was refused, and then twice more: the
    refusal was a plain error, and plain errors are retried. Each provider's
    limit is in one table (`src/providers/upload-limits.ts`) and asked first.
    An image Cloudinary would refuse goes where a PDF of its size would. A
    file larger than anything the deployment keeps goes to a connected Google
    Drive, and without one the page offers Drive before a byte is sent, or
    **Upload the rest**: the files that fit go, and the large one stays with
    its reason beside it. A provider picked by hand says it is too small,
    file by file. A refusal from either provider carries its status now, so
    it is not sent again, and Cloudinary's is told in its own words rather
    than its JSON.
- **Connecting Google Drive for a full plan sent the files where they had
  just been refused.** The queue started with the choice from before the
  press: a Pro account that had picked a provider by hand and filled its
  plan connected Drive, and was told on every file to upgrade to Pro. The
  queue is handed the choice made in the same press now.
- **An empty file could not be uploaded, and said so in JSON.** The row's
  schema required a size above zero, so an empty file went to its provider,
  was deleted again, and the toast read `Failed to finalize upload: [{"origin":
  "number","code":"too_small",…}]`. Zero is a size now. A refusal from the
  schema is told by its own sentence rather than its JSON, and the name is
  checked before an upload starts rather than after the bytes have arrived,
  so a name the row would refuse, such as `nul.pdf` or one of three hundred
  characters, no longer travels to the provider first.
- **Two checkouts started together could lose the payment.** Each created a
  Stripe customer. The profile kept the one stored last, but both sessions
  stayed open, and a subscription paid for in the other found no profile: the
  webhook answered 500 for the three days Stripe retries, and Pro never came.
  The customer is now created under an idempotency key, so Stripe answers both
  with the same one, and stored only where the profile has none, so a checkout
  that loses the race uses the winner's. The session is created under a key
  too, so a double click or a second tab gets the session the first opened,
  and a session is paid once. The webhook, handed a payment from a customer no
  profile names, finds the account in that customer's metadata and moves the
  profile to it, unless the customer the profile names is billing too: an
  account paying twice is reported, with which subscription to refund, not
  retried. Two active subscriptions on one customer are reported the same way.
  A checkout is also refused beside every subscription Stripe's
  one-subscription setting holds, `past_due`, `unpaid` and `paused`, and beside
  a `trialing` one, not only an `active` one, so that the plans page and Stripe
  agree on who has a subscription already.

### Security

- **A failed call to Cloudinary during an erase put its API key and secret in
  the function's log.** Cloudinary's admin API rejects with the request it
  made, and the credentials are in that request unless the SDK is configured
  with `hide_sensitive`. The erase writes such a rejection to the console as it
  is, so an account deletion or a demo sweep that Cloudinary refused printed
  both. Vercel keeps those logs for an hour, for the project's members only.
  `libs/server/src/erase-providers.ts` sets the option now. Found in the review
  of the functions' reports to Sentry, which read only the message of such a
  rejection, and checked against the SDK itself, 2.11.0.
- **Search by meaning had no ceiling on what it could spend.** Describing a
  file is a paid call to Claude and one to Voyage, and the only limits were
  per minute and held in a function's memory: thirty a minute per account,
  per instance, all day. Describing a file again paid again, so one file was
  enough to spend without end, and the comment that said the storage quota
  bounded the total was wrong. Now a file this embedding model has indexed
  gets its stored description back without a model being asked, and every
  paid call first claims one unit of a daily budget counted in the database
  (`migrations/017_bound_ai_spend.sql`): 100 descriptions and 300 searches a
  day per account, 300 and 5,000 for the whole deployment, which
  `AI_INDEX_DAILY_LIMIT` and `AI_EMBED_DAILY_LIMIT` change and `0` turns off
  without taking the keys away. A spent budget is answered 429 until midnight
  UTC; a budget that cannot be read is answered 500 rather than waved
  through. The dashboard stops a run of indexing at the first such refusal
  and says what the server said, instead of asking about every file left.
  Production has no keys yet, so nothing was spent; the migration has to be
  applied before they are added.
- **A file row could be rewritten to undo the storage quota.** Rows of
  `files` are written by the browser, and the quota trigger believes the size
  on them. A signed-in account could also change any column of its own rows
  afterwards. Measured on production in a transaction that rolled back, a row
  of 300 MB brought the counter to 300 MB, and setting its size to 0, or
  moving it to Google Drive, brought it back to 0 while the bytes stayed in
  the bucket. A row of −5 GB was accepted, and a folder or a file could be
  filed under another account's folder, where deleting that folder would
  have cascaded into this account's rows. `migrations/018_constrain_file_rows.sql`
  lets an account change a row's name and nothing else, by column grants;
  refuses a negative size, an unknown provider and a name over 255
  characters; keeps a folder's parent and a file's folder within the row's
  own account; and has Storage refuse an upload below the owner's folder,
  which the account erase never reached, and a file over 50 MB. The rules the
  browser checks are now written once, in `libs/core/src/file-rules.ts`, and a
  test holds the migration to them. The size an upload states is still the
  browser's to give; confirming uploads on the server is the next step.
- **An erased account could leave things behind.** Three ways, each found in
  the third audit:
  - The sweep that clears demo accounts after a day erased the ones that had
    opened a checkout and left their Stripe customers in place. Closing the
    customer lived in `DELETE /api/account` alone, not in the erase both of
    them call. `eraseAccount` now closes it first, and erases nothing when it
    cannot. In test mode this left test customers; on a live key a demo
    account could have paid and gone on paying after the sweep. The sweep
    now ends that subscription and refunds nothing, so a live key refuses
    demo accounts a checkout: a month would be paid for a day.
  - Supabase Storage was listed one level deep, so an object in a folder
    inside the account's folder outlived the account, and a page of such
    folders kept the erase listing them until the function timed out. The
    erase now goes down into folders and stops with an error when a pass
    removes nothing. Production had none, and migration 018 refuses new
    ones.
  - Cloudinary was erased for images and raw files, not videos. The app sends
    nothing to the video endpoint, but the endpoint is in the address an
    upload goes to, not in its signature.
- **A demo account was free hosting, and a place for a phishing page.**
  Anyone can open one, with no address behind it. It had the Free plan's
  500 MB, and 5 GB for the day through the test card the plans page gives,
  and nothing counted how many there were: one address could open twenty an
  hour. A share link is a page on this project's own domain that says
  "Shared with you", which is where a page asking for a password would go,
  and a provider that finds one can suspend the whole account it is on. A
  demo account's quota is now 10 MB whatever writes its limit, and no more
  than twenty exist at once: 200 MB of the 1 GB the project's storage has,
  of what the quota counts. It counts rows, as for every account (decision
  0004), so bytes put in a bucket with no row are still counted by nothing.
  Triggers on `profiles` hold both
  (`migrations/019_hold_demo_storage.sql`), and the app says so: the plans
  page tells a demo account it stores 10 MB on either plan, the dashboard no
  longer offers it Pro's 5 GB, and the welcome file seeded into it no longer
  asks it to make a share link. A visitor who finds the demo full
  takes the place of the oldest demo account once it is an hour old, so that
  one address cannot hold every place for the day, and is told the demo is
  full while none is. A demo account cannot create share links. Every page a
  link opens has **Report this file**, a letter to
  the address the terms give, with the link in it, and the terms now say
  what may not be shared and what a report does. Production had no demo
  accounts and no live links.
- **A dependency update is proposed a week after its release, not three
  days.** A version published from a maintainer's stolen account is usually
  found and pulled within days, and a merged update is installed by the run
  on `main`, which goes on to give the end-to-end job the production
  database's service-role key. `.github/dependabot.yml` sets `cooldown` to
  seven days for npm and for the actions; Dependabot's own default was three.
  Only version updates wait. Dependabot's security updates skip the cooldown,
  and they are on now. They are a setting of the repository and had been
  off, so the fix for a known vulnerability came as a version update and
  would have waited the week too. The evals' Python already waits two weeks,
  by `exclude-newer`.

## [4.13.0] — 2026-10-30

### Added

- **A forgotten password has a way back.** There was none: an account made
  with an address and a password could not get in again once the password was
  forgotten. "Forgot?", in the login page's password field, leads to a page
  that asks Supabase to mail a link, and says only that one is on its way if
  the address has an account, since Supabase answers the same for an address
  that has none. The link opens `/new-password` in whatever browser the mail
  is read in, which asks for the new password twice and goes on to the
  dashboard; a spent link is told so and offered another. A link the auth
  server sends to the app's root instead, as it does for an address not on
  its list, is moved there before anything reads the address. From the native
  shells the link is asked for without PKCE and finished on the web app: a
  PKCE link becomes a session only beside the verifier the app kept, and the
  mail opens in a browser.

### Fixed

- **What the login page said had gone wrong was hard to read.** Its red was
  2.3:1 against the card, and 2.5:1 in the dark theme, where text of its size
  needs 4.5. axe let it through, because it cannot work out a background
  behind a backdrop filter. Read off screenshots, it is 5.0:1 now, and 4.9:1
  in the dark.
- **Deleting an account left its subscription running.** The erase removed
  the profile, the only link between an account and its Stripe customer, and
  left the customer and its subscription as they were. A Pro account deleted
  from inside the app went on renewing every month, with nothing left in the
  app to cancel it from, and each renewal reached the webhook for an account
  that was not there. The deletion now deletes the Stripe customer first,
  which cancels its subscriptions at once, refunds nothing and removes the
  card details Stripe held; when Stripe cannot be reached, nothing is deleted
  and the person is told so. The deletion dialog says this to a Pro account
  before the word is typed, and the webhook acknowledges the events the
  deletion sets off instead of failing them for three days of retries.
  Production bills in Stripe's test mode, so no real payment was involved.
- **Google Drive stayed "connected" after its token ran out, and a file
  already gone from Drive could not be deleted.** The token Connect obtained
  was kept with no end. After its hour Drive still looked connected and every
  upload was refused, with Google's JSON for a message and nothing on screen
  offering to connect again. A file deleted in Drive itself, or any Drive file
  once the token had ended, could never be deleted from the app: the row goes
  only after the provider says yes, and Drive said 404 or 401 every time. The
  token is now kept with its end; a token Google refuses is let go of and the
  upload page offers to connect Drive again; a 404 counts as deleted. Closing
  Google's window, or a pop-up blocker, no longer leaves Connect waiting for
  good, a script that cannot load no longer hangs it, and reconnecting no
  longer puts the full consent screen in front of the person every time.
- **Coming back from paying could leave the account on Free for five
  minutes.** Stripe sends the person back to the app and the event to the
  webhook separately, and only the webhook writes the plan. The page they
  came back to said "Your subscription is active" either way, and three
  seconds later the dashboard read the profile and kept what it found for
  five minutes: Free, with Free's limit, if the webhook had not written it
  yet. The page now reads the profile every two seconds until it says Pro, says
  nothing about the subscription before that, and after half a minute says
  Stripe has not confirmed it yet and keeps asking.
- **A Pro account could choose storage this deployment does not have.** The
  upload page offered every provider the plan names, and production has R2
  switched off and Dropbox never set up: choosing one failed every upload
  with "Provider "r2" is not configured. Check your settings." Only what is
  set up is offered now. Choosing Google Drive connects it, where it used to
  fail every upload with "Please authorize it first" and nothing on the page
  to do that with. The choices are buttons that say which one is pressed:
  they were chips with a click handler, which a keyboard could not reach and
  a screen reader did not announce.
- **Sorted by size or by name, the file list could show a file twice and
  another never.** The list arrives in pages of 15, and nothing broke a tie
  between files that compare equal, an order Postgres does not promise to
  keep from one page to the next. Measured on production's Postgres: 60 rows
  of three sizes, read in pages of 15 ordered by size alone, came back as 57
  different rows. Every sort now ends on the file's id.
- **Two paragraphs of the privacy policy were printed a line at a time.** The
  site's reader made every line of a document a paragraph of its own, and the
  two paragraphs about search by meaning are wrapped at eighty columns, so the
  page showed them as fourteen, cut mid-sentence. A paragraph is now every
  line up to the next blank line or block, as markdown has it; a line that
  ends in two spaces still ends one.
- **A picture the browser could not show was asked for again for as long as
  its page was open.** A failed preview fetched the file's details again, and
  on R2 and Supabase Storage that signs a new address, which the browser
  downloaded in full and failed on once more: a HEIC photo in a browser that
  cannot show one, or a broken file, cost a signature and a full download
  every round. A preview is now asked for once more, for an address that ran
  out while the page stood open, and then shows "No preview".
- **Pictures in the file list went blank an hour after they were uploaded to
  Supabase Storage or R2.** The list draws each picture from the address
  stored with the file, and those two sign theirs for an hour: every demo
  account's three pictures were empty squares an hour in. A picture that
  fails is now given a fresh address once, as the file's own page does, and
  drawn as a document if that fails too.
- **A file deleted during a search by meaning stayed among its results for up
  to a minute, leading nowhere.** The answer is kept for a minute, and
  deleting a file or a folder now drops it. Search by meaning is off in
  production.
- **Past a thousand files, the index offered again files it already had.**
  The two reads it compares took one answer as all there was, and PostgREST
  answers with at most a thousand rows by default: indexed files beyond that
  read as missing, and indexing each again was a paid request. Both are read
  a page at a time now, in order, until the count says they are done. Search
  by meaning is off in production.
- **The hint under an empty search by meaning promised that files are indexed
  after upload.** Nothing is indexed until someone asks for it (ADR 0013); it
  now says that only indexed files are searched by meaning.
- **A presigned upload to R2 asked R2 to check the CRC32 of an empty body.**
  Since 3.729 the AWS SDK adds a checksum of the body to every PutObject and
  UploadPart, and a presigned one is signed before there is a body: the
  address carried `x-amz-checksum-crc32=AAAAAA==`, the CRC32 of nothing,
  which the file the browser then sends cannot match. The client now computes
  a checksum only where an operation requires one, and a test signs both
  kinds of address and fails on any checksum in them. R2 is off in
  production; this was found by signing, and the live bucket was not tried.
- **The demo sweep looked at the first 200 accounts only.** The admin API
  hands accounts out a page at a time, newest first, and the sweep read one
  page: once two hundred accounts were newer than an expired demo account, it
  was never looked at again, and neither were its files. The sweep now reads
  on until it has the five it erases per visit or the accounts run out, ten
  pages at most, since a visitor waits while it reads. Production has fewer
  than 200 accounts, so it had not happened.
- **Erasing an account left everything in Cloudinary past its first 1000
  files.** One delete-by-prefix call removes at most 1000 assets and answers
  `partial` when more are left, and the erase made one call per type. It now
  goes on from the cursor each answer carries until one is not partial. The
  same erase runs when an account is deleted and when a demo account
  expires; no account in production holds more than nine files there.

### Security

- **On a shared device, the upload page listed the last person's unfinished
  uploads.** An interrupted R2 upload is kept in the browser's IndexedDB,
  file included, so it can be finished later, and the list was read without
  asking whose: the next account to sign in saw the previous one's file
  names. It could not finish them, since the API refuses a key outside the
  caller's prefix. The list now holds the signed-in account's uploads only,
  told apart by the owner's prefix their keys already carry, and deleting an
  account takes its unfinished uploads off the device. R2 is off in
  production.
- **The Drive token outlived signing out.** Nothing let go of it, so on a
  shared browser the next account to sign in within the token's hour was
  handed the previous one's, and its uploads went into the previous person's
  Drive. The token is now kept with the account that connected Drive, handed
  to no other, and dropped when the session ends, however it ends.
- **Signing in with Google asked for offline access that nothing used.**
  `access_type: 'offline'` with `prompt: 'consent'` had Google issue a refresh
  token on every sign-in, a credential to the person's Drive that lasts until
  revoked, which reached the browser and was never used; and it showed the
  full consent screen every time. Neither is asked for now.

### Tests

- **A cancelled CI run left its accounts in the real project.** The
  end-to-end suite makes an account per test in the live database and deletes
  it in teardown, and a run CI cancels, because a newer merge supersedes it,
  never gets there. By 29.10.2026 there were 23 such accounts, with their
  files, and every batch matched a cancelled run on `main` to the minute.
  Before each run the suite now deletes the accounts of its own address shape
  that are more than an hour old, listed in full first; a sweep that fails is
  an annotation on the run, not a failed run. Checked against production
  before merging with every write intercepted: it picks exactly those 23.
- **Tags no longer start CI.** A release tag names a commit its branch has
  already been through CI for, and each tag ran the whole suite again, about
  forty accounts made and deleted in the real project included.
- **An upload gets 20 seconds to land, where a test waits for it.** Five, an
  assertion's default, was once not enough for 32 bytes sent to the live
  storage: the one failure in 26 runs stood at 10% with no error when the wait
  ran out.
- **CI checks the functions the way Vercel builds them.** Vercel compiles each
  function with the nearest `tsconfig.json`, `api/tsconfig.json`, which the
  build never read, and every deployment's log carried a type error in
  `api/share.ts` while CI was green: a select of one of two column lists,
  which postgrest-js could not parse, typed the rows as an error that
  `noUncheckedIndexedAccess` hid from the stricter config. The select is now
  a literal in each branch, and `npm run typecheck:vercel` runs in CI.
- **The dev server reloaded every page it had open when the first one
  started.** The end-to-end suite runs against `npm run dev`, which finds the
  app's dependencies by crawling it before the first page loads, all but
  `workbox-window`: only vite-plugin-pwa's virtual register module imports
  it, and the first page to start asks for that. Found then, it was optimized
  late, and the server reloaded every open page, four tests at a time in CI.
  On 30.10.2026 the reload landed in the middle of an axe scan of the login
  page ("Execution context was destroyed") and a retry passed it; a cold
  start reproduced it each of three times. It is now optimized with the rest
  at start, and three cold starts reloaded nothing.

## [4.12.1] — 2026-10-29

### Fixed

- **A subscription that ended without being cancelled kept Pro.** When the
  retries of a card run out, Stripe either cancels the subscription or marks
  it `unpaid`, as its account is set; a subscription can also be `paused`, and
  a first payment that never came ends as `incomplete_expired`. The webhook
  took only `canceled` for the end, so the other three left an account on Pro
  for good. All four end it now, unless another subscription beside them is
  live; an `incomplete` checkout still being paid changes nothing, as before.
- **After a change of model, search by meaning lost the files indexed before
  it, and offered none of them again.** The models are chosen by which keys a
  deployment has, and `match_files` compares only rows made by the query's
  model, on purpose: whether a distance between two models' vectors means
  anything cannot be read from the vectors, even when both are 1024 numbers
  long, as those of `voyage-4` and of the free `bge-large-en-v1.5` are (ADR
  0013 has the measurement). But the count of files not indexed yet asked only
  whether a file had a row, not whose. After a key was added or removed,
  it counted every file the old model had indexed as done, so the button that
  re-indexes them never appeared, and a search by meaning found none of them
  for good. It now asks about the model the search on screen was made with;
  those files are offered again, and indexing one replaces its row. Three
  comments promised a backfill script this repository never had; they now say
  what re-indexes. Search by meaning is switched off in production.

### Security

- **An R2 download address could be asked for a week.** `/api/r2/presign-download`
  took its lifetime from the request, and so would sign for as long as
  SigV4 allows, a week, an address that nothing can take back. Nothing in the
  app asked for anything but the default hour, which is now all it signs; the
  client no longer sends a lifetime. R2 is switched off in production.
- **One Cloudinary signature took any number of files.** `/api/cloudinary/sign`
  checks the quota against the size the browser declares and signs the upload
  for an hour. Cloudinary named each upload itself, so the signature took as
  many files as were sent with it: two different files with one signature,
  on production. The server now chooses the name and signs it, with
  `overwrite` off, so a second upload with the same signature finds the first
  and keeps it: one quota check buys one file. A raw file keeps its extension
  in the name, as the names Cloudinary gives raw files do, so it is delivered
  as what it is. A page still running the previous bundle when this deploys
  has its next Cloudinary upload refused, once, until the service worker
  loads the new one.

## [4.12.0] — 2026-10-23

### Added

- **What the content policy refuses is reported to Sentry.** The policy holds
  in production only, where a refused PDF preview once went unnoticed for a
  month. The page now listens for `securitypolicyviolation` and tells Sentry
  each kind of refusal once a page, as a warning, by directive and origin
  (`src/observability/csp-violations.ts`); what follows the origin in an
  address is never sent, and a browser extension's refusals are its own. It
  goes through the SDK the page already runs, under each deployment's DSN,
  rather than a `report-uri` in the checked-in `vercel.json`, which would send
  every fork's reports here. Checked in Chrome on a production build under the
  production policy: a refused request was reported as `connect-src` and its
  origin, without the token its address carried. It costs the first load
  0.3 kB as CI measures it, 375.0 kB to 375.3.

### Fixed

- **Every page load drew refusals from the content policy that were zod's.**
  zod 4 asks whether it may compile a parser with `new Function`, by calling
  `Function('')`, and the policy refuses it, once on every load. It now runs
  `jitless` (`src/zod-config.ts`), so it does not ask. The setting is imported
  by `env.ts`, whose parse is the app's first: as the first import of
  `main.tsx` it ran too late, because the build puts `env.ts` in a chunk that
  runs before `main.tsx`'s own code.

### Security

- **The Security tab carried twelve CodeQL alerts and the workflows trusted
  tags.** Eleven alerts were one finding: the end-to-end fixtures parsed `.env`
  by hand, and the keys read from that file went into requests to Supabase.
  The fixtures now let Node read it (`process.loadEnvFile`), which keeps what
  CI sets in the environment and gave the same 22 values the parser did. The
  twelfth was `scripts/audit-production.mjs` reading one past the end of its
  list of waits to learn that the list was over; the loop walks the waits now,
  and its output, with the registry reachable and with it refused, is what it
  was. Every action in the workflows is pinned to a commit with its release
  beside it, since a tag can be moved to other code; the keep-alive job, which
  talks only to Supabase, gets no token from GitHub, and the end-to-end job
  says that it only reads.
- **The Security tab carried 22 dependency alerts, none in what ships.** All
  were in development tools, and most came through `@vercel/node`, which this
  repository installed for two type names: its newest release still pins
  undici 5 and an old esbuild. It is not installed any more; `VercelRequest`
  and `VercelResponse` are written out in `libs/server/src/vercel.ts`, with the
  body `unknown`, and 60 packages left with it. undici, fast-uri, esbuild and
  tsx moved within their ranges. Two moved by an override, each where nothing
  else could: the undici that `nx` pins exactly, 7.29.0 to 7.30.1, and the uuid
  under `@capacitor/cli`'s `xcode`, 7 to 11 — `xcode` calls only `uuid.v4()`,
  and it still parses the iOS project and makes unique identifiers. The build
  that ships is the same, byte for byte, under the old dependencies and the
  new. What `npm audit` still names, `braces` through `lint-staged` and
  `eslint-plugin-next`, has no fixed release yet, and its patterns come from
  configuration, not from anyone's input.
- **The demo's sweep could erase a real account.** Opening a demo also
  erases the demo accounts older than a day, with everything in them, and it
  took for a demo account any whose address began with `demo-`. Sign-up is
  open, by e-mail and through Google, and an address such as
  `demo-anna@company.com` is one its owner can confirm: a day after signing
  up, the next visitor to open a demo would have erased that account and its
  files. Production had no such account (35 accounts, 3 of them demos, counted
  on October 23). A demo account is now recognised by the whole address the
  demo makes, on example.com, where no address can be confirmed and Google
  issues none, and the three demos in production have that shape.
- **The app on a device took a session from any link to its callback.** Sign
  in with Google leaves the native shell through the system browser and comes
  back through `com.cloudstorage.app://auth/callback`, a custom scheme any app
  on the device can claim. The client ran the implicit flow, which sends the
  session itself, Google's refresh token among it, to whichever app answers;
  and the listener took the tokens any link to the scheme carried, so a page
  linking to it with someone else's session would have signed the app into
  that account. The shell now runs the PKCE flow: the callback carries a code
  that becomes a session only beside the verifier the app stored when the
  sign-in began, and the listener reads nothing else. Neither app is
  published, and Google sign-in in them waits on two settings outside this
  repository, so this closes the hole before anyone could use it. The web
  keeps its flow: its callback is the app's own address.
- **The app's content policy let a script send anything anywhere.** Its
  `connect-src` was `https: wss:`, which refuses no host, and `script-src`
  allowed inline script, which gtag.js and Hotjar were said to need. Measured
  on production with the new policy enforced in the browser (a yes to
  analytics, a demo account, a PDF preview, an image and a text file uploaded,
  the account deleted): neither runs inline script, and every request went to
  a host the policy now names. `connect-src` lists the vendors the app talks
  to, with a wildcard where the host differs per deployment, so that a fork
  keeps working; `frame-src` names Supabase the same way rather than this
  project; `script-src` drops `'unsafe-inline'` and `apis.google.com`, which
  nothing loads any more.

## [4.11.3] — 2026-10-23

### Added

- **The page where a payment starts has unit tests.** `src/pages/Pricing.tsx`
  had none: 32 statements, not one reached. Twelve tests reach all of it:
  which plan a free and a Pro account are offered, the check beside each
  feature, the way to Stripe Checkout and, for a subscription Stripe already
  holds, to the portal instead, what the page says when either fails, the
  test card on the demo, the links to the terms, and the way back to the
  dashboard where billing is switched off or inside the native shell. Three
  of its decisions were broken on purpose, and each time a test failed: a
  check beside Dropbox, a refused checkout that did not open the portal, and
  the page shown with billing switched off.

### Fixed

- **The plans page offered what Pro does not give.** Its subtitle promised
  "premium providers", and the one provider only Pro may use, Dropbox, is not
  switched on. Its line said "(coming soon)" and had the same green check as
  5 GB of storage. The subtitle now says what Pro adds: more storage, and a
  say in where each file is stored. What is written and not switched on yet
  is a list of its own in `libs/core/src/plans.ts`, and the app's page puts a
  grey pause sign beside it instead of a check. The sign is one the app
  already ships, because every icon goes into the first load, and the first
  load is the same 374.9 kB. The site lists the line as it did. The README's
  screenshot of the page, from August 29, still offered "Basic analytics",
  "Priority support" and "All providers + Dropbox", which 4.11.0 took off the
  plans; it is taken again.
- **For a free account, the plans page framed both plans alike.** The
  account's own plan and Pro each had a border in the primary colour, and the
  account's own plan had the shadow as well, so on a free account the plan on
  offer was the one that stood out less. Pro stands out on every account now,
  and the account's own plan is named by its button, "Current Plan" or
  "Manage Subscription", as before.
- **The README named the pages as the largest untested code.** By the
  coverage report, `src/services` is: 382 statements the unit tests do not
  reach, against 210 in the pages before this release and 178 after it. The
  paragraph says so now, with figures measured again; the ones it gave had
  aged, 494 statements in `src/pages` where there were 505.
- **Google Analytics counted each move between pages twice.** The app
  reports every page it shows, and Analytics sent a page view of its own
  whenever the history changed as well, an option of the property that was
  on. Measured on a production build, with every hit answered inside the
  browser and none sent: a bare change of the history drew a page view from
  Analytics alone, and a move through the router drew two. Analytics now
  starts with `send_page_view: false`, the app reports the page it starts on
  itself, and the property's option is off. That option is a setting in
  Google Analytics, not in this repository, and `send_page_view: false` does
  not reach it, which was measured too. The same visit now sends one page
  view per page. Six tests hold the start (`src/hooks/useAnalytics.test.ts`),
  and each of three ways of breaking it fails one.
- **An option that does nothing went out with every event.** `anonymize_ip`
  belongs to Universal Analytics. GA4 does not log or store IP addresses,
  Google says, and the option arrived with every event as a parameter of its
  own. It is gone.
- **Signing up by e-mail ended on an empty sign-in form, with nothing said.**
  This project wants an address confirmed before its account can sign in, so
  a sign-up opens no session. The page left for the dashboard anyway, the
  dashboard sent the visitor straight back, and the form came up empty: the
  toast "Account created! Please sign in." went with the page that was left
  and was never on screen. Signing in then answered "Email not confirmed".
  Seen in a browser on a production build, with Supabase's two answers given
  by the test itself. Now the page stays, turns to signing in with the
  address kept, and says that a link has gone to it; a sign-in before the
  link is opened says what to do. A sign-up that does open a session goes to
  the dashboard, as before. The first load is 0.1 kB heavier for it, 375.0 kB
  as CI measures it: the sign-in page is part of it.

## [4.11.2] — 2026-10-22

### Added

- **A Capacitor update that leaves the iOS pin behind fails CI.** The iOS
  project takes Capacitor's native code from the version of
  `capacitor-swift-pm` pinned in `ios/App/CapApp-SPM/Package.swift`, and
  Dependabot moves `@capacitor/ios` without it: 4.11.1 found the pin at
  8.5.1 under 8.5.3, by reading the diff. `src/native/capacitor-pin.test.ts`
  reads the pin and the `@capacitor/ios` that `package-lock.json` installs,
  and fails while they differ. The next Capacitor group from Dependabot stays
  red until the line moves with it, and `npx cap update ios` moves it: in a
  copy of the repository with the pin set back to 8.5.1, the test failed,
  that command rewrote the one line and nothing else in `ios/`, and the test
  passed.

### Fixed

- **A database built from the migrations after October 30 would have
  refused every function.** Each of the twelve functions in `api/` reads or
  writes at least one of the six tables in `public` with the service-role
  key, and no migration granted that role anything: production has it
  because Supabase's default privileges gave every new table in `public` to
  `anon`, `authenticated` and `service_role`, and 012 wrote out only what the
  first two keep. From October 30 that default goes, in existing projects
  too. Tables that exist keep their grants, so production would not have
  noticed, but a new project, a branch or a reset built from `migrations/`
  would have come up with tables the service role cannot read or write, and
  every function would have been answered with "permission denied".
  `016_grant_tables_to_service_role.sql` grants it SELECT, INSERT, UPDATE
  and DELETE on the six, in the form Supabase's notice gives. In production
  it changes nothing: the catalogue shows the role holding all of that
  already. On a scratch Postgres given production's defaults and the
  notice's revoke, the six tables came out of 001 to 012 with none of the
  four for the role, and out of 016 with the grants production has. It was
  applied to production on October 22, after the merge, and every table
  there carried the same grants after it as before, character for character.

## [4.11.1] — 2026-10-22

### Changed

- **Dependabot opens a pull request for every update it finds.** Its limit
  was five open pull requests, a group counts as one, and the groups are
  opened first: an update outside them got a slot only in a week when fewer
  than five groups had something, and what did not fit was dropped, not
  queued. On October 19 the run found five groups and seventeen single
  updates and opened the five. vite 8.3 had been out since September 10 and
  was never proposed, so when three advisories against vite 8.2.2 arrived on
  October 21 there was no pull request to carry the fix. Every update is in a
  group now: Capacitor, the build and lint have one each, and what no family
  claims goes to `runtime` or `tooling`, by whether it runs in production.
  The limit is 15, above the 13 groups. Within four minutes of the change
  Dependabot opened the five groups that had something, vite 8.3.4 among
  them. Merging them on October 22 closed those three advisories and three
  more found against vite 8.2 that morning, all six about the dev server,
  which production does not run.

### Fixed

- **Sentry was told the names of files.** A stored file's path ends in its
  name, and Sentry describes a request by its address, in the breadcrumbs it
  sends with an error and in its traces: an upload to Supabase Storage or R2,
  and the signing of a file to show it, carried the name there. A failed
  upload was also reported with the name as `fileName` and with the path of
  the object it left behind, a retried one wrote the name to the console,
  whose lines Sentry keeps, and a tap on a picture is described by its `alt`,
  which was the name. `src/observability/scrub.ts` now cuts what follows the
  owner's id out of every address and stored path in an event, and keeps the
  time of the upload, which still says which object it was. Nothing reports
  the name, the console line is gone (the retry's own says the same without
  it), a thumbnail's `alt` is empty, since its name is the text beside it,
  and the preview of a picture is named by the title above it, through
  `aria-labelledby`. The README and the notes of 4.11.0 said no name was
  written into an attribute; those two `alt`s were. A test describes every
  element of the rendered pages with Sentry's own `htmlTreeAsString`
  (`src/test/sentry.ts`), and eleven deliberate leaks and four other faults
  were each caught by a test. The upload queue's test draws all five states
  of an upload now; it drew two, and a label on the icon of the other three
  would have gone unseen. In production after the deploy, a demo account
  opened a picture and uploaded a file whose insert the probe answered with
  an error, and the event Sentry was sent, read and stopped on its way,
  carried no name, of that file or of the demo's: its breadcrumbs read
  `…/object/files/<id>/<time>_[name]`, and the tap was described as
  `img.preview-image`, with no `alt`.
- **Sentry told one database error from another by opening each.** A query
  that fails does not throw in supabase-js: it resolves with the body
  PostgREST answered with, parsed, which is not an Error. Sentry gave every
  such object one title, "Object captured as exception with keys: code,
  details, hint, message", so a policy refusing a row and a statement that
  timed out were one issue. The facade now sends it as a `PostgrestError`,
  titled by what the database said, with its code as a tag and in the
  fingerprint and its details and hint as a context of their own, the fields
  Sentry was sent before. A failed upload is reported with the user's id: the
  service under it had reported the same object first, and Sentry drops a
  second capture of an object, so the report with the id never arrived. Four
  places turned the same object into "Unknown error" — the reason a queued
  change was given up, which was then reported as that, the messages of a
  failed upload and of a failed delete, and what Google Analytics was told
  about a failed change — and read the database's message now. The tests ask
  a real supabase-js client and the real Sentry, and fourteen deliberate
  faults were each caught by one. In production after the deploy, a demo
  account uploaded a file, its insert was answered with the body PostgREST
  sends when a policy refuses a row, and Sentry was sent one event: a
  `PostgrestError` titled by that message, with 42501 as `postgrest.code` and
  in the fingerprint, the code, details and hint in the `postgrest` context,
  and the user's id. It carried no name, and the object the upload had left
  in Supabase Storage was deleted. The probe gave that answer itself and
  stopped what was sent to Sentry, so the database and Sentry saw nothing.
- **The iOS project would have built on Capacitor's native code of 8.5.1.**
  The Capacitor group took `@capacitor/ios` and the rest to 8.5.3, but the
  iOS project does not read Capacitor from `node_modules`: its native code
  comes from a Swift package pinned to an exact version in
  `ios/App/CapApp-SPM/Package.swift`, and only the Capacitor CLI rewrites
  that line (`npx cap sync` or `npx cap update`), which Dependabot does not
  run. The JavaScript of 8.5.3 would have run on the native code of 8.5.1,
  without 8.5.2's fix for scene lifecycle events forwarded to the page
  before it has loaded. The pin is 8.5.3, the line `npx cap sync ios` writes
  itself. A build for the iPhone 17 simulator resolved the package at 8.5.3
  and opened on the sign-in page; one for the Android emulator, which reads
  Capacitor from `node_modules` and was never behind, opened there too.
  Every update of the Capacitor group needs the same line.

## [4.11.0] — 2026-10-20

### Security

- **The Stripe webhook would have started on the wrong key.** The functions
  build their Supabase client in `libs/server/src/auth.ts`, and since 3.1.0
  building it refuses a key that is not service_role: the check that came out
  of an anon key sitting under the service-role name for 221 days (the
  postmortem is in the README). The webhook was the exception. It built a
  client of its own, so it would have started on an anon key and failed at
  every event, and it is the function that writes the plan a customer paid
  for. It takes the shared client now, and a test loads it with an anon key
  and expects it to refuse. The postmortem said every function builds its
  client there. It is true now.
- **A demo account's password came from `Math.random`.** The visitor never
  sees it, since they are handed a session, but it is the password of a real
  account, and `Math.random` is not a generator whose values are meant to be
  unguessable: the address of the same account showed the visitor part of
  one of them. It comes from `crypto.randomUUID()` now. The end-to-end suite
  made its accounts' passwords the same way, and now makes them the same new
  way. Code scanning had flagged the second of the two and not the first.

### Added

- **Google Analytics and Hotjar wait for a yes.** Google Analytics sets its
  cookies on the app's host (`_ga`, for 400 days), Hotjar sets its own
  (`_hjSessionUser`, for 365), and the app needs neither to work; in the EU
  a cookie like that needs consent first, and the app is run from Spain. A
  banner in the app's own style now asks, with a no as easy to give as a
  yes, and until the answer is yes neither starts. The answer is kept in the
  browser for 24 months, the longest the AEPD's cookie guide counts as good
  practice, and is asked for again sooner if the question changes. It can be
  changed from the foot of the sign-in page, where "Cookie settings" brings
  the banner at once and puts the focus in it, or on the Account page, and
  the app's other open tabs follow it; turning them off removes their
  cookies and loads the page again, as the Account page says, and a tab in
  the middle of an upload asks first. The app also removes their cookies
  whenever it starts without a yes: they started without asking until now,
  and what they set then would have stayed for a year. The banner waits for
  the page to load and for the visitor's first tap or key, because Chrome
  stops choosing the largest contentful paint at that moment, and a card of
  text arriving on its own could have become the login page's. `npm run
  smoke` now visits as a visitor who has said yes and as one who has not,
  and nothing may be asked for in the second visit, which also finds a
  `_ga` left from before and expects it gone. Decision 0015 has the details.
  In production after the deploy, in an ordinary browser with every request
  to them stopped: nobody who had not said yes asked for either, a yes
  loaded both and their four cookies, and a no from "Cookie settings"
  removed all four and loaded the page again. Lighthouse's mobile preset on
  the login page, three runs through a VPN as for 4.10.4: performance 77 to
  83 and the largest paint at 3.1 to 3.6 s, against 74 to 79 and 3.4 to
  3.9 s then, with no request to a third party left on the page.

### Changed

- **Hotjar waits for a production build, as Google Analytics did.** A
  development server whose .env named a Hotjar site sent its own sessions to
  Hotjar as if they were visitors'.

### Fixed

- **The legal pages and the plans described a service that is not this one.**
  The privacy policy named Sentry as the analytics and said nothing of Google
  Analytics, which sets cookies in the app, or of Hotjar, which the app also
  loads. It names both now, says when they start and that blocking them
  breaks nothing, and lists the providers data goes to. It said a sign-in is
  kept in a cookie, where the app keeps it in local storage; that logs are
  kept for 90 days, which nothing here decides; that changes are announced by
  e-mail and in the app, which nothing does; and that it complies with the
  GDPR and the CCPA, where it is written to meet them. It did not say what
  becomes of a demo account. The terms called the paid plan
  proprietary code, although all of it is under the MIT licence; promised
  OneDrive, AWS S3, priority support, "advanced features" and 99.9% uptime;
  described payments as real, on a deployment where Stripe runs in test
  mode; and named a placeholder for a jurisdiction. The plans offered "Basic
  analytics", which nothing implements, and "Priority support", which nobody
  provides. The contact address was on example.com and is the author's now.
  Dropbox and Cloudflare R2 are written and tested and switched off on the
  demo, and say "coming soon" there.
- **Four places said a policy had shipped that never did.** The README,
  decision 0002, the 3.0.0 entry below and the comment that opens migration
  002 described the `profiles` policy that let a signed-in user grant
  themselves Pro as if a release had carried it. It was caught on its branch
  before the merge, and never reached the production database.
- **The README overstated what Ionic puts in the bundle.** `@ionic/react`
  imports 91 of Ionic's 96 component modules, not every one, as the README
  and the 4.10.3 entry below said, and the bundler keeps the ones it cannot
  prove free of side effects. The table of what the browser downloads first
  now says when it was measured: it reads 451 and 401 kB, and the first load
  is 372 kB today. The list of storage backends says which two are not on the
  demo yet.
- **Hotjar was free to record names, pictures, an e-mail address and a
  signed link to a file.** The README said file names and sensitive data
  were masked from it; only the upload queue's names were, and not all of
  them. The list of files, the folders and the path above them, a folder's
  menu and dialogs, the title, preview and deletion of an open file, and the
  account's e-mail are now marked `data-hj-suppress`, which Hotjar leaves
  out of what it records whatever its site settings say, and its settings
  for this site do not hide e-mail addresses. The mark hides text and
  pictures, and Hotjar's own code records every attribute but a few as it
  is, so no name is written into one any more. The buttons that were
  labelled with a file's name hold it as text, which a screen reader reads
  the same. A folder's name reaches its menu and its deletion as a property
  of the element, not as a prop, which @ionic/react writes onto the element
  as an attribute as well. The frame of a PDF is sent to the file instead of
  being given its address, which was signed for an hour and carried the
  name. The sign-in form's e-mail field was marked `data-hj-allow`, which
  lets Hotjar keep what is typed there once its keystroke capture is on; it
  is hidden like the password now. So are three things said back: the words
  of a search ("No files match …"), an unfinished upload's name, which its
  progress bar carried as a label, and a sign-in's error, which can quote the
  address typed (Supabase's "Email address … cannot be used") and went into
  a toast's message, an attribute; it stays below the form now. A test reads
  a rendered page with Hotjar's rule (`src/test/hotjar.ts`), and fifteen
  deliberate leaks were each caught by it or by the tests beside it. The
  README also said Hotjar does not run in the native builds. Nothing stops
  it there, and the README now says so.
- **`npm run smoke` could not see Hotjar.** Hotjar's loader starts nothing in
  a browser that says it is headless, as Playwright's does, or on an http
  page, so every visit of the collectors' probe had Hotjar asked for its
  loader and then silent, which read as a pass. The visits say they are an
  ordinary Chrome now, a WebSocket is read and closed like any request, and
  where Hotjar still starts nothing, as on the smoke test's own http server,
  the summary says that what it sends was not seen.
- **The privacy policy left out a recipient of semantic search, and what
  it gets.** Indexing a file sends its name as well as its contents; when
  the model is Anthropic's, Voyage AI turns the name and the model's
  description into the numbers a search compares; and a search by meaning
  sends the words searched for. The policy said none of this, and says it
  now. It also counted Google Analytics and Hotjar among the providers the
  service needs in order to run, which they are not.
- **The upgrade banner promised Dropbox.** It offered Pro as "5 GB storage +
  Dropbox", typed out by hand. It now offers the storage Pro gives, read
  from the limit that enforces it, and nothing the deployment does not offer.

## [4.10.4] — 2026-10-15

### Changed

- **The login page gets to its largest element sooner on a phone.** Four
  things stood between a phone and that page, and three of them were not the
  app's own code.

  Inter came from Google Fonts: a stylesheet on a host the browser had not
  connected to yet, naming font files on a third. Lighthouse put what waiting
  for it cost the login page on a phone at 0.9 s. The same files, Inter v20 in
  Google's seven subsets with Google's unicode ranges, are served by the app
  now (`public/fonts/`, `src/theme/fonts.css`), and `index.html` preloads the
  Latin one. Without the preload the first paint came 0.3 s later in the same
  measurement, so it stays. The policy names no font host any more, and a
  visitor's browser no longer tells Google its address to fetch a font.

  Google Analytics, Hotjar and Sentry were asked for 0.3 to 0.4 s into the
  load, in production, before the login page had drawn its largest element.
  All three wait for the load event and an idle moment now
  (`src/utils/when-loaded.ts`). The two that read the address ask it again at
  the moment they start, and wait for the next bare one if it has a query
  string by then (decision 0015). The first page of a visit is counted by
  Google Analytics' own page view when it starts; the app's own report of
  that page came before Analytics was running, and is not sent.

  The login page was lazy, fetched only once the app had started: one more
  round trip, after all the others, before the page every new visitor sees
  first. It is in the first load now, for 3 kB.

  And every file of the build was served with `max-age=0`, so a visit without
  the service worker asked about each one again. `/assets/` and `/fonts/` are
  `immutable` for a year now. Both have the version in the name of every file.

  Lighthouse's mobile preset, on the login page of a local build served
  gzipped with the analytics blocked, three runs each: the largest paint at
  4.38 s before and 4.21 after, performance 78 before and 79 after. The
  analytics are what the local runs leave out. In production, three runs
  each, the largest paint went from 6.4–7.0 s to 3.4–3.9 s and performance
  from 66–69 to 74–79, with nothing left blocking the first paint. The runs
  after went through a VPN that put the first byte at 1.3 s, against 0.6 s
  before, so they understate the change rather than overstate it.

### Fixed

- **`/robots.txt` was the app's HTML.** The rewrite that sends every path of
  the app to `index.html` sent that one too, and Lighthouse counted 75 errors
  in it: SEO 91 on the login page. There is a real one now, allowing
  everything: the app's pages are behind a sign-in, and the public site is the
  part meant to be found. SEO is 100.

### Tests

- **The smoke test asks about the Ionic elements nobody renders by name.** The
  rule that leaves Ionic's unused components out of the bundle (4.10.3) holds
  while each component registers what it needs, and the smoke test asked only
  about the 38 components the source renders. It now reads, from Ionic's own
  code, what each of them registers along with itself, the backdrop behind a
  dialog or the popover a select opens, and asks the built app for all 47.
  Ionic shipped exactly this fault itself in 2021, when a popover's backdrop
  went missing from production builds (ionic-team/ionic-framework#24129). If
  Ionic changes the way it writes those lists, the test fails and says so,
  rather than asking about fewer elements.

- **The check on the collectors watched from the wrong moment, and could pass
  without asking anything.** It watched each visit for twelve seconds from the
  first byte, which was enough while the collectors started with the app.
  Since they wait for the page to load (above), a slow connection can end the
  watch before they start. Against production over a slow VPN, the first run
  after the change said the app never tried its sign-in. The second said the
  build started no collectors at all, and passed: that answer is meant for a
  build with none, and production has two. The watch starts at the load event
  now. Over the same VPN the check then saw them asked for 15 ms after the
  sign-in's tokens had left the address, and nothing made up sent.

## [4.10.3] — 2026-10-15

### Changed

- **The dashboard's dialogs are components of their own.** `Dashboard.tsx` was
  one component of 844 lines: six queries, four mutations, a menu, four
  dialogs and all of the markup. The menu of a folder, with the two dialogs
  it leads to, is now `FolderActions`. The dialog for a new folder is
  `NewFolderDialog`, and the question asked before a file is deleted is
  `DeleteFileDialog`. The page had six pieces of state for them and has
  three: which dialog is open, and about what. Nothing a person sees has
  changed.

  It is the first of three steps. The queries and the mutations went next,
  into hooks, and the markup after them; both are below.

- **The dashboard's queries and mutations are hooks.** The second of the
  three steps; the markup is the third. What the page lists is
  `useFileListing`: one folder under the filters, page by page, or the same
  search asked of the index, with the changes still waiting in the offline
  queue laid over either. `useSearchIndex` is the files a search by meaning
  cannot find yet, and the run that indexes them. `useFolderTrail` is the
  folder the page is in and the path above it, `useStorageUsage` the two
  numbers of the meter, and `useStorageMutations` the four changes the page
  makes. Why three of those changes are tried while the browser is offline
  was explained three times, and is explained once. After this step
  `Dashboard.tsx` kept what is on screen: which dialog is open, the two
  toasts, and the markup.

  One line went. When a new folder had been made, the page closed the New
  Folder dialog. The dialog had closed itself by then: Ionic closes an alert
  as soon as its button's handler returns anything but `false`. The only
  dialog that line could still reach was a second one, opened while the
  first folder was being made, and it closed that one in the middle of the
  typing.

  The hooks have tests of their own, 44 of them. Forty rules were broken on
  purpose, one at a time, and a test failed each time.

- **The dashboard's markup is components of its own.** The last of the three
  steps. The bar across the top is `DashboardHeader`, the storage meter is
  `StorageMeter`, and the folders are `FolderGrid`. The files are `FileList`,
  with what the list says instead of rows while it loads, when it fails and
  when there is nothing in it. `Dashboard.tsx` is 223 lines. What is left in
  it is where each part takes its data from and where each button leads.

  Nothing a person sees has changed, and that was checked rather than
  assumed. The page as it was and the page as it is were rendered side by
  side in seven states, and gave the same HTML. Ionic's props were compared
  as well, because they reach an element as properties and the HTML does not
  show them. Twelve changes to the markup, made on purpose, were each caught
  by that comparison. It stayed out of the repository: it compares the page
  with a copy of its own past.

  One helper went. It chose a file's icon by its type, and only files that
  are not images ever reached it, so it had one answer. The four components
  have tests of their own, 39 of them. Forty rules were broken on purpose,
  one at a time, and a test failed each time.

- **The app downloads 68.5 kB less before it can draw anything, all of it
  Ionic that the app never shows.** `@ionic/react` imports 91 of Ionic's 96
  component modules, to wrap each one. The wrappers the app does not use were
  dropped from the bundle; the components behind them were not. `@ionic/core`
  does not declare its modules free of side effects, so the bundler had to
  keep each one it could not prove free of them. Of the 80 Ionic component
  modules in the bundle, 37 were components the app never renders, a date
  picker, a side menu and a one-time-code input among them. A rule in
  `vite.config.mts` now says it for Ionic: those modules have no side effects
  of their own. CI measures the first load at 369.3 kB gzipped instead of
  437.8, and the Ionic chunk at 177.2 instead of 245.7. Lighthouse's mobile
  preset, on the login page of a local build served gzipped with the analytics
  blocked, three runs each way: performance 75 before and 77 to 79 after, the
  largest paint 4.7 s before and 4.2 to 4.4 after. In production, with the
  analytics running, the same preset on the same page gave performance 59 and
  68 before and 66 to 69 after, the first paint 3.6 to 3.8 s before and 3.2
  after, and the largest paint 6.9 to 8.5 s before and 6.4 to 7.0 after.

  Nothing that runs changed with them. A wrapper registers its element when
  the app starts, and the built app registers the same 52 elements it did
  before: the code that went defined classes nothing ever registered. The
  rule says something about Ionic that Ionic does not promise, and an upgrade
  could make it untrue. So the smoke test now asks the built app for every
  Ionic component the source renders. Built with one component's
  registration cut out on purpose, the app failed it. The bundle budgets come
  down to 385, 185 and 480 kB.

  The README had said the opposite: that Ionic's share of the first load was
  structural, because "the framework registers its components eagerly". It
  registers the ones that are used. The code of the rest was carried all the
  same.

### Fixed

- **A folder that had just been renamed opened under its old name.** The
  title of a folder's page is read from a cache entry of its own, and a
  rename marked an entry stale: the one of the page the rename was made on,
  not the one of the folder that was renamed. A folder whose page had been
  opened in the five minutes before kept its old name in the title, under
  breadcrumbs that had the new one. It was found while the queries were moved
  into hooks, and the move kept it, as it kept everything else. The fix is
  one line in `useStorageMutations`. A test of the hook failed before it and
  passes after it, and the end-to-end test that renames a folder now opens
  the folder afterwards.

- **A test of the dashboard could not fail.** "When a mutation fails: says so
  instead of failing silently" looked in the DOM for the Create button of the
  new-folder dialog. An Ionic alert has no buttons under jsdom, so it found
  none, pressed nothing, waited two seconds for a call that could not come,
  and caught its own timeout. It asserted nothing, and had been green since it
  was written.

  The dialogs are tested now through what the app hands to Ionic: a test
  calls the handler the app wrote for a button, and sends the event Ionic
  sends when an overlay has gone (`src/test/overlays.ts`). That is the app's
  half, and a real press in a real browser stays with the end-to-end suite.
  It reaches what the page test said it could not: that a confirmed delete
  goes through the offline queue, that a new folder is made inside the folder
  that is open, that an empty name keeps the dialog open, and that the fields
  of a dialog are the same array on every render. That last one is the bug
  4.7.4 fixed, where anything that rendered the page while a dialog was open
  wiped what had been typed into it. Fifteen rules were broken on purpose,
  one at a time, and a test failed each time.

## [4.10.2] — 2026-10-13

### Security

- **A share link could send its recipient to any site.** `/api/share` hands
  out the address a file is stored at, and for Cloudinary, Dropbox and Google
  Drive that address is read from the file's row. The row is written by the
  owner's browser, and all the route asked of the address was that it be
  http(s). That stopped a `javascript:` address, which is what the check was
  written for, and nothing else: an account could write any https address
  into a row of its own and share the row. The page the link opens is the
  public site's, with the file's name and size on it, and its Download button
  sent the recipient to that address. The row could also be rewritten after
  the link was made.

  The address now has to be on the provider the row names, as the row stands
  when the link is opened. For Cloudinary that is its delivery host and the
  owner's own folder, the rule the indexer has applied since it was written.
  For Dropbox and Google Drive it is the host their APIs return for a file.
  A provider the route has not heard of is refused. R2 and Supabase Storage
  are as they were: their stored address is never used, and the path is
  signed again. The tests were written first, and the route as it stood
  handed out all five of the addresses it now refuses.

  No row in production was read for this. One live link was opened there
  before the change and again after it, and both times it handed out
  Cloudinary's address in its owner's folder. A refusal was not tried there:
  that takes a row written to mislead, in the live database. It is held by
  the tests.

### Changed

- **The check on a stored Cloudinary address moved out of the module about
  search.** `cloudinaryUrlIsOwned` was in `libs/core/src/ai.ts` because the
  indexer was the first to need it. It is in `libs/server/src/stored-url.ts`
  now, beside the rule for the other providers, and the indexer and the
  share route ask the same function. What it accepts has not changed.

## [4.10.1] — 2026-10-13

### Security

- **A sign-in's tokens could reach Sentry, and an OAuth code reached Google
  Analytics.** 4.10.0 stopped the app from telling its analytics the token of
  a share link, and left every other address as it was. Some of them are
  credentials for as long as they stand: a sign-in comes back with its access
  token and its refresh token after the `#`, and an OAuth callback carries
  its code after the `?`. Looked at in the built app, with made-up values and
  every collector refused: the code reached Google at two of its hosts, as
  the path of a page view, because the app's own tracker reported a page with
  its query string. And both tokens of a sign-in reached Sentry, in four
  fields of one event. That was a sign-in the app could not use, whose tokens
  stay in the address until the app moves on. One it accepts is cleaned out
  of the address after a single request to Supabase, so whether its tokens
  got out depended on which script loaded first. Google Analytics does not
  send the fragment, and was not sent them.

  Three things changed
  ([decision 0015](docs/decisions/0015-collectors-are-told-paths.md)). Google
  Analytics and Hotjar read the address for themselves, so they are not
  started while it has a query string or a fragment, and the page views the
  app sends are paths. Sentry is needed at the worst address as much as at
  any other, so it starts as before, and every address in what it sends is
  cut at its `?` and its `#`. And the address Stripe returns to no longer
  carries the id of the checkout session, which nothing read.

### Added

- **`npm run smoke` asks a third question of the built app: is a collector
  told a secret that is in the address?** Analytics start in a production
  build and in no other, so no test against the dev server could have seen
  any of the above. The smoke test starts the built app at a returning
  sign-in and at an OAuth callback, with values it makes up each time, and
  reads every request that leaves: nothing is delivered. Google Analytics and
  Hotjar may not be asked for before the sign-in is accepted, and nobody may
  be sent a made-up value. With each rule taken out of the app in turn, it
  failed. Against 4.10.0 in production it failed on every count. CI's build
  has no collectors configured, and there it says so and asks nothing: in CI
  the two rules are held by unit tests.

  It tells a collector's host by its whole name. As first merged it looked
  for the name anywhere in an address, and an address can carry any name in
  its path. CodeQL said so on the pull request that added it. That pull
  request was merged with the check red, and the next one put it right.

### Changed

- **A visit is counted once its address is a path and nothing else.** That is
  what holding the two collectors back costs. The first page of a returning
  sign-in is counted when its tokens are gone, and the page an OAuth callback
  lands on is not counted at all.
- **Sentry no longer has the query string of a request.** Which filter a
  request carried is not in a breadcrumb or a span any more. The path and the
  status are.

## [4.10.0] — 2026-10-11

### Added

- **`/api/share` can say what a link holds without opening it.** This is the
  first of three parts of step 5 of
  [decision 0014](docs/decisions/0014-the-public-pages-are-a-second-app.md):
  the page a share link opens moves to the site, where it is rendered on a
  server, for whoever asks. `GET /api/share?token=…&describe` answers with
  the file's name, size and type. It refuses a link exactly as opening one
  does, and it signs nothing: a signed address in a server-rendered page
  would be minted for every messenger that unfurls the link, and cached with
  the page. It reads three columns of the file's row and no others.

- **The site has the page a share link opens.** The second part of step 5.
  `/s/` and a token, on the public site, is a page rendered on a server: the
  file's name, size and type are in the HTML, and a messenger that unfurls
  the link is given them as the card, where a link on the app unfurled as
  "Cloud Storage App" whichever file it was. The page holds
  no address for the file. Its button asks `/api/share` for one from the
  visitor's browser, and checks that what it is handed is an http(s) address
  before going there. A link that was revoked or has expired says which, a
  link that does not exist is a 404, and when the functions cannot be asked
  the page is shown without a name and still downloads. Nothing led to the
  page when it was merged. Links are issued there by the third part, under
  what changed.

  What the functions say about a link is kept for a strict minute, so that a
  link passed round an office does not spend the 120 requests a minute the
  site is allowed as one address. A link taken back stops downloading at once
  and stops being described within that minute. Next's own cache for `fetch`
  was tried for this and is not used: it keeps an answer of 200 until a newer
  200 replaces it, a revoked link answers 410, and with a lifetime of two
  seconds the page still named the file thirty seconds after the link was
  revoked.

  A recipient downloads 142.0 kB of scripts and styles, gzipped, and the
  site's smoke test fails past 148. The app's first load, built on the same
  machine and counted the same way, is 437.6 kB. All but 1.0 kB of the 142.0
  is React and Next.

- **The site's smoke test builds the site and brings a stand-in for the
  functions.** `/api/share` answers a browser on the production site's origin
  only, so the share page cannot be tried against it from a laptop or from
  CI. `npm run smoke --workspace @cloud-storage/web` now builds the site to
  take `apps/web/scripts/stub-api.mjs` for the app, and asks the page what a
  messenger and a visitor would: what is in the HTML, where the button leads,
  what happens when a link is revoked while its page is open, and whether the
  policy lets that one request through and no other. It leaves that build in
  `.next`.

### Changed

- **The functions answer the public site's origin on one route, for
  reading.** A browser on the site may read `/api/share`, which is how its
  share page asks for the file when a person wants it. It is not told it may
  send an `Authorization` header or use any method but `GET`, so a page on
  that origin can neither make a link nor revoke one, and the other eleven
  functions do not answer it at all.

- **The site's unit tests can import `libs/core` by name.** The site's code
  does, and Vitest does not read `tsconfig.base.json` unless told. No test of
  the site had imported anything from there, so nothing had asked.

- **Share links are issued on the public site, and the app sends the ones it
  issued on to it.** The third part of step 5, and the step is built. A new
  link's address is `/s/` and the token on the site, whoever asks for the
  link and from where. It was built on the origin of the request: a preview,
  a dev server and a native shell were each answered differently, and a
  request with no origin and no deployment behind it was a 500. A link issued
  until now keeps the app's address for as long as it lives, a year at the
  most, and that address leads to the same link on the site: by a redirect
  for nearly everyone, a messenger unfurling an old link included, and by
  the app's own first lines in a browser its service worker controls.

### Removed

- **The app's own page for a share link.** A recipient who will never have
  an account downloaded the app's whole first load to read one file name,
  three times what the site's page weighs.

### Fixed

- **The file page went on handing out a link after it had been revoked.** The
  page keeps the link it made for the rest of the visit, so that pressing Copy
  twice does not leave two. The list under the buttons is where a link is
  revoked, and the two were never told about each other. After a revoke, Copy
  Link and Share gave the same address again, the page said it expires in 7
  days, and whoever was sent it read "This link has been revoked". Only
  reloading the page led to a new one. It has been so since 3.1.0, when the
  list was added. It was found by revoking a link to try the new share page,
  and then asking the app for another. A revoke now makes the page forget the
  link it holds, and the next Copy or Share makes a new one.

### Security

- **The app told Google Analytics the token of every share link opened on
  it.** The app starts its analytics before it renders anything, and they are
  told the address of the page. At `/s/` and a token the address is the
  token, which is all it takes to read the file. Asked of production before
  this change, with a made-up token and every collector refused, a browser
  made three requests to `www.google-analytics.com` and three to
  `www.google.com`, each carrying the page's address. Hotjar and Sentry are
  started the same way. It has been so since 3.1.0, when share links were
  added, and it was found while deciding how the app should send an old link
  on.

  The app no longer starts at that address. A link there is sent on to the
  site before anything else in the app runs, and the built app, at that
  address, asks for its fonts and for the site and nobody else. What was
  already sent is not taken back: those tokens are worth what their links
  are, seven days from the day each was made unless its owner asked for
  longer, and a year at the most. A link that should not be readable by
  whoever can read the analytics is best revoked.

## [4.9.1] — 2026-10-10

### Fixed

- **Every deployment gave a third of the app's files a new name, and every
  returning visitor a new service worker, whatever the merge had changed.**
  `src/env.ts` handed its schema the whole of `import.meta.env`, and Vite,
  shown that object, writes out every variable the build was given. On Vercel
  that includes fourteen of the platform's own, the id and the message of the
  commit among them. They differ from one deployment to the next, so the file
  that held them took a new name each time, and so did every file that
  imports it: 16 of the 44 under `assets/`, 67 kB gzipped, and a service
  worker that listed them. A browser that had the app installed the new
  worker, fetched those files again and reloaded the page. The app's project
  builds on every push to `main`, so this was the price of a sentence changed
  on the site.

  The variables are now read by name, one at a time. Built twice with a
  different commit id, deployment id and commit message, `dist/` is the same
  59 files, byte for byte. Lint refuses `import.meta.env` used whole anywhere
  in the code that ships, and a test holds each line of the list to the
  variable it is named for, which the type on the list cannot see.

- **Variables that no code reads were in the public bundle.** Vercel's
  fourteen were, and so were two of this project's:
  `VITE_CLOUDINARY_API_KEY` and `VITE_CLOUDINARY_UPLOAD_PRESET`, which are
  set on the production deployment and read by nothing. Neither is a secret,
  and the README has warned since 4.0.0 that a prefix publishes a variable
  whether the app reads it or not. That is no longer so: the bundle carries
  the seventeen the app reads, and no others.

- **CI never uploaded the Lighthouse reports.** `.lighthouseci/` is a hidden
  folder, and `actions/upload-artifact` leaves hidden files out unless it is
  told otherwise. From 2026-09-02, the day the step was added, it printed "No
  files were found" as a warning and ended green on every run.

## [4.9.0] — 2026-10-10

### Added

- **The public pages have an app of their own, and it has its first page.**
  This is the first of three parts of step 4 of
  [decision 0014](docs/decisions/0014-the-public-pages-are-a-second-app.md).
  `apps/web` is a Next.js app in this workspace, for a Vercel project and an
  origin of its own. Its first page is prerendered: the words are in the HTML
  before any script runs, which the app, rendering in the browser, could not
  offer a crawler. The page reads the free allowance from `libs/core`, the
  same place the app reads it, and sends people to the app's login. The plans
  and the legal pages are the two entries after this one.

  The site is an npm workspace and installs alone: 34 packages, none of the
  app's or the functions'. It may import `libs/core` and nothing else of
  ours, the lint rule that keeps the projects apart has a tag for it, and
  `libs/boundaries.test.ts` asks about five more imports.

  It states its own framework, install, build and output directory in
  `apps/web/vercel.json`. Its first deployment built every page and then
  failed looking for `dist`: it had been built with the values of the
  `vercel.json` at the root of the repository, which is the app's. The
  site's smoke test now also fails if the policy it is sent names any origin
  but its own, which the app's does.

- **The site has the plans, at `/pricing`.** This is the second part of
  step 4. Both plans are there with what each costs and holds, and what
  happens to an account that leaves Pro. The page says that paying is a
  demonstration: the app's deployment runs Stripe on test keys, and until now
  only someone already signed in was told.

- **The site has the terms and the privacy policy, at `/terms` and
  `/privacy`.** This is the third part of step 4, and the last. The two
  documents moved into `apps/web/content/`, and that is the only copy of
  either: the site builds its pages out of them, the footer leads there and
  the sitemap lists them. They are still markdown, read by a reader of the
  site's own that knows what they use and nothing more. A test puts both
  documents through it and fails on a construct it does not know.

- **The site has unit tests**, `npm test --workspace @cloud-storage/web`, as
  a third Vitest project that the site's steps in CI run and the app's do
  not.

- **The site's smoke test asks about accessibility.** Every page is put
  through axe at WCAG 2.1 A and AA, the level the app's pages are held to.
  Lighthouse asked that of the two static legal pages and does not audit the
  site. The test also listens for the browser's complaints on every page
  now, not on the first two.

### Changed

- **The app links to the terms and the privacy policy, and holds no copy.**
  It rendered both from markdown at `/terms` and `/privacy`, and its build
  carried two more copies as static HTML. The links on the login page and on
  the plans page now open the site's pages in a tab of their own. The old
  addresses still lead there: `vercel.json` redirects six of them, the two
  routes and the static pages with and without `.html`, and the two routes
  also forward from inside the app, for a browser that the service worker
  answers before the server can. The redirects are temporary ones, because
  the address of the site may still change.

  `public/privacy-policy.html` and `public/terms-of-service.html` are gone,
  with the test that held one of them to the markdown. The app's build is
  33 kB smaller and precaches 58 files where it precached 59, and the chunk
  that carried both documents went from 12.1 kB to 0.6 kB. Lighthouse audits
  one page, the shell.

- **A change to the legal text runs the site's steps and not the app's.**
  The documents are inside the site's project now. Before, a sentence in the
  privacy policy put the end-to-end suite through the live database.

- **The address of the site is written once, in `libs/core/src/origins.ts`**,
  beside the app's, which the site had typed for itself. `vercel.json` has
  to repeat the site's, because it cannot import, and a test holds the
  redirects there to the constant.

- **CI type-checks the tests for a change to the site too.** The site's own
  type-check is its build, which leaves test files out.

- **The plans are written once, in `libs/core`.** The price was in the app
  twice, as `$9` typed into the pricing page and as 900 cents beside it that
  the page did not use, and the storage each plan promises was text next to
  the numbers that enforce it. The app and the site both read the name, the
  price and the feature lines from `libs/core/src/plans.ts`, and the line
  about storage is made from the limit. The app's pricing page shows what it
  showed.
- **`format` moved from `libs/server` to `libs/core`**, because the site
  needed it, and gained `formatStorage`, which states a limit as the round
  number it is: "500 MB", where a measured size reads "480.2 MB".
- **CI gives two answers to "what does this push touch".** A change to the
  site runs the site's lint, its build, the boundary test and a smoke test
  that asks the built site for its HTML with no script run. It does not run
  the app's end-to-end suite, so nothing is opened in the live database for
  a sentence on the first page. A change to the app leaves the site's steps
  alone, and what both read, `libs/core` and the lock file among it, runs
  both.
- **`npm run lint` covers the app, the functions and the libraries, and the
  site has its own.** `npm run lint --workspace @cloud-storage/web` adds
  Next's rules to the shared config. The pre-commit hook still lints whatever
  is staged, wherever it is.
- **The `prepare` script tolerates a missing husky.** An install of the site
  alone does not include it, and the script used to fail that install.
- **`source-map-js` 1.2.1 to 1.2.2.** Next depends on it at run time, which
  moved an advisory that was among the build tools into the production
  dependencies, where the audit is a required check.
- **Dependabot moves `react` and `react-dom` together.** It had proposed
  `react` 19.3.0 with `react-dom` left at 19.2.8, and React does not start on
  two versions: the built app rendered nothing. The smoke test and the
  end-to-end suite both failed on it, so nothing reached `main`. The two
  packages and their types are one group now.
- **The first screen of the README says what the repository now is.** An app
  and the public site in front of it, in one Nx workspace. The opening
  paragraph described the app alone, with no word for the site, the workspace
  or the search by meaning. It links to the site now, and the highlights lead
  to decisions 0013 and 0014, the two that are about how something was built
  and not about a fault.

### Fixed

- **Inside the terms, the link to the privacy policy opened the app's empty
  shell.** It is written as a link to the markdown file, which is right on
  GitHub, and the app rendered it as written: `/PRIVACY_POLICY.md`, an
  address the app has no page for. The site turns it into a link to
  `/privacy`.
- **The terms ended on a line printed with its asterisks**, and showed the
  three steps of dispute resolution as three paragraphs. The app's reader
  knew neither emphasis nor numbered lists.
- **The address the store notes gave for the privacy policy never showed
  it.** `docs/store-submission.md` named `/privacy-policy` on the app, which
  answered with the app's shell; the static page was at
  `/privacy-policy.html`. Both lead to the policy now, and the notes name
  the page on the site.
- **Every push to `main` left two failed deployments on Vercel.** CI
  publishes the coverage badges to a branch of their own, and Vercel deploys
  every branch that is pushed. That branch holds two JSON files, so the app's
  project failed on a missing `package.json`, which it had been doing
  unnoticed, and the site's failed on a missing `apps/web`. The branch now
  carries a `vercel.json` for each project that says not to deploy it.
- **The README had stopped describing the repository in seven places.** It
  said the workspace held one project, where it holds five. It said
  `src/pages` had no tests at all, where the unit tests reach 323 of its 642
  statements. Its list of migrations stopped at `008` and called all nine
  safe to re-run: there are sixteen, and all of them are. Its table of bundle
  budgets still showed the day the check was written, 401.0 kB against a
  ceiling of 420, where the build is 437.2 kB against 445. It named the
  router by a package that is no longer installed, and `vite.config.ts` where
  the file is `vite.config.mts`.

  The seventh was about money. The README said that cancelling Pro takes
  effect at once. The Customer Portal this deployment sends people to ends a
  subscription at the end of the period already paid for, which is also what
  the terms say.

## [4.8.0] — 2026-10-09

### Changed

- **The repository is an Nx workspace, and CI asks it what a push touches.**
  This is step 2 of
  [decision 0014](docs/decisions/0014-the-public-pages-are-a-second-app.md):
  Nx on the repository as it stands, with one project, the app, and no file
  moved. Until now every push ran everything. The pull request that added
  that decision changed two markdown files, and for them CI built the app,
  ran Lighthouse and put the end-to-end suite through the live database: 43
  tests, 30 accounts opened and removed. Documentation is now listed in
  `.nxignore`, so Nx counts no project as affected by it, and a push that
  touches nothing else skips every step while the required checks still end
  green. A push to `main` runs everything regardless, and a failure to ask
  fails the job instead of skipping it.

  Nx also caches `build`, `lint`, both type-checks and the unit tests. The
  cache key includes a fingerprint of the env files, which git ignores and Nx
  would therefore not count: Vite inlines them into the bundle, so a build
  made before an edit to `.env` must not be handed back after it. Vercel
  still builds with `npm run build`, and what it deploys is unchanged.
- **`lib/` is now `libs/core` and `libs/server`.** This is the first half of
  step 3 of
  [decision 0014](docs/decisions/0014-the-public-pages-are-a-second-app.md).
  `lib/` held what the app and the functions both use next to what only the
  functions may touch, and nothing in the layout said which was which. The
  five modules the app reaches are in `libs/core`: the four it imports
  (`tiers`, `multipart`, `safe-url`, `ai`) and the one `ai` needs
  (`stored-path`). The other 22, the service-role client among them, are in
  `libs/server` with the test helper. Tests moved with their modules.

  Nothing but the paths changed. Imports are still relative. Built from
  `main` and from this change with the same environment, `dist/` holds the
  same 60 files, byte for byte, and each of the twelve functions traces to
  the same shared modules it did. The split is still a convention: the lint
  rule that makes importing `libs/server` from the app an error is the second
  half of the step.
- **Only the functions can import `libs/server`, and lint now says so.** This
  is the second half of step 3 of
  [decision 0014](docs/decisions/0014-the-public-pages-are-a-second-app.md).
  The app, the functions, `libs/core` and `libs/server` are four Nx projects,
  and `@nx/enforce-module-boundaries` refuses a relative import that crosses
  from one to another. The app reaches `libs/core` by a name,
  `@cloud-storage/core/...`. `libs/server` has none, so from the app there is
  no spelling of that import left that lint accepts.

  The functions keep their relative imports, and the rule lets those through.
  Vercel's builder was run on a function that imports a library by name,
  three ways, and each time the build passed and the function failed to load.

  The rule reads a graph Nx keeps on disk, and checks nothing when the graph
  is missing: on a fresh checkout `eslint .` exited 0 with the rule off. The
  ESLint config now draws the graph itself. `libs/boundaries.test.ts` asks
  the real config about thirteen imports and then reads the graph of the code
  as it stands, which a disable comment cannot edit.

  Three settings changed with it. Nx is told to read imports, which it was
  not doing. The cache key of the root's tasks covers the whole repository:
  with `api/` a project of its own, a change there would otherwise be handed
  the previous result. And Vite's dev server and Vitest follow the names in
  `tsconfig.base.json`, as the build already did. Built from `main` and from
  this change with the same environment, `dist/` holds the same 60 files,
  byte for byte.

### Fixed

- **The static copy of the privacy policy had fallen behind the one the app
  shows.** `public/privacy-policy.html` is a second copy of
  `PRIVACY_POLICY.md`, which the app renders at `/privacy`. When semantic
  search arrived, the markdown gained a section on what indexing a file sends
  to a model provider, and a line in the list of who data is shared with. The
  static page got neither, and was served without them from 4.7.0. Both are
  on it now. A test compares the two block by block, so the copy cannot fall
  behind again unnoticed. Copy and test both go in step 4 of
  [decision 0014](docs/decisions/0014-the-public-pages-are-a-second-app.md).
- **Three links in the legal documents led to a GitHub account that does not
  exist.** 4.0.0 corrected them in the static pages. The markdown the app
  renders at `/privacy` and `/terms` kept `yourusername` in all three, and
  each was a 404.

## [4.7.5] — 2026-10-06

### Fixed

- **The service worker answered for addresses that are not the app.** Workbox
  answers every navigation inside the worker's scope with the cached app
  shell, and nothing had told it where the app ends. With the worker
  installed, a browser sent to an address under `/api/`, or to a file the
  worker does not precache, was shown the app's "not found" page instead of
  what the server would have said. Nothing in the app sends a browser to
  either. Every call to a function is a `fetch`, which the fallback does not
  touch, and the one file in `public/` outside the precache,
  `demo/welcome.pdf`, is read by a function. Only an address typed by hand
  would have met it. `navigateFallbackDenylist` now keeps the worker out of
  `/api/`, the line `vercel.json` draws for its rewrite, and out of any path
  that ends in a file extension: Vercel serves a file that exists before it
  consults the rewrite. No route of the app ends that way. The worker's image
  cache stops taking navigations as well: it is next in line after the
  fallback, and would have answered for the image paths the fallback now lets
  go, keeping whatever the server said for thirty days.

  The dev server could not show this, because the worker it generates falls
  back for `/` alone. `npm run smoke` now asks the built worker in a real
  browser: it must answer a navigation to `/dashboard`, and leave three others
  to the network, one under `/api/`, one to a text file and one to an image.
  Against the build as it was, it answered all four.

### Changed

- **Five row-level security policies read the caller's id once per query, not
  once per row.** The policies on `files`, `folders`, `profiles`,
  `shared_links` and `file_embeddings` compared a column with `auth.uid()`.
  On a sequential scan or a bitmap scan Postgres makes that call again for
  every row it reads. Migration `015` wraps it as `(select auth.uid())`, which
  Postgres computes once, before the scan. Who may read or write which row is
  unchanged, and nothing gets faster today: the largest of the five tables in
  production holds 41 rows. On a scratch Postgres 14 with 400 000 files,
  counting them went from 150 ms to 15 ms for an account that owns half of
  them, and stayed at 0.2 ms for one that owns 100. Production runs Postgres
  17.6, and its planner treats the call the same way. **Applied to
  production** on 2026-10-06. Afterwards an account still saw only its own
  rows, a row made out to someone else was still refused, and the end-to-end
  suite passed against the live database, 43 of 43.

## [4.7.4] — 2026-10-04

### Changed

- **React Router 6 → 7.** In 7, `react-router-dom` and `react-router` are a
  single package, `react-router`. The only change in the app is the import
  path, in 15 source files and 8 test files. 7 makes two v6 options the
  default: navigations wrapped in `startTransition`, and relative paths inside
  splat routes. Neither touches this app, which uses `BrowserRouter`, has no
  relative paths and no data APIs. The upgrade closes the only two advisories
  in production dependencies, neither of which this app could reach:
  - GHSA-wrjc-x8rr-h8h6, an open redirect through `<Link>` and `useNavigate`.
    Every navigation target here starts with a literal path.
  - GHSA-337j-9hxr-rhxg, in SSR hydration. Nothing here is server-rendered.

  The first load grows by 5.6 kB, to 428.9 kB of a 445 kB budget, and the
  unit-test log loses its 18 "Future Flag Warning" lines.

### Fixed

- **A folder name could vanish between typing it and pressing Create.** The
  dashboard gave the New Folder and Rename dialogs a new `inputs` array on
  every render, and Ionic's alert rebuilds its fields, along with what was
  typed in them, whenever that array changes. A render while a dialog was open,
  such as a query settling, emptied the field the button reads, while the text
  stayed on screen. New Folder then closed and created nothing, and Rename
  saved the old name. Reproduced in Chrome against Ionic 9.0.5. Both arrays now
  keep their identity, and New Folder stays open on an empty or blank name
  instead of closing on nothing. This was the flaky `e2e/folders.spec.ts` test,
  which failed once in twelve CI runs.

- **Files kept in Google Drive or Dropbox showed a broken preview, and a Drive
  share link opened nothing.** What those providers store is the address of
  their own viewer, not of the file. The file page drew it as an image, which
  came out broken, or framed it, which the provider and this app's policy
  both refuse. Such a file now says where it is kept and opens there.
  Google Drive's viewer also asks anyone but the owner to request access, so
  a share link from here would have looked like a share and opened nothing:
  the page no longer offers one, and `/api/share` answers 422 to a request for
  one. Dropbox stores a public link, so sharing a Dropbox file still works.
  Production holds no Drive or Dropbox files yet.

### Security

- **A stored path can no longer climb out of its owner's folder.** 013 checks
  that `files.storage_path` starts with the owner's prefix, but a prefix is
  only the front of a string, and the routes that act on the path turn it into
  a URL. A browser resolves `..`, reads `\` as `/`, decodes `%2e` and drops
  tabs and newlines before it fetches, so `users/<id>/../<other>/x` passed the
  check and could name another account's object once it became a URL. Whether
  any signer or storage would actually have served it was never established.
  It no longer has to be: `ownsStoredPath` refuses `.` and `..` segments,
  backslashes, `%`, `?`, `#` and control characters, and so do the R2,
  Cloudinary, share and indexer routes, which all ask it. No path the app
  creates contains any of them. Migration `014` adds the same rule as a
  constraint. All 37 hosted rows in production passed it before it was written.

## [4.7.3] — 2026-10-04

### Fixed

- **No PDF opened in its preview.** The file page shows a PDF in a frame
  pointed at the file's own URL, and the Content-Security-Policy added in 4.0.0
  allowed frames only from Stripe and Google sign-in. From 4.0.0 on, Chrome
  answered every preview with "This content is blocked", the demo's
  `welcome.pdf` included. `frame-src` now also names the three storages a PDF can
  be served from: this project's Supabase Storage, R2 and Cloudinary. Download
  was never affected, because it opens a new tab, which the policy does not
  govern. Nothing caught the regression: e2e runs on the dev server, which does
  not send the headers in `vercel.json`, and the policy's tests listed the
  origins of scripts, fonts and Stripe but none that serve files. They now list
  those too. The helper they use matched a wildcard host to one label, unlike
  Chrome, which matches any depth. It now matches any depth too, so R2's
  `<bucket>.<account>` host counts as allowed, as it is in the browser.
  Confirmed on production after deploy: a fresh demo account's welcome PDF
  opens in the preview.

## [4.7.2] — 2026-10-03

### Fixed

- **The Android shell could reach none of `/api`.** `capacitor.config.ts` sets
  `androidScheme: 'https'`, so the WebView's origin is `https://localhost` —
  and the CORS allowlist, its test and ADR 0010 all said `http://localhost`.
  Every call through the API failed its preflight: the demo, Cloudinary
  signing, R2, share links, search and account deletion. Sign-in and the file
  list go straight to Supabase, which is why the shell looked alive. Found in a
  review rather than on a device, and confirmed against production with a
  preflight from each origin.

- **A share link made in a native shell pointed at the phone.** `getAppUrl`
  built the URLs this API hands back on the request's `Origin`, which in a
  shell is `capacitor://localhost` — so the link opened nothing anywhere else,
  and a demo started in a shell seeded no files, because it fetched its assets
  from there too. `Origin` is now taken only when it is one of this
  deployment's own addresses — the production domain, the deployment URL and
  the branch URL, as Vercel provides them — or a dev server on this machine.
  Anything else gets the production URL. That also shuts the demo route to a
  request that merely claimed an Origin to point the seeding fetch at a host
  of its choosing.

- **The Stripe webhook believed the event instead of Stripe.** Each handler
  wrote what the subscription inside the event said, but Stripe does not
  deliver events in order and retries a failed delivery for up to three days.
  A late `customer.subscription.updated` saying "active" could put a cancelled
  account back on Pro for good; the late end of an old subscription could take
  Pro from someone already paying for a new one; a late `invoice.payment_failed`
  could mark past_due an account a retry had already paid for. Every event now
  only names the customer, and the webhook asks Stripe for that customer's
  subscriptions and writes what it holds now, by the same rules as before:
  active is Pro, past_due is recorded, cancelled with nothing live is Free, and
  an `incomplete` checkout changes nothing. Order and duplicates stop
  mattering.

- **Expired demo accounts left their images behind.** The demo route sweeps
  accounts older than a day before it opens a new one, and the sweep removed
  the first 200 Supabase Storage objects, the rows and the user — nothing else.
  Images go to Cloudinary by default, so everything a visitor uploaded stayed
  there, paid for and named by no row. The sweep now runs the same
  `eraseAccount` as `DELETE /api/account`: every configured provider by prefix
  and paged, then the rows, then the user. One account that will not go no
  longer stops the rest. The R2 and Cloudinary erasers moved from the deletion
  route to `lib/erase-providers.ts` so both routes share them.

## [4.7.1] — 2026-09-30

### Fixed

- **A share link could sign another account's file.** `/api/share` signs
  `storage_path` for R2 and Supabase Storage with the R2 keys and the
  service-role key, and it checked only that the row belonged to the caller —
  never what the row said. `files` is written by the browser, so an account
  could point a row of its own at another account's object and share it. The
  owner who revoked a link was not safe either: every recipient reads the full
  path in the signed URL they are handed, so a revoked or expired link could be
  replaced by a fresh one on a row of the recipient's own — a demo account is
  enough. The route now refuses to sign a path outside the row owner's prefix,
  with the same `ownsStoredPath` the indexer has used since 4.7.0.

- **Any account could delete another account's Cloudinary asset.**
  `/api/cloudinary/delete` accepted a `public_id` outside the caller's
  `users/<id>/` folder whenever one of the caller's own `files` rows named it —
  a fallback for accounts on dynamic folders. Those rows are the caller's own
  writing, and a `public_id` is in every delivery URL, shared links included.
  The folder alone decides now, and an account on dynamic folders gets a 403 it
  can see.

  Both are the class 4.5.0 closed for `download_url`, one column over, in code
  written before 4.7.0 gave the check a name. `migrations/013` puts the check
  on the table itself — `storage_path` must sit under the row owner's prefix
  for R2, Cloudinary and Supabase Storage — so the next route to read that
  column cannot forget it. **Applied to production** on 2026-09-30: the
  pre-flight found no row it would reject, a probe naming someone else's object
  was refused, and the chromium project of the end-to-end suite ran against the
  live database with the constraint in place. The R2 project, which that run
  left out, then caught a fixture the constraint was right to refuse:
  `resumable-upload.spec.ts` stubs R2 and had been inventing a key under
  `users/e2e/`, outside the test user's own folder. The stub now uses the
  signed-in user's folder, as the real route does.

### Security

- `brace-expansion` 5.0.9 → 5.0.12, in the lockfile only. Three
  denial-of-service advisories — GHSA-q2hr-2g5m-vwhr, GHSA-qhr7-859c-m2p7 and
  GHSA-6j4f-fj2g-mc7p — reached production dependencies through `@ionic/react`
  → `@stencil/react-output-target` → `ts-morph` → `minimatch`, and the audit
  step failed the build on them, as it is there to do.

## [4.7.0] — 2026-09-28

### Added

- **Search by meaning.** The searchbar gains a second mode: "By meaning" finds
  a file by what is in it rather than by what it is called, which is the only
  way to find the two thirds of this account's files that carry the name a
  camera gave them. A model writes one sentence about each file, that sentence
  becomes a vector, and Postgres ranks by distance with pgvector — inside the
  user's own rows, under RLS, from the browser
  ([ADR 0013](docs/decisions/0013-search-by-meaning-is-indexed-on-demand.md),
  migration `011`).

  Indexing is a button, not something an upload triggers: every description is
  a paid request, and this deployment hands an account to any visitor. Demo
  accounts are refused outright. Which models run is decided by which keys the
  deployment has — Claude and Voyage, or Cloudflare Workers AI on its free
  allowance, or neither, in which case the route answers `501` and the mode
  says so.

  The indexer reads only what the caller owns: a `files` row carries a path and
  a URL the browser wrote, and this route holds the service-role key, so both
  are checked against the prefixes the upload routes create before anything is
  signed or fetched.

- **A weekly ping that keeps the database awake.** A free Supabase project
  pauses after a week without traffic, and the live demo, the e2e suite and
  every screenshot in this repository point at it. `keepalive.yml` reads one
  row every third day.

### Fixed

- **Every dynamic API route had been unreachable in production since 31 August.**
  `vercel.json` carried an identity rewrite, `/api/(.*)` to `/api/$1`, and after
  a rewrite Vercel resolves the destination against exact output paths without
  expanding `[segment]` directories. `api/share` matched as a file and worked;
  `api/cloudinary/[action]`, `api/r2/[action]` and `api/ai/[action]` did not,
  so the catch-all below served `index.html` — which is why a `POST` to any of
  them answered `405` with no body. Cloudinary signing, every R2 operation
  including multipart, and the whole AI route were dead the moment those files
  were consolidated ([ADR 0008](docs/decisions/0008-two-actions-one-function.md)).

  Nothing caught it: the dev server resolves `[segment].ts` itself through
  `resolveHandler()` in `vite-plugin-dev-api`, and the e2e suite runs against
  that dev server rather than against the deployment. The last image uploaded
  to production went up in February, so the one path a person would have
  noticed was not being walked.

  The SPA catch-all now excludes `/api/`, and the identity rewrite is gone.

- **Two routes were one slow provider away from being killed mid-request.**
  Vercel gives a Hobby function ten seconds and this repository never said
  otherwise, but `/api/account/delete` walks Supabase Storage, R2 and
  Cloudinary before it deletes a row — measured at 6.4 s on an account holding
  a single file — and `/api/demo/session` creates an account, copies three seed
  files over HTTP and sweeps expired accounts on the way, measured three times
  in production at 3.7 s, 5.9 s and 7.6 s. Both now have sixty seconds; a route
  that hangs on Stripe or Cloudinary still dies quickly.

- **Every table in `public` was handed `TRUNCATE`, `TRIGGER` and `REFERENCES`
  to `anon` and `authenticated`**, and `profiles` also `INSERT` and `DELETE` —
  the Supabase default that 009 found on functions, one level up. None of it
  was reachable through PostgREST, and row-level security does not apply to
  `TRUNCATE` at all, which is what makes the grant worth taking back rather
  than arguing about (migration `012`).

### Changed

- **The account page opens on the account, not on a red button.** It was one
  box — "delete account" — so the first thing an account's own settings said
  to its owner was that they could destroy it. It now leads with the plan, the
  storage in use and a way to manage billing; deleting is a section that opens
  when asked, and still needs the word typed out. The billing button follows
  the same rule as every other one in the app — it is absent in the native
  shell, where App Store 3.1.1 does not allow it
  ([ADR 0012](docs/decisions/0012-the-native-build-sells-nothing.md)).

## [4.6.0] — 2026-09-06

### Added

- **The five client services that decide access, money and the quota.** Four of
  them were at zero and the fifth at 4.8% — the whole of `src/services` that a
  reviewer would ask about, and the reason the client coverage badge is red
  while the server one is not. Fifty-six tests later they read 92% to 100%, and
  `src/` goes from 46.2% to 52.8%.

  Behaviour, and specifically the behaviour where being wrong costs something:

  - **`billing.service`** — that an unknown profile falls back *down*. A read
    that fails, or a row that has not arrived yet, must never be taken for more
    room or more providers than the free tier; the difference between those two
    directions is a degraded experience versus giving the paid one away. Also
    that a 409 stays a `SubscriptionExistsError` all the way to the interface,
    because flattened into a generic failure it reads as "checkout is broken"
    and the honest answer — you already pay for this — is what stops someone
    buying a second subscription.
  - **`auth.service`** — where Google is asked to come back to, on each
    platform. This is the one that was actually broken in production for both
    shells: a custom scheme and the system browser on a device, a page and an
    in-place redirect on the web. Asserted against the real
    `NATIVE_AUTH_CALLBACK`, plus the property behind it — that it is a scheme
    and not a URL, which is the shape of the mistake that broke it.
  - **`share.service`** — that listing a file's links never asks for the token
    hash, and that a link id is encoded before it goes into a query string. An
    id carrying `&` truncates the parameter, and the DELETE then lands on a
    different link, or on none, reporting success either way.
  - **`account.service`** — the order. Signing out before the delete would throw
    away the only proof of who is asking; a failed delete that signs out anyway
    would log someone out of an account that still exists and still holds their
    files. Both directions are now held down.
  - **`r2.service`** — which path an upload takes either side of the multipart
    threshold, and that a 413 arrives at the interface as a 413 with the
    server's own sentence. A full quota is the one refusal a person can act on;
    flattened into "upload failed" it becomes a bug report.

  Two of these tests were wrong before they were right, and both because the
  test lied rather than the code: a file helper that capped its bytes at 1 KiB
  made the "large file" small, and an abort fired after a fake PUT had already
  finished proved nothing. Worth saying because a green test that exercises the
  wrong branch is the failure mode this whole exercise exists to avoid.

  `vitest.config.mts` now supplies `VITE_R2_BUCKET_NAME` alongside the Cloudinary
  cloud name, for the reason the comment there already gives: the service reads
  it at module load to answer `isConfigured()`.

  **What this does not yet cover**, so the claim stays honest: money and the
  quota are now closed end to end, and so is the app's own access — sign-in,
  share links, account deletion. Connecting a *third-party* provider is not:
  `googledrive-auth.service` is at 11% and `dropbox-auth.service` at 14%.

### Fixed

- **Two documents still naming version 4.4.0** after 4.5.0 shipped —
  `docs/store-submission.md` and `CLAUDE.md`. The store document no longer names
  a version at all, since the point it was making is about drift rather than
  about a number, and it now says plainly that bumping the native versions is a
  step in cutting a release. (The Release badge was never wrong: it resolves to
  v4.5.0, and GitHub was serving a cached copy through its image proxy.)

## [4.5.0] — 2026-09-06

### Fixed

- **The multipart upload path did not enforce the storage quota.** v4.0.0 moved
  the quota into the database precisely because the client had been the only
  thing guarding it. The resumable path added in the same release did not
  inherit the fix, and this is that story a second time on the road built after
  it.

  `presign-upload` puts `ContentLength` into the signed headers, so R2 refuses a
  body that is not the size the quota was checked against — its own comment says
  so. `multipart-create` checks the quota against the `size` in its body and
  then binds nothing: `UploadPartCommand` is signed without a `ContentLength`, a
  part may be any size, and `multipart-complete` assembled whatever arrived and
  answered 200. A create declaring one byte followed by a thousand parts is
  storage that is paid for and counted by nobody.

  `multipart-complete` now weighs the assembled object with `HeadObject`,
  re-checks the quota against that number, and deletes the object and answers
  413 when it does not fit — an object over the limit is billable and nothing
  comes back for it, since the browser is about to be told the upload failed.
  The response carries the measured `size` so the row records what was stored
  rather than what was promised.

  **Applied to production**, along with `migrations/009` and `010`, and the
  native deep link `com.cloudstorage.app://auth/callback` was added to Supabase's
  redirect allow-list — Google sign-in had been failing in both shells because
  the one setting the code's own comment asks for had never been made. The
  minimum password length went from 6 to 8; the HaveIBeenPwned check that
  belongs beside it is a paid-plan feature and the API refuses it with a 402,
  which is why it was off in the first place.

  What this does *not* close is the row itself. `files` is written by the
  browser under RLS, so the trigger still sums a number the account chooses;
  moving that write server-side is a larger change than this one and is not
  disguised as part of it. What is closed is the half that costs money: bytes
  actually sitting in the bucket, past a limit, with nothing to notice them.

- **A stored cross-site scripting hole in share links.** `files.download_url` is
  written by the browser under a policy that lets an account write anything into
  its own row; `FileMetadataSchema` had dropped its `.url()` check with a comment
  saying it rejected long signed URLs; and there was no constraint on the column.
  `/api/share` then returned that value **verbatim** for every provider that
  stores a delivery URL rather than a private object — Cloudinary, Google Drive
  and Dropbox — and `SharedFile.tsx` made it the `href` of the Download button.

  So a `javascript:` URL saved against one's own file and shared through
  `/s/<token>` was script running on this origin, in the recipient's session.
  The Content-Security-Policy does not stop that: `script-src` carries
  `'unsafe-inline'`, and that directive is what governs `javascript:` URLs.
  Ten of the twenty rows in production are Cloudinary, so the path was live.

  Fixed in three places, because two of them are code and code paths gain
  entrances: `lib/safe-url.ts` allows `http:` and `https:` and nothing else;
  `api/share.ts` refuses to hand out anything that fails it; `SharedFile.tsx`
  asks again before rendering. `migrations/010` adds the CHECK constraint that
  PostgREST cannot be talked past — all twenty existing rows are `https`, so it
  validates without a rewrite. **Not applied to production yet.**

  A scheme allowlist rather than a denylist for `javascript:`: a denylist has to
  be right about every scheme a browser will navigate, including the ones with
  whitespace and control characters in the middle that `new URL()` normalises
  away. `lib/safe-url.test.ts` covers exactly those.

### Added

- **A `LICENSE` file, which the badge had been promising since v1.** The README
  carries an MIT badge, `package.json` says `"license": "MIT"`, and the licence
  section links to `LICENSE` — a file that did not exist, so the link was dead
  and GitHub's own sidebar reported no licence at all.

  That is not cosmetic. Without the file the default applies, which is all
  rights reserved: the repository was describing itself as "Open-source" in its
  GitHub description while granting nobody the right to use any of it. The text
  is the standard MIT one, matching what three other places already claimed.

- **Tests for the one route with no undo.** `api/account/delete.ts` was 52.5% of
  its statements and two of its six functions — the least covered of anything
  that decides access, money or data, and the only handler that destroys a
  person's account on request.

  What had been tested was the handler; `eraseAccount` was mocked, so everything
  the handler *builds* was not. That is the half where a bug is silent: the R2
  objects are listed from the bucket rather than derived from the `files` rows,
  precisely so an upload that half-failed leaves nothing behind — which also
  means nothing in the system would notice if the walk stopped after one page
  and reported success. Now covered: the continuation token is followed to the
  end, deletes are split into requests of at most 1000 keys, the prefix is the
  account being erased, and Cloudinary is asked for both `image` and `raw`,
  which are separate namespaces there. Also which providers get erased at all —
  an unconfigured one is left out on purpose, and a configured one left out
  would be bytes surviving a deletion with `failures` empty, because nothing was
  tried. 97.5%, six functions of six.

  One of those tests exists because writing the others found the reason for it.
  The limiter allows five attempts an hour and keys on the client IP, which is
  `'unknown'` for any request with no `x-forwarded-for` — so every test in the
  file shared one bucket and the sixth `DELETE` would have started answering 429
  whatever it was testing. Each test now comes from its own address, the same
  reasoning as one account per test in the e2e suite.

### Changed

- **The native shells stop claiming to be version 1.0.** `MARKETING_VERSION` in
  the Xcode project and `versionName` in `android/app/build.gradle` had been left
  at the Capacitor default through four releases, so a store submission would
  have gone out as version 1.0 of an app this repository called 4.4.0. Both now
  track the release and read 4.5.0 — neither is derived from `package.json`, so
  keeping them in step is a step in cutting a release rather than something the
  build does. The build counters beside them are a different number and stay at
  1: they increment per upload, not per release, and nothing has been uploaded.

- **A rate limit on the two billing routes.** `create-checkout` and
  `create-portal` were the only authenticated routes with none. Neither is
  destructive, which is presumably why they were skipped, but each call is a
  round trip to Stripe and the first checkout a user reaches creates a customer
  record — in an account this project does not control. `BILLING_LIMIT` is six a
  minute, keyed on the user rather than the address, since the route is
  authenticated and a shared office should not share an allowance.

  The existing tests for both routes signed every case in as `user-1`, so adding
  the limit made three of them fail — the same shared-key trap as above, found
  twice in one afternoon. Both files now mint a caller per test.

- **`@vercel/node` 10 → 12.** This does *not* clear the three high-severity
  advisories that reach it through `undici` and `path-to-regexp`: every version
  from 2.1.1 onward is in range, and npm's suggested fix is a downgrade to
  3.0.1. The package is a devDependency carried for `VercelRequest` and
  `VercelResponse` alone, `npm run audit:prod` stays clean, and the CI gate that
  reads production dependencies is unaffected. Recorded here so the next person
  to run `npm audit` does not go looking for a fix that does not exist.

- **`migrations/009` pins two `search_path`s and takes back three grants.**
  `handle_new_user` had no pinned path — not exploitable here, since the one
  table it touches is fully qualified and no role holds CREATE on `public`, but
  the second of those is a property of the current grants rather than of the
  function. Running Supabase's own linter afterwards found a second function in
  the same state, `handle_updated_at`, which the first pass had missed because
  it is not SECURITY DEFINER.

  The same linter reported what no amount of reading the migrations would have:
  `handle_new_user`, `handle_updated_at` and `enforce_storage_quota` all carry
  `anon=X` and `authenticated=X` — the default a function inherits when nobody
  writes a REVOKE. Probed against production: PostgREST answers 404 for the
  first two (a function returning `trigger` has no callable signature) and
  Postgres itself refuses the third. Nothing is exploitable. What makes it worth
  a migration is `recount_storage_used`, which is granted to `postgres` and
  `service_role` only and answers 401 — that is the posture all of them should
  have had, and three of them differ from it by accident rather than by
  decision. Proved on the CI project, including that sign-up still creates a
  profile row afterwards. **Not applied to production.**

## [4.4.0] — 2026-09-06

### Added

- **`docs/store-submission.md`** — what an App Store and Play submission would
  need, decided once rather than invented at the keyboard with a review deadline
  in front of you. It carries the App Privacy and Data safety answers with the
  file each one is derived from, the asset sizes, and the two review notes worth
  handing Apple: that the demo account is on the login screen, and that the
  missing upgrade button is deliberate rather than broken.

  Its useful half is what it says is *blocked*. Sign in with Apple cannot be
  written speculatively — the Services ID and the `.p8` key exist only inside a
  paid developer account — and a personal Play Console account must run a closed
  test with twelve testers for fourteen days before it may apply for production.
  That second one is calendar time, so it is the thing to start first if Android
  publication is ever wanted.


- **CodeQL and gitleaks, in their own workflow.** `npm run audit:prod` already
  covers published advisories in what ships; neither of these does that.

  CodeQL reads this project's own code for the classes of bug an advisory never
  mentions, because nobody else wrote it. It runs the `security-and-quality`
  suite rather than the default, since the extra rules are the ones about code
  that is merely wrong rather than exploitable — which is most of what a
  reviewer would have said.

  gitleaks reads the *history* for credentials, at full clone depth: a secret
  removed in the next commit is still in the repository. Not hypothetical here —
  v3.1.0's postmortem is an anon key that sat in three environments for 221
  days, and what let it last was that nothing ever looked. Run before committing
  the check: clean across 132 commits, which is the answer worth having on
  record rather than assumed.

  The binary, not `gitleaks/gitleaks-action`: the tool is MIT, the action is
  under a commercial EULA that happens to be free for public repositories, and
  taking the licensed wrapper for a one-line invocation buys a licence question
  and some telemetry in exchange for nothing. Pinned to 8.30.1 — "latest" in a
  security check is the check changing underneath you.

  Both run weekly as well as on a diff, because advisories and rules move
  without this repository changing.

- **Two coverage badges, not one.** The numbers were already printed into the
  Actions run summary and read by nobody who did not open it. They are now on
  the README.

  Two, because `scripts/coverage-summary.js` already refuses to blend them and
  says why: the handlers and the React layer are covered by separate suites in
  separate runtimes, and one percentage hides which half a pull request moved.
  A single badge would do that to a reader who never opens the run, and it would
  flatter the figure — the server half is the half that decides access, money
  and quota, and it is at 90.9%. The client badge reads 32.7% and is red, which
  is the point: `src/pages` has no tests at all, about six hundred statements.
  An average would read ~48% and sound fine.

  Published to an orphan `badges` branch that nothing builds from. shields.io
  reads whatever `raw.githubusercontent` serves, so a branch is enough — and a
  branch nothing builds from cannot start a loop, which committing a badge to
  `main` would. No gist and no third-party coverage service: both would work,
  and both would put a 120-byte file somewhere this repository does not control.

  The orphan is built in its own repository under `RUNNER_TEMP`. The first
  version did it in the checkout — `git checkout --orphan` and `git rm -rf .`,
  which is a correct way to build an orphan commit and a catastrophic way to
  treat a working tree other steps still need. It deleted the repository out
  from under Lighthouse, which failed with exit 254 a tenth of a second after
  starting, on `main`, after the badges had already published.

- **The four pages nobody tested.** `src/pages` was 0% of 684 statements — the
  largest untested thing in the repository, and the reason the client coverage
  badge is red. Thirty-one tests later it is 40.8%, and `src/` overall goes from
  33.6% to 44.0%.

  Behaviour, not markup, which is what those files are actually made of:

  - **Upload** — that the queue is sequential, asserted by counting uploads in
    flight rather than by reading the code; that one refused file does not
    strand the nine behind it, which is the entire reason the page has a queue;
    that pausing stops the walk instead of marking the file broken; and that it
    refuses to navigate away while anything failed, because leaving hides the
    error next to the file it belongs to.
  - **Dashboard** — the storage meter, the only number here a user is asked to
    act on: read off the profile rather than a constant, honest about how far
    over the limit an account is, and falling back to the free tier before the
    profile arrives rather than reading as an account with no room.
  - **FileView** — that Copy mints a share link rather than handing out
    `download_url`, which is either permanent and unrevocable or dead in an
    hour; and that pressing it twice reuses the first link instead of leaving
    two live tokens for one file.
  - **Login** — that a wrong password stays on the form and says so, that the
    demo account explains a refusal instead of being a button that does nothing,
    and that either request in flight locks the card, since two sessions opened
    at once would race to write the same auth store.

  Where jsdom stops, the tests say so rather than mock their way to a green test
  of nothing. `IonAlert` and `IonModal` mount their contents through Ionic's own
  runtime, which does not run under jsdom, so what happens *after* a
  confirmation is pressed is asserted in `e2e/file-lifecycle.spec.ts` against a
  real browser. What the unit tests claim is the half they can see: that neither
  a delete nor a rename happens on the tap that opens the sheet.
### Changed

- **ESLint 9 and a flat config.** ESLint 8 went out of support in October 2024
  and `.eslintrc.cjs` went with it. `eslint.config.mjs` replaces it, and
  `typescript-eslint` 7 → 8.69, `eslint-plugin-react-hooks` 4.6 → 7.1 come along
  — the last of those brings the React Compiler rules, which is the reason to
  take the major rather than a side effect of it.

  **ESLint 10 was the target and is not what shipped.** `eslint-plugin-react`
  and `eslint-plugin-jsx-a11y` both cap their peer range at `^9`, and neither
  has a release that says otherwise. Installing over that is a claim to npm that
  something was tested together when it was not; 9.39.5 is the newest version
  both plugins actually name, and it is on the supported side of the line. ADR
  0011 already says majors are taken by hand, with reasons — this is one.

  The migration also nearly widened what gets linted without saying so. A flat
  config with no `files` key applies to plain `.js` too, so the five presets
  pulled in the six build scripts and `lighthouserc.js` for the first time: 76
  errors, every one of them `no-undef` on `process` and `require` in files that
  are CommonJS on purpose. They are attached through `extends` under a
  TypeScript-only `files` now, so the scope is exactly what `--ext ts,tsx` gave.
  Linting those scripts is worth doing; it is not this change.

  What the compiler rules found, once the noise was gone, was four real things:

  - **`useAnalytics`** kept a ref "to maintain stable function references"
    around `trackPageView`, which is declared at module scope and has one
    identity for the life of the module. The ref guarded nothing and was
    reassigned on every render, which is the thing React asks you not to do.
  - **`Upload`** mirrored the queue into a ref during render. The runner only
    reads it after an `await`, so the mirror now happens in an effect and the
    first read comes from state — which is, by definition, the queue the click
    was made against.
  - **`useOfflineQueue`** declared `[user?.id]` as its dependency while the body
    reached through `user`. The compiler inferred the whole session object and
    refused to keep the memoization: the callback was being rebuilt on changes
    to fields it never read.
  - **`DropboxCallback`** set "no authorization code received" as state from
    inside an effect. Whether the URL has a code is known while rendering, so
    the page was drawing "Connecting…" once and then immediately redrawing the
    failure. Only the exchange itself was ever asynchronous.

- **`noUncheckedIndexedAccess`.** `tsconfig.json` already had `strict`,
  `noUnusedLocals`, `noUnusedParameters` and `noFallthroughCasesInSwitch`. This
  is the flag that separates turning `strict` on from knowing what `strict` does
  not catch: `arr[0]` is typed as present when the array may be empty.

  Seventy-four sites, and the fourteen in shipping code were not all
  ceremony. `lib/rate-limit.ts` read `times[0]` behind a length check the
  compiler cannot follow; `lib/supabase-key.ts` reached `parts[1]` around one;
  `multipart.upload.ts` assigned `fresh.url` from a re-sign that can come back
  empty — where the original expiry error is the more useful thing to raise
  anyway. `ProviderSelector` is the one that shrank: its `Record<string, …>`
  annotation had widened the keys to `string`, which is why the five provider
  names had to be written out twice, once as the map and once as the render
  order. `satisfies` keeps them literal, and the second list is gone.

- **A CI step that type-checks the tests.** Adding a strictness flag to a tree
  half of which nothing enforces is theatre. `npm run build` checks what ships —
  `tsconfig.build.json` excludes `**/*.test.ts` and `**/*.test.tsx` by name, and
  `tsconfig.api.json` never sees `src/` or `e2e/` at all. Nothing read the unit
  tests, the Playwright specs or `playwright.config.ts` for types.

  Two errors had been sitting in that gap: a fixture missing a required
  `userId`, and a `vi.fn` widened past the signature it was being passed to.
  Both showed as red in an editor and neither could fail a build. `npm run
  typecheck` now runs `tsconfig.json`, and CI runs it after the build.

- **Vite 8 and Vitest 5.** Three majors on the bundler, one on the test runner,
  with `@vitejs/plugin-react` 4 → 6, `vite-plugin-pwa` 1.2 → 1.3 and
  `@types/node` 20 → 22 — those types had been describing a runtime one major
  behind the Node 22 that CI and everything else actually run.

  Vite 8 builds through Rolldown rather than Rollup, which makes the chunk split
  in `vite.config.mts` the thing to check first: its own comment records that
  getting it wrong is a blank page in the browser and in the native shell, and
  that `npm run dev` cannot show it. The split survived — React, react-dom and
  the router in one chunk, Sentry's reporter still off the critical path per ADR
  0005 — and `npm run smoke`, which is the check that would catch it, renders
  the built bundle with no console errors.

  Measured before and after, which is what ADR 0011 asks for:

  | | Before | After |
  | --- | ---: | ---: |
  | First load (gzip) | 432.2 kB | 415.0 kB |
  | Largest chunk (`ionic`) | 248.7 kB | 244.4 kB |
  | All assets | 527.0 kB | 508.2 kB |

  Headroom against the first-load budget goes from 12.8 kB to 30.0 kB, which
  matters more than the saving itself: the next major has room to land in.

  Two things had to be settled to get there. `@vitejs/plugin-react@6` is the
  only line that supports Vite 8, and it carries an optional peer chain ending
  at `@babel/core@8`, while `vite-plugin-pwa` pulls `workbox-build`, which pins
  `@babel/core@7`. The chain's own range allows either, so `overrides` pins
  `@babel/plugin-transform-runtime` to its 7.x branch — a subtree this project
  never activates, since it passes no `babel` option. And the root configs are
  now `vite.config.mts` and `vite-plugin-dev-api.mts`: Vite 8 warns on every
  start that ESM in a file loaded as CommonJS will stop working, and `.mts` is
  what `vitest.config.mts` already did.

## [4.3.0] — 2026-09-05

### Added

- **An account can be deleted, from inside the app.** Both stores require it of
  anything that lets a person sign up — Apple in guideline 5.1.1(v), Google in
  its account deletion policy — and neither accepts a support address or a
  deactivation. There was no way to do it at all: `grep` for a deletion path
  found only the sweep that retires demo accounts.

  `/account`, reached from the dashboard header, shows which account is signed
  in and deletes it behind a typed confirmation. `DELETE /api/account/delete`
  does the work, because most of it is beyond what a browser is allowed to do:
  `auth.admin.deleteUser` needs the service-role key, and the R2 and Cloudinary
  credentials never leave a function.

  The order is the interesting part. `files.user_id` and `folders.user_id` are
  plain UUID columns with **no** foreign key to `auth.users` — only `profiles`
  and `dropbox_connections` cascade — so deleting the account first would strand
  every row and every byte it owns, invisibly: the rows stay, RLS keeps matching
  them against an `auth.uid()` nobody will present again, and the storage stays
  paid for. Bytes go first, then rows, then the user. Each provider stores under
  a per-user prefix, which is what makes that possible without walking the rows
  — and walking the rows would miss objects whose upload half-failed.

  Storage failures are collected and reported rather than thrown: someone who
  has asked to be deleted must not be left with an account because one bucket
  was briefly unreachable. A failure to delete the *user* does throw, because
  that is the part the request was actually for.

  What it cannot reach is documented in the README rather than shown in the
  flow: files the app placed in the user's own Google Drive or Dropbox stay
  there. They live in storage the person controls, put there with their own
  OAuth grant, and the app holds no standing authority over either.

- **An Android app, built and run** — `android/` is in the repository and the app
  launches on a Pixel 7 emulator. The README had promised Android since v1, and
  the last release had to say honestly that it had never been built. Now it has.

  It needed one native thing iOS already had: an `intent-filter` for
  `com.cloudstorage.app://auth/callback`, which is how Android declares what
  `CFBundleURLTypes` declares on iOS. Without it Google sign-in leaves and never
  comes back. Everything else carried over untouched — `apiUrl()` had already
  solved the relative-`/api` problem for both shells, which is the payoff of
  having solved it properly once.


- **The four Capacitor plugins that had been sitting in `package.json` unused
  since v1 now do something.** They were worse than absent: they read as native
  support that did not exist, and they left the shell indistinguishable from the
  website it wraps — which is what App Store guideline 4.2 turns down.

  `Share` puts a link into the system sheet, where a person expects it to go,
  instead of a clipboard they then have to paste somewhere; the clipboard stays
  as the fallback for any device that reports no sheet. `Keyboard` sizes the
  body rather than the whole WebView, so a focused field no longer takes the
  header off the top of the screen. `Haptics` answers the one tap in the app
  that starts something irreversible. `StatusBar` follows the theme, and follows
  it again when the OS changes it while the app is open.

  Everything is behind one `Capacitor.isNativePlatform()` check rather than
  behind caught errors — a caught error is indistinguishable from a plugin that
  is genuinely broken.

### Fixed

- **The sign-in gradient stopped short of the top edge on a phone.** It was
  painted on a `div` inside `ion-content`, and the safe-area inset lands on the
  scroll container — so the child began below it and a strip of the page's own
  background showed above. It is now `ion-content`'s own `--background`, which
  covers the inset too. Free on the web, where the inset is zero.

- **`StatusBar.setOverlaysWebView` was being called on Android, where it does
  nothing.** It is implemented with the `SYSTEM_UI_FLAG_*` constants, which
  stopped having an effect at API 35; the call is gone rather than left reading
  as though it worked. What actually decides edge-to-edge there is Capacitor's
  own `SystemBars`: given `viewport-fit=cover` in the viewport meta — this app
  has it — and a WebView at or past version 140, it hands the insets to CSS.
  Below 140 it insets the WebView on purpose, working around a Chromium
  safe-area bug. That is what the band across the top of
  `docs/screenshots/android-login.png` is: the Android 15 emulator image ships
  WebView 124. Nothing in the app can override it, and nothing should try.

- **A black band across the top of every screen on iOS**, found by running the
  build rather than by reading it. `StatusBar.setOverlaysWebView(false)` is the
  reflex carried over from Android; on iOS it insets the WebView and fills the
  gap with the window background, so the login gradient ended under a black
  stripe with no clock in it. The call is gone. Ionic already derives
  `--ion-safe-area-top` from `env(safe-area-inset-top)` and every `ion-header`
  pads itself by it, which is the mechanism that was being replaced by a worse
  one.

  The login page then needed the other half: it is a deep indigo gradient in
  both themes, so following `body.dark` put dark glyphs on a dark ground in the
  light theme and the clock vanished. It now asks for light glyphs on entry and
  restores the theme's own choice on the way out.

### Changed

- **The native build no longer offers a way to buy anything.** App Store
  guideline 3.1.1 requires digital content consumed inside an app to be sold
  through In-App Purchase, and Pro storage is that; the rule also covers buttons
  and links steering the user to buy it elsewhere, so redirecting the plans page
  would not have satisfied it. All three routes into billing — the plans page,
  the dashboard header button that is its only permanent entry, and the banner
  at 80% of quota — now ask one predicate, `billingIsOffered()`, which is false
  in a Capacitor shell whatever `VITE_BILLING_ENABLED` says.

  A runtime check rather than a second build, for the reason `apiUrl()` is one:
  a single `npm run build` makes both bundles, and a second configuration is a
  second thing to keep in step — one whose first symptom, out of step, is a
  rejection weeks later.

  The cost is stated rather than hidden: someone who fills 500 MB in the app
  cannot buy more from inside it. They can on the web, with the same account.
  [ADR 0012](docs/decisions/0012-the-native-build-sells-nothing.md) has the
  reasoning, including why In-App Purchase is deferred and not refused.

- **There is one deployment of this app again.** A second Vercel project,
  `cloud-storage-app-ionic`, had been serving a build from before v3.0.0 at a
  hostname four characters from the real one — publicly, answering 200, with one
  of the seven security headers the live deployment sets and no CSP at all. It
  had not deployed in 102 days while the repository took 40 commits, so it was
  no longer connected to anything; it simply kept answering.

  It also held five environment variables, one of them a Cloudinary API secret
  that had sat on an unwatched project for 254 days. **That secret should be
  rotated regardless** — deleting the project removes the surface, not the
  history.

  Deleting it touched nothing: the live app is a different project, no custom
  domain in the account pointed at the old one, and nothing in this repository
  ever linked to it. `cloud-storage-app-ionic.vercel.app` now answers 404, and
  the live deployment still answers 200 with all seven headers.

- **The end-to-end suite stopped writing to the production database.** The four
  Supabase secrets in GitHub Actions had pointed at the project the app serves
  since they were set in August, so every push minted real users next to real
  ones, and a run that died before its `afterAll` left them there. They now
  point at `cloudstorage-ci`, a second free-tier project that exists for nothing
  else.

  It is the same schema by construction — `migrations/` applied in order, 000
  through 008 — and by check: columns, indexes, triggers and RLS policies were
  diffed against production and came back identical, 40 columns, 16 indexes, 2
  triggers and 4 policies on each side. That is worth more than the isolation it
  buys, because it is the first evidence that `migrations/` describes the whole
  database rather than most of it — and the `early_access` table dropped in this
  same release was the standing proof that it had not.

  The full suite passes against it: 41 tests, three projects, 1.2 minutes.

### Removed

- **Two production dependencies that nothing imports.** `@sentry/tracing` has
  zero occurrences outside `package.json` — it was superseded by `@sentry/react`
  (already installed, and what `src/observability/` actually uses) and abandoned
  upstream two majors ago.

  `esbuild` was pinned into `dependencies` in February to fix a Vercel build,
  and it fixed the wrong thing: the break came from a hand-pinned
  `@esbuild/darwin-arm64` — a macOS-only binary in a Linux build — and the
  remedy was to stop declaring the binary, not to declare the compiler. Nothing
  in `src/`, `api/` or `lib/` imports it, and Vite never used the root copy
  anyway: it resolves its own nested `esbuild@0.21.5`, while tsx and Vitest
  bring theirs. Each of them installs the right platform binary through
  `optionalDependencies`, which is the mechanism the pin had been substituting
  for.

  The audit is the measurable part: production dependencies go from 106 to 100,
  and the one `low` advisory — a development-server file read, in a compiler
  that never reached production — leaves the production report entirely. It
  reads **0 critical, 0 high, 2 moderate, 0 low**; the two moderates are
  `react-router`, which needs the v7 migration and is named in the README.

  It also settles Dependabot #39, which had been held open since August because
  the policy in [ADR 0006](docs/decisions/0006-dependabot-skips-majors.md) calls
  `0.27 → 0.28` a major. There is no longer a direct dependency to bump.

- **The `early_access` table, which existed in production and nowhere else.** A
  Pro-plan waitlist — email, status, notes — created by hand in the dashboard
  for a feature that was never built; billing shipped in v3.0.0 as Stripe
  Checkout with no waitlist in front of it. It held 0 rows, had 0 references in
  `src/`, `api/`, `lib/` or `e2e/`, and 0 lines in `migrations/`.

  It was also accepting an anonymous `INSERT`, and the policies said so outright
  rather than only the 201 an audit had got out of PostgREST on 2026-09-04:
  **two** identical `FOR INSERT TO public WITH CHECK (true)` policies, alongside
  **two** identical `SELECT` policies gating reads on a personal address written
  into the policy body. Duplicated because the table was created by hand, twice,
  in the dashboard. Unauthenticated writes into a table nobody reads is the shape
  a spam sink takes, and nothing would ever have noticed.

  A pair of RLS policies would have closed that and left a table in the schema
  that no code opens. `migrations/008_drop_early_access.sql` drops it instead,
  and carries the description of what it was — which a `DROP` typed into the
  dashboard would not have left behind. Applied to production on 2026-09-05: the
  table and all four policies are gone, PostgREST answers `PGRST205` for it, and
  the five tables the app actually uses are untouched.

## [4.2.0] — 2026-09-05

### Changed

- **React 19 and Ionic 9**, taken together because Ionic 9 is the release that
  supports React 19, and taken by hand under
  [ADR 0011](docs/decisions/0011-majors-are-taken-by-hand.md). Not one line of
  application code had to change: types, lint, 621 unit tests and 41 e2e are
  green on the upgraded tree, and the unit suite runs in the same six and a half
  seconds it did before.

  One selector had to change: Ionic 9 sets component props as properties rather
  than attributes, so `ion-input[type="email"]` now matches nothing while
  `host.type` is still `'email'`. Attributes the DOM itself reflects — `slot`,
  `aria-*`, `title` — are unaffected, which is why nothing else in the suite or
  the stylesheets moved.

  It cost **22.4 kB gzip** on the first load — react-dom 19 is 18.4 of it and
  Ionic 9's move onto `@lit/react` the remaining 6.9 — so the bundle budgets go
  from 420/250/520 kB to 445/260/540. Raised once, deliberately, with the figure
  written down: the check earned its keep by putting that number in front of
  someone at the moment they could still decide whether to pay it.

### Fixed

- **The unit suite was testing Ionic's server build.** Ionic 9 builds its React
  components on `@lit/react`, which ships two copies — a browser one that
  attaches properties and event listeners in `useLayoutEffect`, and a node one
  for server rendering that attaches nothing at all. Vitest runs in node even
  under a jsdom environment, so it resolved the second, and every Ionic control
  rendered as markup that answered no events: four searchbar tests failed while
  the same interaction passed in the e2e suite, which drives a real browser.

  The jsdom project now resolves the `browser` condition — on `ssr.resolve` as
  well as `resolve`, because Vitest transforms modules through Vite's SSR
  pipeline and that has a condition list of its own.

- **The login page no longer scrolls on a laptop.** The card is 799px tall and
  a MacBook with a bookmarks bar showing gives it 720, so the wordmark went off
  the top and a scrollbar appeared — the demo entry, 78px of it, was what
  finally pushed it over. Spacing is trimmed below 820px of viewport height and
  left alone above it: a login form that is merely compact still reads as
  designed, one that scrolls reads as broken. An e2e test now measures the page
  at 1440×720, because every element on it was added one at a time and none of
  them was the one that broke it.

- **The dependency audit no longer fails the build because npmjs.com was
  down.** `npm audit --audit-level=high` exits 1 when it finds a vulnerability
  and exits 1 when the audit endpoint answers 503 — which it did twice in one
  day, both times on a required check. A check that turns red on someone else's
  uptime gets re-run without being read, and a check nobody reads is the same as
  no check. It now asks for JSON and tells the two apart: a report is acted on,
  an unreachable registry is retried three times and then reported as
  not-checked, because "could not check" is not "vulnerable". The moderate and
  low counts, which the old command swallowed, are printed either way.

## [4.1.0] — 2026-09-04

### Added

- **An iOS app, built and run rather than promised.** The README had offered
  iOS and Android in three places since v1 and no repository had ever contained
  either project. `ios/` now exists, and the app launches on an iPhone 17
  simulator under iOS 26.5. Capacitor went from 6.2.1 to 8.5.1 to get there —
  the 2024 template predates Xcode 16's script sandboxing — which also moved
  plugin distribution from CocoaPods to Swift Package Manager.
- **`VITE_API_ORIGIN`, and an `apiUrl()` that knows when to use it.** Eleven
  calls named their route with a path — right in a browser, where the page and
  the functions share a deployment, and a 404 in a Capacitor WebView, which
  serves the page from `capacitor://localhost` and resolves that path against a
  local file server. The demo account, the Cloudinary signature, all of R2 and
  with it resumable uploads, Stripe, share links and Dropbox were every one of
  them broken in the shell. The web build is unchanged: the origin is applied
  only when `Capacitor.isNativePlatform()` says so, so a preview deployment
  still calls its own copy. See [ADR 0010](docs/decisions/0010-the-native-shell-has-its-own-origin.md).
- **CORS for the two shell origins**, `capacitor://localhost` and
  `http://localhost`, by name rather than by `*` — these routes read bearer
  tokens and open Stripe sessions. The preflight is answered before the code
  that expects an `Authorization` header, since a preflight never carries one.
- **Sign in with Google on a device**, through the system browser and back
  through `com.cloudstorage.app://auth/callback`. `redirectTo` was
  `window.location.origin + '/dashboard'`, which on a device is an address
  neither Google nor Supabase will accept — and Google refuses to sign anyone
  in inside an embedded WebView regardless. Needs the callback listed in
  Supabase's URL configuration to work end to end.
- **A smoke test that opens the built bundle in a browser** (`npm run smoke`),
  in CI beside the bundle-size check. See below for what it was written for.

- **Accessibility is now asserted on the rendered DOM**, at WCAG 2.1 A and AA,
  by `@axe-core/playwright` — the login page, the dashboard with folders and
  files on it, the upload page with a queue, the file view and the plans page.
  `eslint-plugin-jsx-a11y` reads the source and Lighthouse audits the built
  shell, which behind a login form is an empty page and two static documents;
  everything the app actually is had been checked by neither.
- **A Playwright project at phone size** (Pixel 7), carrying the checks whose
  subject is the phone: that nothing scrolls sideways, that the primary action
  answers a tap and not only a mouse, and that the layout at that width is as
  accessible as the wide one. Its own project rather than a second pass of the
  whole suite, which would double the run to repeat assertions the desktop
  project already makes.

### Fixed

- **A blank page from the production build**, in the browser and in the app
  alike. `manualChunks` put `react-dom` and the router in a `react` chunk and
  left React itself to fall through to `vendor`; that only works while Rollup
  happens to evaluate `vendor` first, and adding a dependency was enough to
  reverse it. react-dom then read `__SECRET_INTERNALS_…` off an uninitialised
  binding and rendered nothing.

  Worth the entry for how it hid rather than for the fix, which is one regular
  expression. Lint, 621 unit tests, the whole Playwright suite and the bundle
  budgets were green on a build that painted nothing: `npm run dev` serves
  unbundled modules, so the chunk split is inert there, and the e2e suite runs
  against that dev server. No check in this repository had ever executed the
  file the browser downloads. One does now.

- **A delete button nested inside the button that opens the file.** Each row was
  a `div` with `role="button"` wrapped around an `ion-item`, which broke three
  things at once: a list whose children were not list items, a list item with no
  list above it, and one control inside another — undefined for a screen reader,
  and unreachable by keyboard in the order the layout implies. The row is now
  the list item, and the two actions are siblings: a button stretched over the
  row to open it, and delete beside it. The folder cards had the same shape and
  the same fix.
- **Thirty-five icons announced as unlabelled images.** `ion-icon` renders with
  `role="img"`, so every decorative one was an image with no alternative text.
  They carry `aria-hidden` now.
- **Six buttons with no accessible name**, all icon-only: sign out, the plans
  link, up-one-folder, delete on a file row, and the three back buttons on the
  file page. They had `title`, which is a tooltip for a mouse and not a name for
  the native button inside Ionic's shadow DOM.
- **Progress bars and spinners with nothing to announce.** A spinner that
  replaces a button's label leaves the button nameless while it works.

### Changed

- **The dependency policy has a second half**, written down in
  [ADR 0011](docs/decisions/0011-majors-are-taken-by-hand.md): Dependabot skips
  majors, and majors are taken by hand, one family at a time, with the test
  suite as the evidence. Capacitor 6 → 8 was the first one under it.

## [4.0.0] — 2026-09-04

### Added

- **A demo account, without signing up.** "Just looking? Open a demo account" at
  the foot of the login page mints a private account seeded with a few files and
  sweeps it after 24 hours. It is a real account — same RLS, same quota, same
  Stripe test-mode checkout — because a demo on a different code path stops
  proving anything.
- **A way to find a file.** A search box, six orderings and a filter by type,
  every one of which changes the query rather than the page already on screen —
  the dashboard loads fifteen rows at a time, so a filter applied in the browser
  would search whatever happened to be loaded. Search terms are escaped for
  `ilike`: `%` and `_` are wildcards, so looking for `report_final.pdf` also
  found `reportXfinal.pdf`, and looking for `50%` found everything.
- **Folders that can be walked.** `folders.parent_id` has been in the schema
  since migration `000` and nothing in the interface used it: there was one back
  arrow, and from two levels down it went to the root rather than to the folder
  above. There is now a breadcrumb path, real nesting, and rename and delete on
  a folder — `deleteFolder` had been sitting in the service without a button.
- **Several files at once, by picker or by drop.** The upload page queues a
  selection and works through it a file at a time, with progress per file, and a
  failure stops that file rather than the queue. The same file picked twice is
  skipped: identity is name, size and last-modified date, because the picker
  hands back a new `File` object every time and uploading the same bytes twice
  costs the quota twice. The queue's state lives outside React, which is what
  makes those rules testable without mounting anything.
- **Changes made offline are kept.** The app was half a PWA: the service worker
  served the shell and the last listing, so someone offline could look at their
  files and do nothing to them — a rename on a train failed with a network error
  and lost the new name. Renaming and deleting a file or a folder now goes to
  IndexedDB, shows on screen at once, and is sent when the connection returns.
  The queue is coalesced first (three renames of one file are one rename; a
  rename followed by a delete is only the delete), retried three times, and what
  it finally gives up on is reported rather than quietly dropped. Uploads and
  folder creation are deliberately not queued — the bytes are solved by
  resumable uploads, and a folder's id comes from the database, so anything
  queued against one created offline would have nothing to point at. The
  TanStack cache is not edited either: the queue is applied over it at render,
  so the cache stays a truthful snapshot of the server and the queue stays the
  record of what has not reached it.
- **Rate limits on every route that mints something.** `/api/share`,
  `/api/r2/presign-upload` and `/api/cloudinary/*` count requests per account
  after the token check and per address before it, and answer `429` with
  `Retry-After`. Revoking a share link is deliberately exempt
  ([ADR 0007](docs/decisions/0007-rate-limits-are-per-instance.md)).
- **Security headers.** `vercel.json` sends a Content-Security-Policy,
  `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and
  `X-Frame-Options`. `lib/csp.test.ts` parses the policy out of the JSON and
  asserts that every origin the app injects a script from is allowed.
- **Open Graph and Twitter Card tags**, so a link to the demo previews as
  something rather than as a bare URL.
- **A React test suite.** Vitest now runs two projects — `server` under node for
  `api/` and `lib/`, `client` under jsdom for `src/`. Coverage used to exclude
  `src/` with a note saying Playwright covered the pages; it did not.
- **E2E tests that touch the product**, not only its shell: the file lifecycle,
  a share link opened by an anonymous second browser context, quota refusals,
  folder scoping and navigation, search, a multi-file upload, the offline queue
  and the demo entry point. Every test gets its own account from a fixture
  rather than sharing one, which is also what let the CI run go back to four
  workers.
- **Resumable uploads.** A file over 16 MB goes to R2 in parts, each retried on
  its own, and can be paused and picked up again — including after a reload, a
  crash or a lost connection. The ETags and the file itself are kept in
  IndexedDB, so nothing about resuming needs server state
  ([ADR 0009](docs/decisions/0009-resumable-uploads-keep-state-in-the-browser.md)).
  The upload page lists unfinished uploads with how much of each is already in
  storage, and offers to resume or discard them. Covered end to end with R2 stubbed
  through `page.route`: parts, a pause, a reload, a resume that sends only what
  was missing, a discard that reaches `multipart-abort`, and a part the network
  refused once.
- **A bundle-size budget** (`npm run size`) that fails CI when what the browser
  fetches before first paint grows past a ceiling set just above today's build,
  and prints the table onto the run page.
- **Lighthouse CI** (`npm run lighthouse`) against the built `dist/`, asserting
  accessibility, best practices and SEO at ≥ 95 and performance at ≥ 80.
- **Architecture decision records** in `docs/decisions/`, a security policy in
  `SECURITY.md`, and this changelog.

### Changed
- **The three R2 routes became one.** `/api/r2/presign-upload`,
  `presign-download` and `delete` now resolve to `api/r2/[action].ts`, which
  also serves the four multipart actions. The paths did not change; the Hobby
  plan's twelve-function ceiling was already reached, and this returned two
  slots while adding four routes
  ([ADR 0008](docs/decisions/0008-two-actions-one-function.md)).
- A paused or cancelled upload is no longer retried. `isRetriableError` treated
  an abort as an unknown failure worth another attempt, which restarted work
  the user had just stopped — three times, with backoff.

- **Cloudinary uploads are signed per request.** They used to go through an
  unsigned upload preset, which is writable by anyone holding the cloud name —
  and the cloud name ships in the client bundle. `/api/cloudinary/sign` now
  issues a signature after checking the quota
  ([ADR 0008](docs/decisions/0008-two-actions-one-function.md)).
- **Sentry loads once the browser is idle** instead of before first paint, which
  takes 51 KB gzipped off the critical path. The trade-off — no pageload
  transaction — is stated in [ADR 0005](docs/decisions/0005-sentry-loads-when-idle.md).
- The dark theme applies `body.dark`, so it actually takes effect.
- `Login.tsx` redirects by declaration (`<Navigate replace />`) rather than
  calling `navigate()` during render.
- The Firebase-era deployment stack — `firebase.json`, `.firebaserc`,
  `netlify.toml`, `functions/` and eleven other files — is gone, along with the
  `npm run deploy` script that deployed to a host this project left long ago.

### Fixed

- **The storage quota is now enforced in the database.** It was checked in one
  handler, covering one provider out of three — and not the ones production
  uses. A trigger on `public.files` refuses an insert that would cross the
  limit, takes a row lock so two parallel uploads cannot both pass, and keeps
  `profiles.bytes_used` as a counter instead of re-summing every row on each
  upload ([ADR 0004](docs/decisions/0004-quota-lives-in-the-database.md),
  migration `007`).
- **A policy on `files` that undid link revocation.** A `FOR SELECT TO public`
  policy granted access to any file that had ever been shared — no token, no
  expiry check, no revocation check. It was not exploitable only because the
  subquery it used was itself constrained by RLS on `shared_links`; one
  natural-looking policy added there would have exposed every shared file at
  once. Removed in migration `006`.
- **`shared_links` existed in no migration.** The table was created by hand when
  sharing was built. Anyone following the README got `500` from `/api/share`,
  for a feature shown in three screenshots. Added as migration `005`, with the
  shape taken from the live database rather than reconstructed.
- **Migration `004` was not safe to re-run**, despite saying so: `RETURN` inside
  a `DO` block leaves the block, not the script, so seven statements ran
  unguarded and the migration failed on a fresh schema.
- **The Storage bucket and its policies were never written down** either — set
  up by hand, described in the README as "create a private bucket". Migration
  `006` defines the bucket and all three policies.
- README pointed at port 5173 while the dev server runs on 8100 with
  `strictPort`, listed only migrations `000`–`003`, and claimed a quota
  enforcement that only one path had.
- **The static legal pages**, which nothing else in the app links to and which
  the earlier link sweep therefore missed: four GitHub links pointing at a
  username that does not exist, body text at `#999` on white (2.8:1, below the
  4.5:1 that text needs), links distinguished by colour alone, and no meta
  description. Found by the first Lighthouse run, which scored the terms page
  84 for accessibility; all three pages now score 100.
- The dashboard's title bar said "Folder" at the root, where there is no folder
  to name. It says "My Files" — visible on every phone-width header and in the
  README's own hero screenshot.

### Security

- `VITE_CLOUDINARY_API_KEY` no longer appears in the documented setup. `env.ts`
  parses `import.meta.env` as an object, so Vite inlines **every** `VITE_`
  variable into the bundle, not only the ones the code reads. No real secret was
  exposed — checked for each one by name — but the variable had no business
  being there.

## [3.1.0] — 2026-08-30

### Added

- **Public share links.** Any file can be sent as a link that needs no account
  on the other side. Links expire (7 days by default), can be revoked from the
  file page, and are listed per file with their state: active, expired, revoked.
  The recipient sees name, size, type and a download button — nothing about the
  owner.
- CI on **every push**, not only on `main`; a branch waiting for its pull
  request used to be checked by nothing.
- Dependabot, scoped to minor and patch, grouped by family
  ([ADR 0006](docs/decisions/0006-dependabot-skips-majors.md)).
- Screenshots, an architecture diagram drawn around the actual trust boundary,
  and a table of the security decisions this project accumulated the hard way.

### Fixed

- **`shared_links` shipped with `USING (true)` for role `public`** under a policy
  named "Anyone can read shared links by token". One request with the published
  anon key collected every token in the database. Tokens are now stored as
  SHA-256 hashes and looked up only in `/api/share`
  ([ADR 0003](docs/decisions/0003-share-tokens-are-stored-hashed.md),
  migration `004`).
- `assertServiceRoleKey` refuses to start on a key whose `role` claim is wrong.
  An anon key pasted into `SUPABASE_SERVICE_ROLE_KEY` fails silently — RLS
  reduces every server-side query to zero rows — and that configuration sat in
  three environments for 221 days. The postmortem is in the README.
- `TIER_LIMITS` had drifted into seven places; it now lives in `lib/tiers.ts`.
- `SUPABASE_SCHEMA.sql` duplicated migration `001` and guarded nothing, so the
  documented setup order failed. Migrations are the only definition of the
  schema now.

### Tests

- 193 unit tests, up from 114; 86.6% statements over `api/` and `lib/`.

## [3.0.0] — 2026-08-26

### Added

- **Billing.** Free (500 MB) and Pro ($9/mo, 5 GB), a `profiles` table holding
  tier and subscription state, Stripe Checkout for upgrades and the Customer
  Portal for management, with a webhook that syncs both directions. The public
  deployment runs on test keys and says so.
- **Dropbox** as a Pro provider over OAuth 2.0 with PKCE, and a provider picker
  on the upload screen.
- A test suite — 31 unit tests, 15 e2e — and GitHub Actions running lint, both
  type-checks and both suites on every pull request.

### Fixed

- **A signed-in user could have granted themselves Pro.** The first draft of
  the `profiles` UPDATE policy covered every column, including `tier`; RLS has
  no column-level granularity. It was caught on the branch of this release, so
  no release carried it
  ([ADR 0002](docs/decisions/0002-billing-is-server-write-only.md), migration `002`).
- **R2 credentials were in the public bundle.** `VITE_R2_ACCESS_KEY_ID` and its
  secret were inlined by Vite and readable in DevTools. R2 now runs behind
  `/api/r2/*`, which signs URLs server-side
  ([ADR 0001](docs/decisions/0001-presigned-uploads-not-a-proxy.md)).
- Any authenticated user could delete anyone's Cloudinary asset; ownership is
  verified before `destroy()`.
- Dropbox refresh tokens moved out of `localStorage`, where any XSS could read
  them, into `dropbox_connections` behind RLS with no policies (migration `003`).
- Dropbox OAuth had no `state` parameter.
- A second checkout is refused with `409` when a subscription is already active —
  the client hid the button, the route did not, and Stripe billed for every
  extra subscription.
- Upgrades never applied: Stripe moved `current_period_end` into
  `subscription.items.data[0]` in API version `2025-03-31.basil`, so the webhook
  built an `Invalid Date` and threw.
- Files inside folders never counted toward the quota.
- An account over its limit displayed a flat `100.0%`, and quota errors printed
  raw byte counts.

## [2.1.0] — 2026-02-07

### Added

- Google Analytics 4 and Hotjar, with `data-hj-suppress` so file names stay out
  of session recordings.
- Sentry for runtime exceptions.

### Fixed

- TypeScript declaration errors in `Upload.tsx` and `tsconfig.json`.
- Platform-specific `esbuild` failures on Vercel builds.

## [2.0.0] — 2026-01-20

### Added

- Redesigned dashboard, login, upload and file view.
- Social sharing and copyable download links.
- Privacy Policy and Terms of Service pages.

### Fixed

- PWA icon caching.

## [1.0.0] — 2026-01-10

First stable release: email and Google sign-in, file upload with preview,
folders, rename and delete, four storage providers with automatic routing, a
500 MB free tier, and an installable PWA with offline support.

[unreleased]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.26.3...HEAD
[4.26.3]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.26.2...v4.26.3
[4.26.2]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.26.1...v4.26.2
[4.26.1]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.26.0...v4.26.1
[4.26.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.25.8...v4.26.0
[4.25.8]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.25.7...v4.25.8
[4.25.7]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.25.6...v4.25.7
[4.25.6]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.25.5...v4.25.6
[4.25.5]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.25.4...v4.25.5
[4.25.4]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.25.3...v4.25.4
[4.25.3]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.25.2...v4.25.3
[4.25.2]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.25.1...v4.25.2
[4.25.1]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.25.0...v4.25.1
[4.25.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.24.0...v4.25.0
[4.24.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.23.0...v4.24.0
[4.23.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.22.0...v4.23.0
[4.22.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.21.0...v4.22.0
[4.21.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.20.0...v4.21.0
[4.20.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.19.0...v4.20.0
[4.19.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.18.1...v4.19.0
[4.18.1]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.18.0...v4.18.1
[4.18.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.17.1...v4.18.0
[4.17.1]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.17.0...v4.17.1
[4.17.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.16.0...v4.17.0
[4.16.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.15.0...v4.16.0
[4.15.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.14.0...v4.15.0
[4.14.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.13.0...v4.14.0
[4.13.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.12.1...v4.13.0
[4.12.1]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.12.0...v4.12.1
[4.12.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.11.3...v4.12.0
[4.11.3]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.11.2...v4.11.3
[4.11.2]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.11.1...v4.11.2
[4.11.1]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.11.0...v4.11.1
[4.11.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.10.4...v4.11.0
[4.10.4]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.10.3...v4.10.4
[4.10.3]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.10.2...v4.10.3
[4.10.2]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.10.1...v4.10.2
[4.10.1]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.10.0...v4.10.1
[4.10.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.9.1...v4.10.0
[4.9.1]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.9.0...v4.9.1
[4.9.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.8.0...v4.9.0
[4.8.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.7.5...v4.8.0
[4.7.5]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.7.4...v4.7.5
[4.7.4]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.7.3...v4.7.4
[4.7.3]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.7.2...v4.7.3
[4.7.2]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.7.1...v4.7.2
[4.7.1]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.7.0...v4.7.1
[4.7.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.6.0...v4.7.0
[4.6.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.5.0...v4.6.0
[4.5.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.4.0...v4.5.0
[4.4.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.3.0...v4.4.0
[4.3.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.2.0...v4.3.0
[4.2.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.1.0...v4.2.0
[4.1.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v4.0.0...v4.1.0
[4.0.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v3.1.0...v4.0.0
[3.1.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v3.0.0...v3.1.0
[3.0.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v2.1.0...v3.0.0
[2.1.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/releases/tag/v1.0.0
