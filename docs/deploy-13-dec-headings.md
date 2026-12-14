# Putting the repeated-heading fix on the live site (costumedesigner.live)

**Superseded: do not run this one.** Run `deploy-14-dec.md` instead. It starts from the same live site, `(#84)`, and carries PR #85 with everything merged after it.

For the deploy after `deploy-13-dec-editors.md`. It takes the live site from `(#84)` to the main that holds PR #85. **No migration, no new package and no new setting.**

What goes live:

- **One scene heading printed twice is one scene.** Sir's uploaded episode prints one heading twice: alone at the foot of one page, and again at the top of the next, where the scene starts. The breakdown showed that scene number on two cards, the first one empty, and one scene too many. Now it is one card, and a line above the cards says a heading was printed twice and on which page.
- **A scene number printed on two scenes is now said.** Scene numbers are never changed by the parser. When two scenes carry the same number, a line above the cards now says so. The warning existed, with its words, and was never raised.
- **The "Close call" line no longer names a format the parser already rejected.** On sir's script it said another format had matched far more headings. That format had been ruled out, so the line cast doubt on a breakdown that was right.

Sir's script is set flush left (almost every line starts at the same edge), so the line *"We were less sure about where some scenes begin…"* stays. It is true of that layout, and the scenes are still found and numbered as printed.

Run every server command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- Paste the build block **once only**. Step 6 refuses to switch until the build has finished cleanly.

## Before you start

- **PR #85 is merged.** The server clones `main`.
- **The database does not change.**
- **Touch only `costume-api` and `costume-web`.** The server is shared.

## 1 · Look

```sh
cd /opt/costume-ai && ls -d app* && export PATH=/opt/costume-ai/bin:$PATH
pm2 ls | grep costume
df -h /opt
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations order by name desc limit 1"
git -C app log --oneline -1
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- `/opt` has at least `4G` available.
- The migration line is `0204_cms_rich_text_content.sql`.
- The last line ends in `(#84)`.
- There is **no `app-new` folder**. If there is one, stop and tell me.

## 2 · Back up the database

Nothing migrates this time, but the backup costs a few seconds.

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-*.dump | tail -n 2
```

**When it worked:** the new backup file is a few megabytes, about the size of the last one or larger.

## 3 · The new code, into a new folder

```sh
cd /opt/costume-ai
GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
  git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
git -C app-new log --oneline -1
git -C app-new status --short | wc -l
ls app-new/packages/db/migrations | tail -n 2
```

**When it worked:**
- The line after the clone ends in `(#85)`.
- The next line is `0`.
- The last two names are `0204_cms_rich_text_content.sql` and `meta`.

A higher number than `(#85)` means something was merged after this runbook was written. Stop and paste it back.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-headings.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-headings.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-headings.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-headings.log
  echo BUILD-FINISHED
' > ../build-headings.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-headings.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing. The migration step runs as always and has nothing to apply.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-headings.status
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
- The first line is `applied 0 migration(s):` with nothing after it.
- Both processes are `online`, and you see `web 200` and `api 200`.
- The last line is `the old folder is app-prev-…`. **Note that name.** Step 8 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the two `curl` lines again.

## 7 · Sir's script, then a look in a browser

**Re-parse sir's episode once.** Its stored breakdown was made by the parser before this fix, and the fix keeps the parser version, so Scene Studio offers no button for it. It is one request from a signed-in browser — tell me and I will run it:

1. `GET /api/scripts/<id>/reparse/preview` writes nothing. It says how many scenes there are now and after, what is attached to the script (edits, analyses, tags, looks), and how many analyses would lose their scene. Expect one scene fewer, and **0 analyses losing their scene**. If any would, stop there.
2. `POST /api/scripts/<id>/reparse` does it.

Then sign in to https://costumedesigner.live as sir and open **Scene Studio** on that episode:

- Every scene number is on one card, in order, with no empty card.
- Above the cards: *"One scene heading is printed twice in a row with nothing between…"*, with its page.
- No **Close call** line under the format.

## 8 · If anything is wrong

Nothing in the database changed, so the old folder runs as it is. Put it back:

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
```

**When it worked:** both processes `online`.

A script re-parsed in step 7 keeps its new breakdown after going back. The old code shows it as stored.

**Do not restore the backup** unless I ask you to. Restoring it would also throw away everything saved on the site since step 2.
