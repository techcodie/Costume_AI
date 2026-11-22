# Operations — running costumedesigner.live

Update 5, Prompt 19.3. How the production stack starts, how it is backed up and
restored, and how to follow one request through the logs. The deploy file is
`docker-compose.prod.yml`; what the owner provides is `docs/launch-checklist.md`.

## Deploying

From a clean checkout of the release commit (never a working tree — the
`Dockerfile` says why), on the VPS:

```sh
docker compose -f docker-compose.prod.yml --env-file <the production env file> up -d --build
```

The order is fixed by the file: Postgres healthy, then `migrate` (every new
migration, then the `costume_app` role's password from `DATABASE_APP_PASSWORD`),
then the API, then the web app and the backup. **A failed migration starts
nothing after it**: `migrate` exits non-zero and the API waits on
`service_completed_successfully`. Checked on 23 Nov 2026 with every built
service replaced by a stand-in: a migration step exiting 3 left `api` and `web`
created and never started (`service "migrate" didn't complete successfully:
exit 3`); exiting 0 started both.

After a failed deploy, read the step's own message:

```sh
docker compose -f docker-compose.prod.yml logs migrate
```

It names the migration and what to do (`MigrationFailed`,
`packages/db/src/migrate.ts`). The running API is untouched until a deploy
succeeds.

**A fresh database** needs the first owner's rows before the API will start:
`AUTH_USER_ID`, `AUTH_ORG_ID` and `AUTH_PROJECT_ID` must name a real user,
organisation, membership and production (`verifyIdentity`,
`apps/api/src/auth/boot.ts`). There is no production bootstrap script yet; see
the launch checklist, item 14.

## Backups

The `backup` service (`scripts/backup.mts`; one run is
`apps/api/src/backup/nightly.ts`):

- **When:** every night at `BACKUP_AT_UTC` (default 21:00 UTC, 02:30 in India),
  and once at start when no backup has succeeded in the last 24 hours.
- **What:** `pg_dump --format=custom` of the whole database, as the owner role
  (row-level security stops the application role reading every studio, and
  `backup_runs` is a platform table it cannot write).
- **Where:** object storage, `backups/postgres/<yyyy>/<mm>/<dd>/costume-<UTC stamp>.dump`,
  in `BACKUP_S3_BUCKET` (falling back to `S3_BUCKET`). A bucket and keys of the
  backups' own are recommended: the studio's files and its whole database then
  do not share one set of keys.
- **Kept:** 14 days. Each night, the dumps of runs that started more than 14 days
  ago are deleted, found through the `backup_runs` rows (storage here cannot
  list a prefix); the row then says `Removed from storage after 14 days, on …`.
- **Recorded:** every run writes a `backup_runs` row when it starts and finishes
  it with `ok`, the size and the key — or `ok = false` and why. `/admin/backups`
  shows the last 14; `/admin/health`'s backups check (Prompt 16) fails when the
  newest finished run failed or started more than 26 hours ago, and mails the
  platform admins.

Run one by hand (it prints the run, the size, the key and what it pruned, and
never a value from the environment):

```sh
docker compose -f docker-compose.prod.yml run --rm backup node_modules/.bin/tsx scripts/backup.mts --once
```

What was checked on 23 Nov 2026, on a development stack: `apps/api/test/backup.test.ts`
(7 tests: the running row, the finished row and the stored bytes, a failure's row,
14-day pruning and its idempotence, the password never on pg_dump's command line,
the nightly time); and one real run with PostgreSQL 16.15's `pg_dump` against
the API's test database, which stored 1,366,727 bytes that `pg_restore --list`
read as an archive of 2,849 entries (234 tables of data). Not a restore.

## The restore drill — NOT YET RUN

**Nobody has restored a dump of this database yet.** Until somebody has, the
backups are a hope rather than a fact. Run this drill once before launch, then
whenever the schema changes a lot, and record each run in the table below. Never
restore into the live database to practise.

1. **Pick the dump.** The newest successful run on `/admin/backups`, or:
   ```sh
   docker compose -f docker-compose.prod.yml exec postgres \
     psql -U "$POSTGRES_USER" -d costume -Atc \
     "select storage_key, byte_size, started_at from backup_runs where ok order by started_at desc limit 1"
   ```
2. **Fetch it** to the VPS with the storage provider's own tool (or any
   S3-compatible client) using the backup bucket's keys. It holds every
   studio's data: keep it out of shared folders, and delete it in step 8.
3. **Start a scratch PostgreSQL 16**, never the live one:
   ```sh
   docker run -d --name costume-restore-drill -e POSTGRES_PASSWORD=<a throwaway> postgres:16-alpine
   ```
4. **Create the application role first** — the dump grants to it, and its
   policies name it:
   ```sh
   docker exec costume-restore-drill psql -U postgres -c "create role costume_app login nobypassrls"
   docker exec costume-restore-drill psql -U postgres -c "create database costume"
   ```
5. **Restore**, stopping at the first error rather than carrying on half-restored:
   ```sh
   docker cp <the dump> costume-restore-drill:/tmp/costume.dump
   docker exec costume-restore-drill pg_restore -U postgres -d costume --exit-on-error /tmp/costume.dump
   ```
6. **Check it is the data**: the migration ledger (`select count(*) from
   costume_meta.migrations` equals the files in `packages/db/migrations` at the
   dump's release), and the counts of organisations, productions, scripts and
   files against `/admin`'s overview from the same day. Then point an API at it
   (`DATABASE_URL_APP` as `costume_app` after `alter role costume_app password …`)
   and ask `/health`: it must say the migrations are in sync.
7. **Time it.** How long from "the database is gone" to "the API answers" is the
   number the owner needs to know.
8. **Clean up**: `docker rm -f costume-restore-drill`, and delete the fetched dump.
9. **Record the run** below: the date, who ran it, the dump's key and size, the
   time it took, the counts, and anything that went wrong.

| date | who | dump | size | took | counts matched | notes |
|---|---|---|---|---|---|---|
| — | — | — | — | — | — | not yet run |

**A real restore** (the database is lost) is the same steps into the production
Postgres with the API, web and backup services stopped first
(`docker compose … stop api web backup`); everything written after the dump's
time is lost, so say so to the studios.

## Following one request through the logs

Every request has one id (`apps/web/lib/request-id.ts`): the one nginx sends in
`X-Request-Id` when it is usable, a fresh uuid otherwise. The web app answers
with it in `X-Request-Id`, sends it to the API, and the API logs every line
under it (`reqId`, `apps/api/src/request-id.ts`). So, given the id a person
quotes, or the one in the browser's network panel:

```sh
docker compose -f docker-compose.prod.yml logs api | grep '"reqId":"<the id>"'
docker compose -f docker-compose.prod.yml logs web | grep '"reqId":"<the id>"'
```

The web app writes one JSON line when an API call fails or answers 5xx (method,
path without its query, status, time). Both tiers log JSON, one object a line.
No log carries a token, a password, a key or a signed URL: the API's request log
writes an invitation's URL with the token as `[redacted]`, and the e2e suite
sweeps the API's whole log for anything key-shaped after every run
(`apps/web/tests/global-teardown.ts`).

## The Content-Security-Policy

Every page gets `apps/web/lib/csp.ts`'s policy from `apps/web/middleware.ts`,
with a fresh nonce. If a new feature loads from a new origin, the browser
refuses it and its console names the directive. Add the origin to the one
directive that needs it in `lib/csp.ts`, with the feature it is for, and to the
list in its header; `apps/web/tests/security-pass.spec.ts` walks every page and
fails on any refusal. Two origins are temporary: `fonts.googleapis.com` and
`fonts.gstatic.com` go when the faces are self-hosted (Prompt 17).

## Performance budgets

```sh
pnpm --filter @costume/web perf:budget -- --dist .next-e2e --url http://localhost:3402
```

JavaScript per route against 250 kB gzipped, from the build; and, with `--url`
pointing at a running server, the sign-in's Largest Contentful Paint against
2.5 s on Lighthouse's DevTools mobile profile, naming the element. Results are
in the build log (Prompt 19).
