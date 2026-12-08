# Putting the hand-over on the live site (costumedesigner.live)

For Sunday 6 December 2026. You run every command below in hPanel ▸ VPS ▸ Browser terminal. This Mac cannot reach the server.

Each step says what it prints when it worked. If something prints anything else, **stop and paste it back**; nothing here needs guessing.

## Before you start

- **Ship from `main`, after the hand-over branch is merged.**
  - The branch is `web/sunday-handover`.
  - On top of main `c9fca125`, it carries the hand-over work and migrations `0160` to `0163`.
- **The live site needs migrations `0145` to `0163`.** There is no `0155`.
  - Every one only adds tables, columns or rules. Nothing is dropped or renamed.
  - So the old code still runs on the migrated database, and rolling back is a folder swap (step 7).
- **The live site will start asking for a sign-in.**
  - Today it runs an open-access patch that was never in main.
  - The eight demo sign-ins made on 25 November (`designer@`, `student@`, `production@`, `director@`, `cast@`, `crew@`, `freelancer@`, `tailor@`) keep working, with the password you hold.
- **What is where on the server:**
  - The app runs from `/opt/costume-ai/app`, a copy, not a git folder.
  - Its settings are in `/opt/costume-ai/.env`.
  - Docker runs only Postgres and MinIO (`/opt/costume-ai/compose.yml`).
  - PM2 runs `costume-api` (port 3251) and `costume-web` (port 3250).
  - **Touch nothing else on this server; it is shared.**

## 1 · Look, changing nothing

```sh
cd /opt/costume-ai && ls
pm2 ls | grep costume
node -v && (pnpm -v || corepack pnpm -v)
df -h /opt
docker compose -f compose.yml ps
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations order by name desc limit 3"
```

**When it worked:**
- `costume-api` and `costume-web` show as `online`.
- Node is 22.
- `df -h /opt` shows at least `4G` under Avail: the new folder and its build need about that much. Less, and the build stops half-way; free space first.
- The last line shows the newest migration the live database has, probably `0144_…`.

If the user or database is not `costume`, read them from `compose.yml`, never from `.env`.

## 2 · A backup of the database

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-$STAMP.dump
```

**When it worked:** a file of several megabytes. A file of a few bytes means the dump failed. Stop.

## 3 · The new code, into a new folder

Use whichever way the server can reach the code.

**a) With the read-only deploy key**, if it is set up:

```sh
cd /opt/costume-ai
git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
git -C app-new log --oneline -1
```

**b) Without it.**
1. On the Mac: `git archive --format=tar.gz -o costume-ai.tar.gz origin/main`.
2. Upload `costume-ai.tar.gz` to `/opt/costume-ai/` with hPanel's File Manager.
3. Then on the server:

```sh
cd /opt/costume-ai && mkdir app-new && tar -xzf costume-ai.tar.gz -C app-new && ls app-new
```

**When it worked:** the folder holds `apps`, `packages`, `scripts` and `package.json`.

## 4 · Install and build (the Dockerfile's order)

```sh
cd /opt/costume-ai/app-new
corepack enable
pnpm install --frozen-lockfile
pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build \
  && pnpm --filter @costume/db build && pnpm --filter @costume/api build
( set -a; . ../.env; set +a; pnpm --filter @costume/web build )
```

**When it worked:**
- The last build ends with Next's list of routes, and the commands end without an error.
- This takes several minutes.
- The site stays up meanwhile, because it runs from the old folder.

## 5 · Migrate the database

```sh
cd /opt/costume-ai/app-new
( set -a; . ../.env; set +a; node_modules/.bin/tsx packages/db/src/migrate.ts )
```

**When it worked:** `applied N migration(s): 0145_…, …, 0163_design_mapping.sql`, starting after the newest name step 1 printed.

## 6 · Swap the folders and restart our two processes only

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
mv app app-prev-$STAMP && mv app-new app
pm2 restart costume-api costume-web
sleep 5; pm2 ls | grep costume
curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:3250/sign-in
curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:3251/health
```

**When it worked:** both processes are `online`, and the last two lines say `web 200` and `api 200`.

Then, in a browser at https://costumedesigner.live:
1. Sign in as `designer@costumeai.studio`.
2. Open each of these: Characters, a production's page, Plan a collection (My Space), Design Mapping (Design Studio), the Notepad (top bar), and Movie Merchandise ▸ My selected.

## 7 · If anything is wrong: put the old folder back

> **Correction, 8 December 2026: the folder swap below is not enough by itself.** The old API compares the database with the migrations it ships. When it finds migrations it does not know, it refuses to start with `MIGRATION DRIFT … database has … applied`. This was measured in the 8 December rehearsal. Copy the new migration files into the old folder before swapping; `docs/deploy-8-dec.md` step 9 has the commands.

```sh
cd /opt/costume-ai
ls -d app-prev-*            # the newest is the one step 6 made
mv app app-bad-$(date +%Y%m%d-%H%M) && mv app-prev-<the stamp from step 6> app
pm2 restart costume-api costume-web
```

- The migrations only add, so the old code runs on the migrated database.
- Restore the backup only if the data itself is wrong. Ask first; it replaces everything since step 2:

```sh
docker compose -f compose.yml exec -T postgres pg_restore -U costume -d costume --clean --if-exists < backup-<stamp>.dump
```

## 8 · Settings that make more of it work (optional, any time)

Each is a line in `/opt/costume-ai/.env`, followed by `pm2 restart costume-api costume-web`. Check a setting by its name (`grep -c '^SMTP_HOST=' .env`), never by printing the file.

| for | settings |
|---|---|
| Emails: verification, password reset, invitations, Consult us enquiries | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `CARE_EMAIL` |
| Plan payments | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_PLUS`, `RAZORPAY_PLAN_GOLD`, `RAZORPAY_PLAN_PLATINUM` |
| Courier tracking | `SHIPROCKET_CREDENTIALS_KEY` |
| Web search in Research and Scene Research | `BRAVE_SEARCH_API_KEY` |
| Image generation | `IMAGE_PROVIDER`, `IMAGE_API_KEY` |

**Video and audio transcription** also need `ffmpeg` on the host, which is not installed. Installing it is a system change on a shared server, so it is yours to decide.

Without these settings, each feature says plainly on screen that it is not set up. None of them pretends to work.
