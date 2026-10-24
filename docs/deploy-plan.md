# Hosted deployment — the plan for when a link has to outlive a laptop

Written for a founder demo that was ultimately served by a tunnel instead. Kept
because the tunnel does not survive a closed lid, and this is the shape the
first real deployment should take.

**Scope:** web on Vercel, API on Railway or Render, Postgres on Neon,
S3-compatible object storage. No auth service — the dev-login shim is gated so
that a demo has to be asked for explicitly and production still refuses by
default.

**Status: not provisioned.** Nothing here has been deployed — no account, no
database, no bucket, no host. There is no URL.

**Some of §1 is now built**, so "described, not made" no longer covers it:

| Item | State |
|---|---|
| §1.1 `DEMO_MODE` | **RETIRED** — superseded by the real login; setting it now throws at boot |
| §1.4 lazy `.local/` ledger path | **done** — import no longer needs the workspace marker |
| §1.8 `maxDuration` | **done** — 60s on analyse, looks and images |
| Open item 1, the cost ceiling | **done** — see that entry; it landed before this note |
| §1.5 `S3_ENDPOINT` in `dev.mts` | not done — still derived from `MINIO_PORT` |
| §3 shared password middleware | not done — no `apps/web/middleware.ts` |

Everything in §2 and §4–§6 is unchanged: provisioning, and it is all still ahead.

---

## 1. What has to change in the code

### 1.1 The dev-login shim — ~~a `DEMO_MODE` flag~~ RETIRED

> **This section describes a mechanism that no longer exists.** `DEMO_MODE` let
> the development login shim run under `NODE_ENV=production`, and it was
> justified by one premise: a hosted demo has to sign in, and the shim was the
> only login there was.
>
> That premise is false now. `POST /v1/auth/login` takes an email and a
> password, verifies argon2id against `AUTH_EMAIL` and `AUTH_PASSWORD_HASH`,
> and mints the same token. A hosted demo signs in with that credential like
> anybody else.
>
> `DEMO_MODE` being set is now a **boot failure** on both tiers, not a no-op —
> a flag that silently stopped working would leave a deployment looking
> configured for a demo with no way in. The rest of this section is kept for
> the history of why the hatch existed.

#### Original text

`apps/web/lib/dev-login.ts` today:

```ts
export const DEV_LOGIN_ENABLED =
  process.env['DEV_LOGIN'] === '1' && process.env['NODE_ENV'] !== 'production';

export function devLoginMisconfigured(env = process.env): boolean {
  return env['DEV_LOGIN'] === '1' && env['NODE_ENV'] === 'production';
}
```

Minimum change that keeps the guard refusing by default:

```ts
const demo = (env: NodeJS.ProcessEnv) => env['DEMO_MODE'] === '1';

export const DEV_LOGIN_ENABLED =
  process.env['DEV_LOGIN'] === '1'
  && (process.env['NODE_ENV'] !== 'production' || demo(process.env));

export function devLoginMisconfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['DEV_LOGIN'] === '1' && env['NODE_ENV'] === 'production' && !demo(env);
}
```

Properties preserved:

- Production with `DEV_LOGIN` and no `DEMO_MODE` still throws at boot.
  `instrumentation.ts` is untouched.
- A demo needs **two** variables set together; neither alone does anything.
- The orange `DevBanner` still renders — it asks the server via
  `GET /api/dev-login`, so it follows `DEV_LOGIN_ENABLED` automatically.
- `MISCONFIGURED_MESSAGE` gains one line naming `DEMO_MODE` as the deliberate
  escape hatch.

No test changes needed: the e2e case "is absent from a production build" runs
`next start` with `DEV_LOGIN` unset and still gets 404. Worth adding one case
asserting `DEMO_MODE=1` alone changes nothing, to pin the AND.

### 1.2 How the web reaches the API across hosts

Already correct. `apps/web/lib/api.ts`:

```ts
export const API_BASE = process.env['API_BASE_URL'] ?? 'http://localhost:3001';
```

Every browser call goes through a Next route handler in `app/api/*`, which reads
the httpOnly cookie and adds `Authorization` and `X-Org-Id` (`lib/proxy.ts`). So
setting `API_BASE_URL` on the web host is the whole change, and **no CORS is
needed on the API** because the browser never contacts it directly.

The one direct browser-to-third-party call is the presigned `PUT` to object
storage, which needs **CORS on the bucket**.

Localhost assumptions in shipped code, complete:

| Where | Assumption | Hosted answer |
|---|---|---|
| `web/lib/api.ts` | API on `localhost:3001` | `API_BASE_URL` |
| `db/src/preflight.ts` | local Postgres URLs | defaults only; real URL passed in |
| `api/src/server.ts` | `PORT ?? 3001`, binds `0.0.0.0` | already correct |
| `scripts/dev.mts` | `S3_ENDPOINT` derived from `MINIO_PORT` | see §1.5 |
| `web/tests/ports.ts` | 3100/3101 | test-only |

### 1.3 The cost ceiling is not wired into the server path

See **Open items**, item 1. It is a prerequisite for anything that spends money
unattended, and it is a bug independent of deployment.

### 1.4 `.local/` is written at import time

`packages/llm/src/spend.ts`:

```ts
export const LEDGER_PATH = localPath('spend-ledger.jsonl');
```

Module scope. `localPath()` walks up for `pnpm-workspace.yaml`, **throws** if it
finds none, then `mkdirSync`s. The import chain reaches it on every API boot:
`analyse.ts → @costume/llm → providers/index → openai.ts → ../spend.js`.

- Deploy the whole repo (workspace marker present, writable filesystem): fine.
- Deploy a slimmed image containing only `dist/`: **the API will not start**,
  with an error that names nothing about deployment.

Cheapest fix is to make it lazy — `export function ledgerPath()` called inside
`appendLedger` / `readLedger`. Nothing on the server path writes the ledger, so
this removes the boot dependency entirely.

### 1.5 `S3_ENDPOINT` is not overridable in the dev script

`scripts/dev.mts` builds `S3_ENDPOINT` from `MINIO_PORT` and passes it in the
child environment, so a `.env` value cannot win. Pointing the local stack at
hosted storage therefore needs either the API started separately with its own
environment, or that line changed to read `process.env['S3_ENDPOINT']` with the
localhost value as the default.

### 1.6 Migrations against a hosted database

`packages/db/src/migrate.ts` runs every `.sql` in filename order, each in one
transaction, ledgered in `costume_meta.migrations`. Idempotent.

```bash
DATABASE_URL='<direct owner url>' pnpm --filter @costume/db migrate
```

Three things to watch:

1. **Use the direct connection string, not a pooled one.** PgBouncer in
   transaction mode does not support the prepared statements postgres.js issues
   by default, and neither `client.ts` nor `buildServer` passes
   `prepare: false`. The transaction-local `set_config` that RLS depends on is
   compatible with transaction pooling; the prepared statements are not.
2. **`0001_rls.sql` creates a role** — `CREATE ROLE costume_app LOGIN PASSWORD
   … NOBYPASSRLS` plus `ALTER DEFAULT PRIVILEGES`. Managed providers vary in
   whether the owner role may do this. If refused, run those statements by hand
   as the owner and record the file in the ledger, exactly as `MigrationFailed`
   already instructs.
3. **That role's password is hardcoded in the migration** and a hosted database
   is internet-reachable. After migrating, rotate it — one statement, not a
   migration edit:
   ```sql
   ALTER ROLE costume_app PASSWORD '<generated>';
   ```
   then put it in `DATABASE_URL_APP`. The API must keep connecting as
   `costume_app`: non-owner and `NOBYPASSRLS` is what makes RLS real.

### 1.7 Seed data and scripts

`scripts/seed.mts` is idempotent with fixed UUIDs. It creates the org, the user,
the membership, one empty project, and **rate card version 1 with
`source: 'seed'`**. Those UUIDs become `DEV_ORG_ID` / `DEV_USER_ID` /
`DEV_PROJECT_ID` on the web host, which is what makes the shim's cookie match
the seeded data.

**The seed creates no scripts**, deliberately — the first thing you should see
is the EMPTY state. Getting scripts there:

| Option | Cost | What it proves |
|---|---|---|
| **Re-upload through the deployed app** (recommended) | one upload plus one analyse/looks run per script | that the upload path works, before anyone else touches it |
| `pg_dump` and restore | ownership and role fixups | nothing about the hosted stack |
| Extend the seed | needs the bytes anyway | — |

Analysis should then be triggered **directly against the API host**, not through
the web proxy — see §1.8.

### 1.8 The function timeout is on the proxy hop

Putting the API on a host with no request timeout is necessary and not
sufficient. The browser calls `POST /api/scripts/[id]/analyse`, which is a
**serverless function on the web host** holding the connection open for the
whole upstream call. A multi-minute analysis dies there regardless of what the
API host allows.

No `maxDuration` is set on any route today.

Resolution:

- Pre-analyse out of band, so a demo never depends on it.
- Set `export const maxDuration` on the analyse route so single-scene
  *Re-analyze* works live — that is seconds.
- State plainly that **scope=all through the browser will time out** on a
  feature-length script. The run continues on the API host and completes; the UI
  loses the response and shows an error.

### 1.9 Provider constraints

- `defaultProviderName()` returns `anthropic` when `NODE_ENV=production` and
  `LLM_PROVIDER` is unset. Set `LLM_PROVIDER` explicitly.
- **The looks/budget path only works on OpenAI.** `budget/looks.ts` calls
  `completeJson` — the OpenAI client — while taking its model id from whichever
  provider is selected, so `anthropic` would send a Claude model id to OpenAI
  and fail.
- `POST /looks` refuses outright under `fake` (409), so a misconfigured deploy
  cannot silently write empty outfits over real ones.
- The API key belongs on the API host only, never on the web host.

### 1.10 Other filesystem assumptions

- `spend.ts` → `.local/` at import (§1.4). The only one on a request path.
- `migrate.ts` reads `packages/db/migrations/` relative to its own `dist` — fine
  when the repo is deployed whole.
- `extract/pdf.ts` resolves `pdfjs-dist/package.json` at runtime for
  `standardFontDataUrl`, so `node_modules` must exist at runtime.
- Corpus fixtures and eval scenes are test-time only.

---

## 2. Object storage

**Use an S3-compatible service.** `apps/api/src/storage.ts` hand-writes SigV4 and
presigns `PUT`/`GET` against an S3 endpoint, so a compatible provider is four
environment variables and no code: `S3_ENDPOINT`, `S3_BUCKET`,
`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, plus `S3_REGION` where the provider
requires a specific value.

A blob service with its own SDK and token model is not a drop-in — adopting one
means rewriting `storage.ts`.

The bucket needs **CORS allowing `PUT` from the web origin**, or the browser
upload fails at the presigned PUT with an opaque CORS error rather than a
status. Note that `scripts/dev.mts` also runs a CORS preflight probe using
`http://localhost:3000` as the origin and hard-fails the boot if it comes back
without an `Access-Control-Allow-Origin` header, so a local stack pointed at
hosted storage needs that origin allowed too.

**If storage is skipped entirely:**

- Still works: browse, quick-look, detail panel, merge, add, approve, budget
  panel and its why expansion, costume split and join, analyse, re-analyse. All
  of it reads rows.
- **Breaks: fresh upload** — presign, PUT, then the API reads the bytes back to
  parse them.
- **Breaks: re-parse** — `PATCH /reparse` reads `storage_key` and returns 409,
  "the stored file is not readable".

---

## 3. A shared password

Roughly fifteen lines as `apps/web/middleware.ts`: check a signed cookie; absent,
compare a query parameter or Basic auth against `DEMO_PASSWORD`; on match set the
cookie and redirect; otherwise 401. Matcher covers everything except `/_next/*`
and static assets.

It does not cover the presigned PUT, which goes from the browser to storage
directly. That URL is a five-minute bearer token for one object and is only
obtainable by someone already past the password.

---

## 4. Turning automatic deploys off

- **Vercel:** Project → Settings → Git. Either disconnect the repository, or set
  **Ignored Build Step** to a command exiting 0 (0 skips the build). Deploy with
  `vercel --prod`.
- **Railway:** Service → Settings → Source. Disconnect the repository, or turn
  off Auto Deploy and restrict the trigger branch. Deploy with `railway up`.

Prefer disconnecting both and deploying from the CLI. A disabled toggle is a
setting somebody re-enables; a disconnected repository has no path at all.

---

## 5. Material on a hosted box

Hosting the test material means full script text in a hosted database, PDFs in
hosted object storage, and scene bodies going to a model vendor on analysis —
the last of which is already true locally.

The two feature-length test scripts currently loaded were established as
publicly available during the 2026-08-17 audit, so this is a lower bar than it
would otherwise be. It is still a decision to take deliberately rather than by
default, and it must be re-taken the moment a client script under a live NDA
enters the picture. `docs/parser-design.md` §11 has the reasoning and the audit
method.

---

## 6. Stages

| # | Stage | Needed | Stop point |
|---|---|---|---|
| 1 | Code changes: the login (`AUTH_*`), ceiling wiring, lazy ledger path, `maxDuration`, middleware | — | local verification, then a push so CI runs |
| 2 | Database: create, migrate, seed, rotate the app-role password | provider account | connection strings, RLS verified from psql |
| 3 | Object storage: bucket, keys, CORS | provider account | presign round trip proven with curl |
| 4 | API host: deploy, environment, health check | account, model API key | `GET /health` green from the internet |
| 5 | Web host: deploy, environment including `API_BASE_URL`, `AUTH_EMAIL`, `AUTH_PASSWORD_HASH`, `AUTH_USER_ID`, `AUTH_ORG_ID`, `AUTH_PROJECT_ID`, `TRUSTED_PROXY_HOPS` | account | page loads, sign-in works, a wrong password is refused |
| 6 | Load the scripts: upload each, then analyse and looks against the API host directly | the files | real briefs and a real budget on screen |
| 7 | Walk the demo end to end, then disconnect both Git integrations | — | link handed over with a written list of what does and does not work |

Rough size: thirteen to twenty prompts. Widest variance is stage 2 (whether the
managed provider permits `CREATE ROLE`) and stage 4 (whether §1.4 bites).

---

## Open items

1. ~~**The per-run cost ceiling is not enforced on the server path.**~~
   **RESOLVED.** This entry described `assertUnderCeiling()` having exactly one
   caller — the eval CLI — with nothing bounding spend on the server. That is no
   longer true, and the entry stayed behind after the work landed. It is
   corrected here rather than deleted, because a reader who acts on the old text
   goes looking for a bug that is not there.

   What actually shipped, verified in the source:

   - `apps/api/src/analyse.ts` passes
     `onBatchComplete: () => assertScriptUnderCeiling(startUsd, alreadySpent, ceiling)`
     to `provider.extract()`, so cumulative spend is checked BETWEEN BATCHES.
   - `apps/api/src/budget/looks.ts` calls `assertLookRunUnderCeiling(startUsd, ceiling)`
     inside the draw loop, with `lookRunCeiling(costumes.length)` scaling the
     allowance with the work rather than using a flat figure.
   - Both routes catch and answer **409 with the spend so far** —
     `ScriptCostCeiling` and `LookCostCeiling`, each carrying `spentUsd` and
     `ceilingUsd`, so the caller gets the number instead of being sent to the
     logs for it.
   - `apps/api/test/budget.test.ts` watches both guards REJECT, not merely
     exist: `toThrow(LookCostCeiling)`, `toThrow(ScriptCostCeiling)`, and the
     two fields the 409 carries.

   Two deliberate departures from what this entry originally proposed, both
   improvements worth recording:

   - **Purpose-specific error classes** rather than one shared
     `CostCeilingExceeded`. The two ceilings mean different things and their
     routes answer with different `detail` text.
   - **A delta from a captured start**, not `resetUsage()` before each run.
     `currentUsage()` is a PROCESS-WIDE accumulator, so resetting it would
     corrupt any concurrent run's accounting. Measuring a delta instead means a
     concurrent run inflates the figure and aborts EARLY — the safe direction
     for a spend guard, and stated in the code rather than left to be
     discovered.

2. **Doc and code drift**, found while reading and not yet corrected:
   `apps/web/lib/tokens.ts` `COPY.generatorSubtitle` renders the claim that the
   AI builds the breakdown, which `design/README.md` opens by rejecting; the
   sidebar pipeline note says mood, briefs and budget are not running; the
   parser's `index.ts` and `parse.ts` still say text and PDF throw; `reparse.ts`
   predates the operation log; `budget/service.ts` describes a per-scene union
   fallback that was deleted.
