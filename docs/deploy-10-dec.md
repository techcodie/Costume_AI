# Putting sir's 10 December pages on the live site (costumedesigner.live)

> **Do not run this one. Use [`deploy-11-dec.md`](deploy-11-dec.md).** This runbook was never run, and the 11 December one covers everything below plus PR #75.

For the deploy after 10 December 2026. It takes the live site from main `96abb157` (PR #69, switched on 9 December) to the main that holds PR #70 to PR #74:

- **Video analysis**, the page with eight tabs.
- **Scene Studio's "✦ Scene intelligence & Look studio"**.
- Sample content for both, for the demo sign-in.
- PR #71: a bare Video analysis or MOU drafter address opens the one changed last, instead of an empty form.
- PR #72: buttons whose words were the colour of the button (Video analysis, Look studio, a print button) are readable, and faint text across the site is a little darker.
- PR #73: a page asks for all its pictures' addresses in one request instead of one each, so pages full of pictures stop sitting on "Loading…".
- PR #74: the fixes from the 11 December UI test. A crowd scene's names stay inside its scene card; the top menu shows "Consult us" whole; rows that scroll sideways show a scrollbar; the costume editor and leads board fit the page; `/sign-up` opens. The parser now reads a scene heading that wraps onto two lines as one heading, and LATE NIGHT / EARLY MORNING as a time of day — so a script uploaded before this deploy shows a banner offering a re-parse (step 10).

Run every server command in hPanel ▸ VPS ▸ Browser terminal; this Mac cannot reach the server.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.

**Two lessons from 9 December are built into this runbook:**
- The build runs in the background for several minutes. Step 6 switches the site, and it refuses to run until the build has finished cleanly.
- Paste the build block once only. Two builds in one folder spoil each other.

**Rehearsed on 10 December.** A fresh database was built on this Mac by the code that is live (`96abb157`), with the demo sign-ins made the same way. The new code then ran on it twice, step by step as below:

| | First run | Second run |
|---|---|---|
| Migrations | `applied 2 migration(s)` | `applied 0 migration(s)` |
| Exit codes (migrate, demo-login, demo-roles) | every one 0 | every one 0 |
| Row count of every table (356) | — | none changed |

Where a step quotes output, that is what the rehearsal printed.

The rehearsal ran PR #70's code. PR #71 and PR #72 change pages and stylesheets only. PR #73 adds one API route (`POST /v1/files/urls`) and the page code that uses it. PR #74 changes pages, stylesheets and the parser (version 0.6.2). None of the four has a migration, a seed, a setting or a package, so every step below is unchanged by them.

## Before you start

- **Merge PR #70 to PR #74 first.** The server clones `main`.
- **No new settings and no new packages.** The lockfile and every `package.json` are unchanged since `96abb157`, and nothing new is read from `.env`.
- **The database needs 2 migrations.** Both only add new tables, with their keys, checks, triggers and policies. Neither changes or removes anything already there.
  - `0188` Video analysis: speaker names, marked scenes, captured frames, wish-list folders.
  - `0189` Look studio: prompts, drawn looks, the folder of looks.
- **Two things on the new pages cost money on live, when a person presses them.**
  - Video analysis ▸ **Analyse** asks the configured model for the summary and the speaker estimate.
  - Look studio ▸ **Generate** draws a look with the image service, and counts against the plan's limit.
  - Nothing else on either page calls a paid service, and nothing needs ffmpeg or Redis.
- **Until step 6 nothing on the live site changes.** Steps 1–5 build in a separate folder while the old site keeps serving.
- **Touch only `costume-api` and `costume-web`.** The server is shared.

## 1 · Look, and clear away the broken folders from 9 December

```sh
cd /opt/costume-ai && ls -d app* && export PATH=/opt/costume-ai/bin:$PATH
pm2 ls | grep costume
df -h /opt
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations order by name desc limit 1"
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- The last line is `0187_mou_drafts.sql`.
- `/opt` has at least `4G` available.
- There is **no `app-new` folder**. If there is one, stop and tell me.

On 9 December three half-built folders were set aside: `app-half-…`, `app-new-stray-…` and `app-new-twice-…`. Nothing uses them. Remove those three, and only those:

```sh
cd /opt/costume-ai && rm -rf app-half-2026* app-new-stray-2026* app-new-twice-2026* && ls -d app*
```

## 2 · Back up the database

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-*.dump
(cd app && command -v pnpm && pnpm -v)
```

**When it worked:**
- The new file is a few megabytes, about the size of the last one or larger.
- The last two lines are `/opt/costume-ai/bin/pnpm` and `9.15.9`.

## 3 · The new code, into a new folder

```sh
cd /opt/costume-ai
GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
  git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
git -C app-new log --oneline -1
git -C app-new status --short | wc -l
```

**When it worked:** the second-to-last line ends in `(#74)`, and the last line is `0`.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-10dec.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-10dec.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-10dec.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-10dec.log
  echo BUILD-FINISHED
' > ../build-10dec.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-10dec.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Migrate the database and switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing. The switch happens only if the migration succeeds, and only our two processes restart.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-10dec.status
if [ "$(grep -c '^BUILD-FINISHED$' $S)" = "1" ] \
   && grep -q '^install: exit 0$' $S && grep -q '^packages: exit 0$' $S && grep -q '^web: exit 0$' $S \
   && [ -f app-new/apps/api/dist/server.js ] && [ -f app-new/apps/web/.next/BUILD_ID ]; then
  cd /opt/costume-ai/app-new
  if ( set -a; . ../.env; set +a; node_modules/.bin/tsx packages/db/src/migrate.ts ); then
    cd /opt/costume-ai
    STAMP=$(date +%Y%m%d-%H%M)
    mv app app-prev-$STAMP && mv app-new app
    pm2 restart costume-api costume-web
    sleep 15; pm2 ls | grep costume
    curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:3250/sign-in
    curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:3251/health
    echo "the old folder is app-prev-$STAMP"
  else
    cd /opt/costume-ai
    echo "MIGRATION FAILED - nothing swapped, the old site is still running"
  fi
else
  echo "NOT READY - nothing was changed. The build status is:"
  cat $S
fi
```

**When it worked:**
- The first line is exactly what the rehearsal printed: `applied 2 migration(s): 0188_video_analysis_curation.sql, 0189_look_studio.sql`
- Both processes are `online`, and you see `web 200` and `api 200`.
- `the old folder is app-prev-…`. **Note that name**; step 11 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the two `curl` lines again.

## 7 · Sample content for the demo sign-in

This adds sample rows only to the demo studios, and running it twice adds nothing. It also covers 9 December's step 7, if that was never run.

```sh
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

**Type the same demo password as before, twice.** Nothing shows as you type.

**When it worked:**
- Most tiers print `already present` or `already in place`.
- `tier T skipped — …` is expected, as before.
- `tier W  Video analysis: 25 rows: 1 analysis · 2 names · 3 scenes · 7 frames and their pictures · 2 folders · 3 wish-list items`
- `tier V  Look studio: 6 prompts · 5 drawn sample looks · 1 try-on on a drawn form · 3 in the folder`
- The last line is `demo sign-in: designer@costumeai.studio signs in to "Dev Atelier" (every figure marked as sample data)`.

If 9 December's step 7 was never run, the tier V lines from that day appear here too.

## 8 · The other demo sign-ins

Needed only if 9 December's step 8 was never run. It is safe to run again. It sets the six role sign-ins' password to what you type, so **type the same shared demo password**.

```sh
cd /opt/costume-ai/app
read -rsp "demo password: " PW; echo; read -rsp "same again: " PW2; echo
if [ "$PW" = "$PW2" ] && [ ${#PW} -ge 12 ]; then
  ( set -a; . <(grep -E '^(DATABASE_URL|S3_[A-Z_]+)=' ../.env); set +a
    DEMO_ROLES_PASSWORD="$PW" node_modules/.bin/tsx scripts/demo-roles.mts )
else
  echo "the two passwords differ or are shorter than 12 characters - nothing was changed"
fi
unset PW PW2
```

**When it worked:**
- Six lines `demo role sign-in: …`, then `every one of them sees sample data only`.
- The freelancer's and the tailor's studios print rows the first time, and `already in place — nothing changed` after that.

## 9 · Let sir into the CMS at `/admin`, if not done on 9 December

```sh
cd /opt/costume-ai
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select email, admin_role from users where is_platform_admin"
```

If sir's sign-in is not listed, run the next command with **his sign-in email** between the quotes, in lower case:

```sh
cd /opt/costume-ai
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -c \
  "update users set is_platform_admin = true where lower(email) = 'HIS-EMAIL-HERE' returning email, admin_role"
```

**When it worked:** it prints his email with `super_admin` and `UPDATE 1`. `UPDATE 0` means no account has that email; check the spelling.

## 10 · Look at it in a browser

Sign in at https://costumedesigner.live as `designer@costumeai.studio`, then open:

- **Video analysis**, from Content Studio, or My Space ▸ Video transcription. Expect the eight tabs, and the sample fitting clip's names, scenes, frames, mood board and wish list. The frames' pictures appear within a second or two, not one by one.
- **Scene Studio**: the fifth tab, **✦ Scene intelligence & Look studio**. Expect its four steps and the Prompt library, with the sample's drawn looks, one try-on and the folder.
  - It also opens from a scene's panel, by the same pill.
- **Scene Studio, on a script uploaded before today** (sir's first script): a banner says the breakdown was made with an older parser. Click **Re-parse with the current parser**. It reads the file already stored; nothing is uploaded again. Long scene headings then show whole, with their time of day.

## 11 · If anything is wrong: put the old folder back

**Putting the old folder back is not enough by itself.** The old API checks the database against the migrations it ships. It finds 2 it does not know and refuses to start.

So the old folder gets copies of the new migration files first. The 2 new migrations only add tables, so the old code works on the migrated database and simply never reads them. The same procedure was used on 9 December.

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
n=0; for f in app/packages/db/migrations/*.sql; do
  [ -e "$PREV/packages/db/migrations/$(basename "$f")" ] || { cp "$f" "$PREV/packages/db/migrations/"; n=$((n+1)); }
done; echo "copied $n migration files"
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
```

**When it worked:** `copied 2 migration files`, and both processes are `online`.

**Restore the backup only if the data itself is wrong.** Ask first: it throws away everything written since step 2.

```sh
cd /opt/costume-ai
docker compose -f compose.yml exec -T postgres pg_restore -U costume -d costume --clean --if-exists < backup-<stamp>.dump
```
