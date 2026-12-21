# The after-release fixes on the live site (costumedesigner.live), 21 December

**Run this only after `docs/deploy-release-21-dec.md` has finished and its block 8 was green.** It brings the fixes of `web/after-release-fixes` (the screens sir will show: frame edges, phone layouts, a page naming itself once, the About pages, the admin console) on top of that release.

- **Web only.** No migration, no API change, no package change, no new setting: `git diff --stat 6bd669c0..<FIXES_SHA> -- packages apps/api` is empty, and the release's 233 migrations (last `0241_correct_heading_operation.sql`) are the same 233.
- So nothing is written to the database, and going back is a folder swap (block F5).
- Same rules as the release runbook: hPanel ▸ VPS ▸ Browser terminal, **one block at a time**, touch only `costume-api` and `costume-web` by name, never print `.env`, the build under `setsid nohup`, pasted once.

## Fill in before use

| Placeholder | What | How |
|---|---|---|
| `<FIXES_SHA>` | `main` after the fixes' pull request is squash-merged | `git fetch origin && git rev-parse origin/main` |
| `<FIXES_LINE>` | its one-line log | `git log --oneline -1 origin/main` |
| `<APP_PREV2>` | the last line of block F4 | `the old folder is app-prev-…` |

## F1 · Look

```sh
cd /opt/costume-ai
git -C app log --oneline -1
ls -d app-new build-fixes21.status 2>&1
pm2 ls | grep costume
curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
df -h /opt | tail -n 1
```

**When it worked:** the first line is the release (`6bd669c0 release/2026-12-21: …`); `app-new` and `build-fixes21.status` say `No such file or directory`; both processes `online`; the API line reads `"expected":233,"applied":233` and `api 200`; `/opt` has room for one more build.

## F2 · The fixes, into a new folder

```sh
cd /opt/costume-ai
if [ -e app-new ]; then
  echo "STOP - app-new is already there. Nothing was done."
else
  GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
    git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
  git -C app-new log --oneline -1
  [ "$(git -C app-new rev-parse HEAD)" = "<FIXES_SHA>" ] && echo "commit OK" || echo "WRONG COMMIT - stop"
  ls app-new/packages/db/migrations/*.sql | wc -l
fi
```

**When it worked:** `<FIXES_LINE>`, then `commit OK`, then `233`.

## F3 · Build, ONCE, then wait

```sh
cd /opt/costume-ai
if [ -e build-fixes21.status ] || [ ! -d app-new ]; then
  echo "NOT STARTED - the build was started before, or there is no app-new folder"
else
  cd /opt/costume-ai/app-new
  setsid nohup bash -c '
    export PATH=/opt/costume-ai/bin:$PATH
    echo "pnpm $(pnpm -v)"
    pnpm install --frozen-lockfile > ../install-fixes21.log 2>&1; echo "install: exit $?"
    ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-fixes21.log 2>&1; echo "packages: exit $?"
    ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-fixes21.log 2>&1; echo "web: exit $?"
    tail -n 3 ../build-web-fixes21.log
    echo BUILD-FINISHED
  ' > ../build-fixes21.status 2>&1 < /dev/null &
  cd /opt/costume-ai
fi
```

Then, every two or three minutes (changes nothing):

```sh
cat /opt/costume-ai/build-fixes21.status
```

**When it worked:** `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, the `○ (Static)` and `ƒ (Dynamic)` lines, and one `BUILD-FINISHED`. Any other `exit`: stop and paste it back.

## F4 · Switch (one block; it checks first and changes nothing if anything is missing)

```sh
cd /opt/costume-ai
S=build-fixes21.status; why=""
[ "$(grep -c '^BUILD-FINISHED$' $S 2>/dev/null)" = "1" ] || why="$why build-not-finished"
for p in install packages web; do grep -q "^$p: exit 0\$" $S 2>/dev/null || why="$why $p-failed"; done
[ -f app-new/apps/api/dist/server.js ] || why="$why no-api-build"
[ -f app-new/apps/web/.next/BUILD_ID ] || why="$why no-web-build"
[ "$(git -C app-new rev-parse HEAD 2>/dev/null)" = "<FIXES_SHA>" ] || why="$why wrong-commit"
[ "$(ls app-new/packages/db/migrations/*.sql 2>/dev/null | wc -l)" -eq 233 ] || why="$why migration-count"
PK=$(readlink -f app-new/apps/web/node_modules/pdfkit 2>/dev/null)
[ -n "$PK" ] && [ "$(grep -c 'A NULL anchor means' "$PK/../fontkit/dist/main.cjs" 2>/dev/null)" = "3" ] || why="$why fontkit-patch"
LAST=$(docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc "select name from costume_meta.migrations order by name desc limit 1")
[ "$LAST" = "0241_correct_heading_operation.sql" ] || why="$why database-at-$LAST"
if [ -n "$why" ]; then
  echo "NOT READY - nothing was changed:$why"
else
  STAMP=$(date +%Y%m%d-%H%M)
  if mv app app-prev-$STAMP && mv app-new app; then
    pm2 restart costume-api costume-web
    sleep 15; pm2 ls | grep costume
    curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:3250/sign-in
    curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
    echo "the old folder is app-prev-$STAMP"
  else
    echo "SWAP FAILED - restart nothing, paste this back"; ls -d app*
  fi
fi
```

**When it worked:** both processes `online`, `web 200`, `{"ok":true,"migrations":{"expected":233,"applied":233}} api 200`, and `the old folder is app-prev-…` (note it: `<APP_PREV2>`). `web 000` or `502` means it is still starting: wait ten seconds and run the two `curl` lines again.

## F5 · Only if the fixed site is wrong: go back

No migration ran, so the folder before it runs against the same database.

```sh
cd /opt/costume-ai
[ -d <APP_PREV2> ] && mv app app-fixes-bad-$(date +%Y%m%d-%H%M) && mv <APP_PREV2> app && pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
git -C app log --oneline -1
```

**When it worked:** the last line is the release again (`6bd669c0 …`), `api 200`.

## F6 · In a browser (signed in as a demo designer, then on a phone or at 390 px)

- `/about`: the globe hero starts straight under the About menu, with no blank strip.
- `/ask`: Speak and Ask are as tall as the question box.
- `/fashion-law`: the index's open book reads "Designs Act, 2000" with its chapter count at the right.
- `/discussion` on a phone: the Rooms list shows its rooms above the chat.
- `/admin` as the platform admin: the dashboard and Scripts read as before; `/admin/features` opens Settings on its Feature flags tab.
