# Putting sir's 7 December Studio on the live site (costumedesigner.live)

For the deploy after 8 December 2026. It takes the live site from main `0523f551` (deployed 5 December) to the main that holds PR #63 (sir's CMS at `/admin`) and PR #64 (sir's 7 December Studio file).

Run every server command in hPanel ▸ VPS ▸ Browser terminal; this Mac cannot reach the server. Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.

**Rehearsed on 8 December.** Everything below was run on this Mac against a database built the way live is today: the code that is live, its migrations to `0163`, and the demo sign-ins made the 5 December way. Then the new code ran on it, from a clean copy, in the order below. Where a step quotes output, that is what the rehearsal printed.

**Run on the live site on 8 December, at 15:16 server time:** main `73db92a5` (PR #64). Three things differed from the rehearsal. The steps below now carry each fix:
- `pnpm -v` printed `12.26.0` in step 1. That is corepack's default outside a project; inside the app it is `9.15.9` (step 2 checks it).
- The Browser terminal **dropped the connection** while it sat idle. So step 4 now builds in the background, where a dropped connection cannot stop it.
- Steps 5 and 6 are one block, so there is no gap between them, and step 7 asks for the password twice.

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
- pnpm prints a version. Any version is fine here: in `/opt/costume-ai` there is no project, so corepack runs its own default (`12.26.0` on 8 December). Step 2 checks the one that matters.
- `/opt` has at least `4G` available.
- The last line is `0163_design_mapping.sql`.
- `ls` shows **no `app-new` folder**. If there is one, stop and tell me; do not delete it blind.

## 2 · Back up the database

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-*.dump
(cd app && command -v pnpm && pnpm -v)
```

**When it worked:**
- The new file is several megabytes, about the size of the last one or larger (3.0M on 8 December). If it is a few bytes, stop.
- The last two lines are `/opt/costume-ai/bin/pnpm` and `9.15.9`. Inside a project, corepack runs the version its `package.json` names. Any other version: stop.

## 3 · The new code, into a new folder

```sh
cd /opt/costume-ai
GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
  git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
git -C app-new log --oneline -1
git -C app-new status --short | wc -l
```

**When it worked:** the second-to-last line ends in `(#64)` (`73db92a` on 8 December), and the last line is `0`, so nothing is missing from the copy.

**If the clone is refused, upload the code instead:**
1. Upload `costume-ai-8-dec.tar.gz` from the Mac's Desktop to `/opt/costume-ai/` with hPanel's File Manager. It holds the same files as the squash commit.
2. Then run:

```sh
cd /opt/costume-ai && mkdir app-new && tar -xzf costume-ai-8-dec.tar.gz -C app-new && ls app-new
```

## 4 · Install and build

The Browser terminal drops a connection that sits idle, and a build run in the foreground dies with it. So this starts the build in the background and writes its progress to a file:

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-8dec.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-8dec.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-8dec.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-8dec.log
  echo BUILD-FINISHED
' > ../build-8dec.status 2>&1 < /dev/null &
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. Watch it with the lines below. They are safe to run as often as you like, and from a new connection:

```sh
cat /opt/costume-ai/build-8dec.status
pgrep -fa pnpm | head -3
```

**When it worked:**
- The status reads `pnpm 9.15.9`, then `install: exit 0`, `packages: exit 0` and `web: exit 0`.
- After those come `○ (Static) …`, `ƒ (Dynamic) …` and `BUILD-FINISHED`.
- While it runs, `pgrep` lists `pnpm` lines. If `pgrep` lists nothing and there is no `BUILD-FINISHED`, the build stopped. Read the log the last `exit` line names.
- `install-8dec.log` holds four `WARN Failed to create bin … screenplay-parser` lines. They are **normal**: the parser is not built yet at that point.
- On 8 December the whole build took a few minutes.

## 5 and 6 · Migrate the database, then swap the folders (one block)

These run as one block, with no gap between them. The running site keeps working on the migrated database, but if PM2 restarted the **old** API after the migration, it would refuse to start (see step 9). The swap happens only if the migration succeeded. Only our two processes are restarted.

```sh
cd /opt/costume-ai/app-new
if ( set -a; . ../.env; set +a; node_modules/.bin/tsx packages/db/src/migrate.ts ); then
  cd /opt/costume-ai
  STAMP=$(date +%Y%m%d-%H%M)
  mv app app-prev-$STAMP && mv app-new app
  pm2 restart costume-api costume-web
  sleep 8; pm2 ls | grep costume
  curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:3250/sign-in
  curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:3251/health
  echo "the old folder is app-prev-$STAMP"
else
  echo "MIGRATION FAILED - nothing swapped, the old site is still running"
fi
```

**When it worked** (and what 8 December printed):
- `applied 18 migration(s): 0164_cms_foundation.sql, 0165_cms_people.sql, …, 0182_proposal_editor.sql`.
- Both processes are `online`.
- `web 200` and `api 200`.
- `the old folder is app-prev-20261208-1516`. **Note that name**; step 9 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the two `curl` lines again.

`Use --update-env to update environment variables` is PM2's general advice and does not apply here: both processes read `.env` themselves each time they start.

## 7 · Fill sir's new pages in the demo studio

Without this, the demo studio's new pages are honestly empty: Discussion room, Plan a collection versions, Freelance gigs requirements, Marketplace bookings, Billing and Inventory. It adds sample rows only to the demo studios, and running it twice adds nothing; the rehearsal checked every table.

```sh
pm2 ls | grep costume
cd /opt/costume-ai/app
read -rsp "demo password: " PW; echo; read -rsp "same again: " PW2; echo
if [ "$PW" = "$PW2" ] && [ ${#PW} -ge 12 ]; then
  ( set -a; . <(grep -E '^(DATABASE_URL|S3_[A-Z_]+)=' ../.env); set +a
    DEMO_EMAIL=designer@costumeai.studio DEMO_PASSWORD="$PW" node_modules/.bin/tsx scripts/demo-login.mts --no-analyse )
else
  echo "the two passwords differ or are shorter than 12 characters - nothing was changed"
fi
unset PW PW2
```

**Type the same demo password as before, twice.** Nothing shows as you type. The script sets `designer@`'s password to what you type, so a typo would change it; it runs only when the two match. The other demo sign-ins are not touched: they come from `scripts/demo-roles.mts`.

The `pm2` line comes first because the restart count `↺` should not have moved since step 6. A rising count means a process is crashing and restarting.

**When it worked:**
- It prints `demo studio: already present`.
- Most tiers print `already present` or the same counts as before.
- `tier T skipped — sir's design file is not at …` is expected (see the next block).
- A `tier U` line lists the rows it made for sir's 7 December pages. The rehearsal made 124, and so did the live run on 8 December.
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
