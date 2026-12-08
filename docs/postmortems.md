# Postmortems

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
[`scripts/audit-production.mjs`](../scripts/audit-production.mjs) — which tells a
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
