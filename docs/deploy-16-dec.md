# Putting 16 December on the live site (costumedesigner.live)

It takes the live site from `(#94)` to the main that holds PR #96. **Code only: no new migration, no new package, no new setting.** Nothing in the database changes.

What goes live:

- **Live editing works on every page the app draws (PR #96).** Sir: "live editing is working in 2 pages only". In /admin ▸ Site ▸ Live editing, only Home page, About us and Innovations opened as themselves; the other entries showed a plain template with starter text. Now these open as the real page, with their texts ready to type over:
  - Plans and pricing, Shop, Movie Merchandise, Marketplace, Freelance gigs
  - Tailor network, Size Universe, Measurements library, Made to measure
  - Components, Costume AI Research, Community, Consult us, Design Studio

  FAQ and Contact us open About us at their section. Help centre, Security, Consent forms and the three policies stay text pages, and Live editing now says where each shows on the site.
- **About us, Innovations and Home in Live editing scroll again.** In sir's screenshot the About nav sat over the page and the page was cut at the sides ("BOUT US"); only its first screen could be reached. Now the page scrolls in the frame, whole, with its nav at the top.
- Only words change. Products, listings, people, prices and counts are the app's records and change where they are kept. Design Studio's card names are renamed in Site ▸ Menus and pages.
- **A guest's My mood boards asks the consent form.** Cast, crew and directors invited to a production have My mood boards. The consent form and the name on the watermark (14 Dec) did not reach them: the API refused a guest the consent. Now a guest is asked, like everybody else.

Run every server command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- Paste the build block **once only**. Step 6 refuses to switch until the build has finished cleanly.

## Before you start

- **PR #96 is merged.** The server clones `main`.
- **Touch only `costume-api` and `costume-web`.** The server is shared.

## 1 · Look

Nothing here changes anything.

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
- The migration line is `0228_site_words.sql`.
- The commit line ends in `(#94)`.
- There is **no `app-new` folder**. If there is one, stop and tell me.

## 2 · Back up the database

Nothing in this deploy writes to it, but a backup costs a minute.

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-*.dump | tail -n 2
```

**When it worked:** the new backup file is about the size of the last one, or larger.

## 3 · The new code, into a new folder

```sh
cd /opt/costume-ai
GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
  git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
git -C app-new log --oneline -1
git -C app-new status --short | wc -l
ls app-new/packages/db/migrations | awk '$0 >= "0228"'
```

**When it worked:**
- The line after the clone ends in `(#96)`.
- The next line is `0`.
- Then `0228_site_words.sql` and `meta`, and nothing else: no new migration.

A higher number than `(#96)` means something was merged after this runbook was written. Stop and paste it back.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-16dec.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-16dec.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-16dec.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-16dec.log
  echo BUILD-FINISHED
' > ../build-16dec.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-16dec.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing. The migration step finds nothing to do; it runs only so that a surprise would stop the switch.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-16dec.status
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
    curl -s -o /dev/null -w 'shop words %{http_code}\n' http://127.0.0.1:3251/v1/site/words/shop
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
- The first line is `applied 0 migration(s): `.
- Both processes are `online`, and you see `web 200`, `api 200` and `shop words 200`. The old code answers 404 for the shop's words, so 200 means the new code is the one running.
- The last line is `the old folder is app-prev-…`. **Note that name.** Step 8 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the `curl` lines again.

## 7 · Look at it in a browser

Sign in to https://costumedesigner.live/admin as sir and open **Site ▸ Live editing**.

1. **Shop**: the right side is the Shop page itself, with dotted outlines round its texts. Click one, type a word: the bar says `1 unsaved change`. Press **Discard**.
2. **Plans and pricing**, **Marketplace**, **Freelance gigs**, **Tailor network**: each is its own page, not a template.
3. **About us**: scroll down inside the page. It moves, the nav stays at the top, and "ABOUT US" is whole at the left.
4. **FAQ**: About us opens at its questions.
5. **Help centre**: a text page, with a note saying where it shows on the site.

## 8 · If anything is wrong

No migration came with this deploy, so going back is just swapping the folders back.

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:3251/health
```

**When it worked:** both processes `online`, and `api 200`. Words saved in Live editing on the new pages stay in the database for when the new code returns.

**Do not restore the backup** unless I ask you to. Restoring it would also throw away everything saved on the site since step 2.
