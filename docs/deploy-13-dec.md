# Putting the 13 December fixes on the live site (costumedesigner.live)

> **If this has not been run yet, run `deploy-13-dec-editors.md` instead.** Its main holds PR #82 as well, so it puts all of this live too, together with the one-place editors.

For the next deploy. It takes the live site from main `8d6c8ea0` (PR #81, switched on 12 December at 09:34 server time) to the main that holds PR #82. **No migration, no new package and no new setting**, so it is shorter than `deploy-11-dec.md`, and going back is a plain folder swap.

What goes live:

- **Sign out in one click, from every page.**
  - The top bar has a **Sign out** button. It always shows the word, on a laptop and on a phone.
  - Signed in, the top bar's **Register** button is named **Account** and shows a person. It still opens who you are, your studios and Sign out.
  - The admin panel (`/admin`) has **Sign out** in its top bar. It had none.
  - The sign-in page, opened while signed in, names the open account and offers **Sign out**. Signing in below as somebody else still switches straight to that account.
  - On a phone, the side menu's Sign out has a bigger tap target.
- **The admin panel's Shop: what you add reaches the Shop.**
  - **Add brand** starts **Verified**. Pending is still a choice in the form.
  - **Add product** starts **Live**.
  - After a save, the message says whether the product is on the Shop now. When it is not, it gives every reason and what to click, for example "not verified yet (Verify it in Brands)".
  - Before this, both started Pending, so what sir typed was saved and shown nowhere.
- **Video analysis ▸ Names:** **Fill sample names** fills sir's thirty sample names in a sample-data studio. **Fill names from the labels** fills real names from the transcript's speaker labels. Neither ever writes over a name somebody typed.

Run every server command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- Paste the build block **once only**. Step 6 refuses to switch until the build has finished cleanly.

## Before you start

- **PR #82 is merged.** The server clones `main`.
- **Nothing in the database changes.** The newest migration stays `0201_note_files.sql`. Step 6 still runs the migration command, and it applies nothing.
- **Touch only `costume-api` and `costume-web`.** The server is shared.

## 1 · Look

```sh
cd /opt/costume-ai && ls -d app* && export PATH=/opt/costume-ai/bin:$PATH
pm2 ls | grep costume
df -h /opt
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations order by name desc limit 1"
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- `/opt` has at least `4G` available.
- The migration line is `0201_note_files.sql`.
- There is **no `app-new` folder**. If there is one, stop and tell me.

## 2 · Back up the database

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-*.dump
(cd app && command -v pnpm && pnpm -v)
```

**When it worked:**
- The new backup file is a few megabytes, about the size of the last one or larger.
- The last two lines are `/opt/costume-ai/bin/pnpm` and `9.15.9`.

## 3 · The new code, into a new folder

```sh
cd /opt/costume-ai
GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
  git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
git -C app-new log --oneline -1
git -C app-new status --short | wc -l
```

**When it worked:**
- The second-to-last line ends in `(#82)`, the change that last brought this runbook up to date.
- The last line is `0`.

A higher number at the end of the second-to-last line means something was merged after this runbook was written. Stop and paste it back.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-13dec.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-13dec.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-13dec.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-13dec.log
  echo BUILD-FINISHED
' > ../build-13dec.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-13dec.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-13dec.status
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
- The first line is `applied 0 migration(s)`.
- Both processes are `online`, and you see `web 200` and `api 200`.
- The last line is `the old folder is app-prev-…`. **Note that name.** Step 8 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the two `curl` lines again.

## 7 · Look at it in a browser

Sign in at https://costumedesigner.live:

- **As any demo sign-in:**
  - The top bar shows **ACCOUNT** and **SIGN OUT**.
  - Sign out goes to the sign-in page.
  - Open https://costumedesigner.live/sign-in while signed in. It names the account and offers Sign out.
- **In `/admin` as sir:**
  - **Sign out** is in the top bar.
  - Open **Shop ▸ Brands and designers ▸ Add brand**. It starts Verified.
  - Then open **Products ▸ Add product**. It starts Live.
  - The message after saving says "it is on the Shop now", and the product shows on the site's **Shop**.
- **As `designer@costumeai.studio`:** Video analysis ▸ the sample analysis ▸ Names ▸ **Fill sample names** fills the empty names.

## 8 · If anything is wrong

No migration ran, so the old folder runs as it is. Put it back:

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
```

**When it worked:** both processes `online`.
