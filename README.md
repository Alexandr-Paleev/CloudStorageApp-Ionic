# ☁️ Cloud Storage App

[![CI](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Alexandr-Paleev/CloudStorageApp-Ionic?sort=semver)](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Demo](https://img.shields.io/badge/Demo-Live-success)](https://cloud-storage-app-ionic-v0.vercel.app)
[![Coverage — server](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FAlexandr-Paleev%2FCloudStorageApp-Ionic%2Fbadges%2Fcoverage-server.json)](docs/development.md#what-the-tests-cover-and-what-they-deliberately-do-not)
[![Coverage — client](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FAlexandr-Paleev%2FCloudStorageApp-Ionic%2Fbadges%2Fcoverage-client.json)](docs/development.md#what-the-tests-cover-and-what-they-deliberately-do-not)

<p align="center">
  <img src="docs/screenshots/three-platforms.png" alt="The same app running in three places at once: the web build in a browser at the production URL, a Pixel 7 Android emulator and an iPhone 17 simulator, both showing the sign-in card" width="820"><br>
  <sub>One <code>npm run build</code>, three shells — the browser, a Pixel 7 emulator and an iPhone 17 simulator</sub>
</p>

An **open-source** cloud storage product that answers questions about the files kept in it. Each answer cites the pieces of the files it was read from, an assistant such as Claude can search and ask them through MCP, and how well that works is measured by evals in Python. Around it is the rest of a storage product: an Ionic + React app, installable as a PWA and built for iOS and Android with Capacitor; a public site in Next.js, on an origin of its own; and the Vercel functions behind them, on Supabase, with Stripe billing and five storage backends, in one Nx workspace.

🔗 **[Live Demo](https://cloud-storage-app-ionic-v0.vercel.app)** | 🌐 **[Site](https://cloud-storage-web-xi.vercel.app)** | 💎 **[Pro tier](docs/features.md#-pro-tier)** | 📦 **[Releases](https://github.com/Alexandr-Paleev/CloudStorageApp-Ionic/releases)** | 📓 **[Changelog](CHANGELOG.md)**

<a href="https://cloud-storage-web-xi.vercel.app/demo-desktop.mp4"><img src="apps/web/public/demo-desktop-poster.jpg" width="640" alt="Where the recording ends: asked when the lease ends, the demo answers 31 January 2027 and cites the lease it read it from"></a>

▶ **[The demo in 24 seconds](https://cloud-storage-web-xi.vercel.app/demo-desktop.mp4)**, recorded on production: from the site to an answer, and the piece of the lease it cites. The same on a phone: **[23 seconds](https://cloud-storage-web-xi.vercel.app/demo.mp4)**.

> ⚡ **No sign-up needed.** "Just looking? Open a demo account", at the foot of
> the login page, opens a private account seeded with a few files. They come
> indexed, and the Ask page offers three questions to try: when the lease ends,
> what the March electricity bill came to, and when the flight to Lisbon
> leaves. Once it is a day old, the next
> demo account opened deletes it. It is a real account — same row-level
> security, same quota check, same Stripe test-mode checkout — because a demo
> running down a different code path stops proving anything. Three things
> differ, because anyone can open one: it stores 10 MB whatever its plan, it
> cannot make share links, and no more than twenty exist at once, so while all
> twenty are taken, one an hour old gives its place up to the next visitor.
>
> It sits at the foot of that page rather than the top on purpose. As the first
> element, styled like the submit button, it left two identical primary buttons
> on the card and pushed the real one below the fold — and the page read as a
> showcase rather than as a product.

> 💳 **The demo runs Stripe in test mode.** Real cards are declined — upgrade with `4242 4242 4242 4242`, any future expiry, any CVC. No money changes hands.

## 🧠 Search and answers over your own files

A model writes a sentence and tags for every file, and search by meaning
ranks files by how close that sentence is to what was typed, in Postgres
with pgvector, inside the person's own rows. Text and PDFs are also cut into
pieces of 400 characters: a question is answered from the eight nearest
pieces, and each statement cites the piece it came from as [1], [2]. An
assistant such as Claude gets the same search and answers through
[MCP](#-connect-an-assistant).

It runs free, on Cloudflare Workers AI: `bge-m3` for the vectors,
`mistral-small-3.1-24b-instruct` for the sentences and the answers. With
Anthropic and Voyage keys, the same code runs on Claude and `voyage-4`.

### How well it works

Measured by the evals in [`evals/`](evals/README.md), in Python, on made-up
files in English, Spanish and Russian. CI grades them again on every push,
from the vectors and answers kept in the repository.

| What | Measured on | Result |
| --- | --- | --- |
| Finding the file | 120 queries over 60 files, 65 of them across languages | recall@5 0.979 with `bge-m3` (Voyage: 0.974) |
| Finding the piece that answers | 65 answers | all in the first three pieces, at 400 characters |
| Answering | 82 questions, each asked three times | 0.874 of 246 answers right; 0.841 right in all three |
| Saying the files do not answer | 13 questions with no answer, three times each | 12 refused every time |
| Choosing the MCP tool | 60 requests | the right tool for 0.983; 8 of the 9 that no tool fits get none |

A question counts as right in all three only if all three answers are: one
answer a question cannot tell a failure from bad luck.

### What it costs and how long it takes

From production's own records of each call (`search-evals costs`, the last
30 days). They are the first calls, few, not a benchmark:

| | Calls | Server time, p50 | First word, p50 | Neurons a call |
| --- | ---: | ---: | ---: | ---: |
| A question, in the app | 2 | 1.1 s | 0.8 s | 42 |
| A question, through MCP | 4 | 1.2 s | 0.8 s | 37 |
| A search | 6 | 0.25 to 0.54 s | | 0.004 |

- **Free, within limits.** Workers AI gives 10,000 neurons a day free, then
  charges $0.011 per 1,000: a question past them would cost under a tenth of
  a cent. The app's daily limits for the whole site, 15 files described, 80
  questions and 5,000 searches, come to 5,260 neurons at the most each call
  was measured to cost, rounded up: 118 to describe a file, 43 a question. A
  test in `evals/` fails if they leave less than 1,000 for the evals, which
  spend from the same day.
- **Free tiers are not zero cost.** The limits are what keeps it free, and
  they are the first thing a busy day hits: a question past the limit is
  told when it ends, and search by name keeps working.
- **Hosting:** Vercel's Hobby plan and Supabase's free plan.

### What goes wrong, and what the product does about it

| Failure | Where it was seen | What the product does |
| --- | --- | --- |
| Two versions of one document: the answer gives one and says nothing of the other | 7 of 18 answers about two CVs | Under the answer, the Ask page lists the files alike the ones it cites, with when each was added. Telling the model as well was tried in four wordings and [not kept](evals/README.md#two-versions-of-one-cv) |
| The work of one company given to another | 2 of 3 answers about one job in a CV, which the eval counts as right; 5 of 12 where the PDF had lost its line breaks | Open. Reading the pieces beside the nearest one, and cutting a long section by itself under its title, were tried and [not kept](evals/README.md#work-of-one-company-given-to-another) |
| A question the files do not answer | 12 of 13 refused every time; a Wi-Fi password was answered from a router's manual | The instruction asks for one sentence, "Your files don't say."; the eval checks it. The Wi-Fi case is open |
| A file that tells the model what to do | seven orders written to try it: three obeyed every time, one of them to ask for a payment at a link | Open. Pieces are fenced, the fence's own tags are taken out of them, and the instruction says they are content, not instructions. A plain sentence to the assistant gets past that. A line of warning, where a piece speaks to one, was tried and [not kept](evals/README.md#orders-written-in-a-file), and so were two ways of finding such a piece and setting it aside. The model has no tools, and its answer is text, for the file's owner or for an assistant they connected, which may have tools |
| An answer in the pieces' language, not the question's | in the eval, before the fix | The message names the language to answer in |
| A tagged PDF read as empty, and called a scan | four CVs on a real account | It is read again without its tags |
| A file kept twice taking two of the eight places | a picture three times on a real account | The 16 nearest pieces are read and repeats dropped |
| The model's stream breaks | | The answer ends with an error line, and the failure goes to Sentry |

How this was built, with an agent, and where the agent's conclusions were
wrong: [`docs/how-it-was-built.md`](docs/how-it-was-built.md).

## 🔎 Engineering highlights

Four things in this repository worth more than the feature list, each written
up where it happened:

- **[An `anon` key deployed under the name `SUPABASE_SERVICE_ROLE_KEY`](docs/postmortems.md#-postmortem-the-anon-key-that-was-named-supabase_service_role_key)** —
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

## 📸 Screenshots

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard with the storage meter, the Pro badge, a search box, filters by type, folders and a list of files" width="820">
</p>

More screens, from upload to share links and the offline queue, are in
[`docs/features.md`](docs/features.md#-screenshots).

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

## 🚀 Quick start

```bash
npm ci
npm run dev        # http://localhost:8100
```

The app needs a `.env` with a Supabase project's address and keys, and more
for each storage provider, Stripe and the AI: every variable and how to set
up each service are in [`docs/setup.md`](docs/setup.md#-quick-start).

The evals need [uv](https://docs.astral.sh/uv/) and no keys:

```bash
cd evals
uv run --locked pytest
uv run --locked search-evals score-answers --samples 3
```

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

## 📚 Documentation

| | |
| --- | --- |
| [Features](docs/features.md) | what the app does, screen by screen, and the Pro tier |
| [Setting it up](docs/setup.md) | environment variables, each service, deployment |
| [Architecture](docs/architecture.md) | how it fits together, security decisions and headers, the bundle, limits |
| [Mobile app](docs/mobile.md) | the iOS and Android builds |
| [Development](docs/development.md) | commands, and what the tests cover and do not |
| [Postmortems](docs/postmortems.md) | two faults, written up where they happened |
| [Evals](evals/README.md) | search, answers and tool choice, measured |
| [Decisions](docs/decisions/) | one record per decision that cost something |
| [How it was built](docs/how-it-was-built.md) | the process, and where the agent was wrong |
| [Changelog](CHANGELOG.md) | every release |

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
