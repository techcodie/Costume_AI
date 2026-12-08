# Putting sir's 7 December Studio on the live site (costumedesigner.live)

For the deploy after 8 December 2026. It takes the live site from main `0523f551` (deployed 5 December) to the main that holds PR #63 (sir's CMS at `/admin`) and PR #64 (sir's 7 December Studio file).

Run every server command in hPanel ▸ VPS ▸ Browser terminal; this Mac cannot reach the server. Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.

**Rehearsed on 8 December.** Everything below was run on this Mac against a database built the way live is today: the code that is live, its migrations to `0163`, and the demo sign-ins made the 5 December way. Then the new code ran on it, from a clean copy, in the order below. Where a step quotes output, that is what the rehearsal printed.

## Before you start

- **Merge PR #64 first** (GitHub ▸ the pull request ▸ *Squash and merge*). The server clones `main`.
- **No new settings are needed.** This release reads no setting that the server's `.env` lacks. It adds no packages; the lockfile is unchanged since 5 December.
- **The database needs 18 migrations:** `0164` to `0182`. There is no `0175`.
  - Every one adds tables, columns, functions or allowed values.
  - Every CHECK it replaces allows a superset of what the old one allowed, so the rows already there pass.
- **Until step 5 nothing on the live site changes.** Steps 1–4 build in a separate folder while the old site keeps serving.
- **Touch only `costume-api` and `costume-web`.** The server is shared.

## 1 · Look, changing nothing

```sh
cd /opt/costume-ai && ls
export PATH=/opt/costume-ai/bin:$PATH        # pnpm; run this again in any new terminal
pm2 ls | grep costume
node -v && pnpm -v
df -h /opt
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations order by name desc limit 1"
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- pnpm is `9.15.9`.
- `/opt` has at least `4G` available.
- The last line is `0163_design_mapping.sql`.
- `ls` shows **no `app-new` folder**. If there is one, stop and tell me; do not delete it blind.

## 2 · Back up the database

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-$STAMP.dump
```

**When it worked:** the file is several megabytes. If it is a few bytes, stop.

## 3 · The new code, into a new folder

```sh
cd /opt/costume-ai
GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
  git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
git -C app-new log --oneline -1
```

**When it worked:** the line ends in `(#64)`.

**If the clone is refused, upload the code instead:**
1. Upload `costume-ai-8-dec.tar.gz` from the Mac's Desktop to `/opt/costume-ai/` with hPanel's File Manager. It holds the same files as the squash commit.
2. Then run:

```sh
cd /opt/costume-ai && mkdir app-new && tar -xzf costume-ai-8-dec.tar.gz -C app-new && ls app-new
```

## 4 · Install and build

```sh
cd /opt/costume-ai/app-new
pnpm install --frozen-lockfile
pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build \
  && pnpm --filter @costume/db build && pnpm --filter @costume/api build
( set -a; . ../.env; set +a; pnpm --filter @costume/web build )
```

**When it worked:**
- During the install, four `WARN Failed to create bin … screenplay-parser` lines are **normal**: the parser is not built yet at that point.
- The last build ends with Next's list of routes, then `ƒ Middleware`, with no error.
- In the rehearsal the install took under a minute and the web build about two minutes; the server may be slower.

## 5 · Migrate the database

```sh
cd /opt/costume-ai/app-new
( set -a; . ../.env; set +a; node_modules/.bin/tsx packages/db/src/migrate.ts )
```

**When it worked:** `applied 18 migration(s): 0164_cms_foundation.sql, 0165_cms_people.sql, …, 0182_proposal_editor.sql`.

**Go straight on to step 6.** The running site keeps working on the migrated database. But if PM2 restarted the **old** API now, it would refuse to start (see step 9), so do not leave a gap here.

## 6 · Swap the folders and restart our two processes only

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
mv app app-prev-$STAMP && mv app-new app
pm2 restart costume-api costume-web
sleep 5; pm2 ls | grep costume
curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:3250/sign-in
curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:3251/health
echo "the old folder is app-prev-$STAMP"
```

**When it worked:** both processes are `online`, and the output says `web 200` and `api 200`. **Note the folder name in the last line**; step 9 needs it.

## 7 · Fill sir's new pages in the demo studio

Without this, the demo studio's new pages are honestly empty: Discussion room, Plan a collection versions, Freelance gigs requirements, Marketplace bookings, Billing and Inventory. It adds sample rows only to the demo studios, and running it twice adds nothing; the rehearsal checked every table.

```sh
cd /opt/costume-ai/app
read -rs PW        # type the demo password you hold, then Enter; nothing shows
( set -a; . <(grep -E '^(DATABASE_URL|S3_[A-Z_]+)=' ../.env); set +a
  DEMO_EMAIL=designer@costumeai.studio DEMO_PASSWORD="$PW" \
  node_modules/.bin/tsx scripts/demo-login.mts --no-analyse )
unset PW
```

**Type the same demo password as before.** The script sets `designer@`'s password to whatever you type.

**When it worked:**
- It prints `demo studio: already present`.
- Most tiers print `already present` or the same counts as before.
- `tier T skipped — sir's design file is not at …` is expected (see the next block).
- A `tier U` line lists the rows it made for sir's 7 December pages. The rehearsal made 124.
- The last line is `demo sign-in: designer@costumeai.studio signs in to "Dev Atelier"`.

**Optional: sir's own pictures in the demo (tier T).**
1. Upload `CostumeAI Studio 7th dec.html` from the Mac's Downloads to `/opt/costume-ai/` with the File Manager.
2. Run the same command with `DEMO_PICTURES_FROM="/opt/costume-ai/CostumeAI Studio 7th dec.html"` added before `node_modules/.bin/tsx`.

It checks the file's md5. A different file is skipped, and it says so.

## 8 · Look at it in a browser

Sign in at https://costumedesigner.live as `designer@costumeai.studio`, then open each of these:
- Billing and Inventory
- Discussion room
- Tailor Requests
- Freelance gigs
- Marketplace and Shop
- Settings
- Send proposal
- About ▸ Demo Studio
- Website fonts

Sir's CMS is at `/admin` for a platform admin. Admins who existed before become `super_admin` (0164).

## 9 · If anything is wrong: put the old folder back

**Putting the old folder back is NOT enough by itself.** The old API checks the database against the migrations it ships, finds 18 it does not know, and refuses to start:

```text
MIGRATION DRIFT: the database does not have the schema this code expects.
  code expects   0163_design_mapping.sql  (164 files)
  database has   0182_proposal_editor.sql  (182 applied)
```

So the old folder gets copies of the new migration files first. The new migrations only add, so the old code runs correctly on the migrated database. The rehearsal ran the old site this way: 22 pages answered 200 and the API logged no errors.

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
n=0; for f in app/packages/db/migrations/*.sql; do
  [ -e "$PREV/packages/db/migrations/$(basename "$f")" ] || { cp "$f" "$PREV/packages/db/migrations/"; n=$((n+1)); }
done; echo "copied $n migration files"
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 5; pm2 ls | grep costume
```

**When it worked:** the script prints `copied 18 migration files`, and both processes are `online`.

**Restore the backup only if the data itself is wrong.** Ask first: it throws away everything written since step 2.

```sh
docker compose -f compose.yml exec -T postgres pg_restore -U costume -d costume --clean --if-exists < backup-<stamp>.dump
```

Settings that turn on more features (mail, payments, couriers, web search, images) are unchanged; see `docs/deploy-sunday.md` §8.
