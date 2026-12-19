> **Superseded by `docs/deploy-release-19-dec.md`. Do not run this runbook: it was never run on live, and that release carries everything below.**

# Putting sir's Fashion Law Library on the live site (costumedesigner.live)

It takes the live site to the main that holds PR #98: sir's Fashion Law Library (#97) and the fixes from the full check after it (#98). It works from either starting point:

- from `(#96)`, if `docs/deploy-16-dec.md` has been run;
- from `(#94)`, if it has not. Then this deploy brings #96 too (Live editing on every page), and `docs/deploy-16-dec.md` is not needed.

**Three new migrations, no new package, no new setting.**
- `0229_fashion_law.sql` adds five tables, for a person's drafts, matters, saved answers, pictures and review requests. It also adds the four functions behind Consult us ▸ Design reviews.
- `0230_fashion_law_live_page.sql` adds one row to Site ▸ Menus and pages, so Live editing can open the library.
- `0231_cms_project_first_scene.sql` replaces one function, so a production opens again in /admin ▸ Projects and characters. It has failed on the live site since the 7 December CMS: the function read a column an older migration had removed.

Neither changes or removes anything that is already there.

What goes live: sir's "Fashion Law Library 1.html" (16 December), as a working page.

- **Where it is:**
  - Designers: **Resources ▸ Fashion Law Library** (`/fashion-law`).
  - Students: **Fashion Laws** (`/students/laws`). The class's old list of official sources moves one click away (`/students/laws/sources`).
- **Law library:** his eleven books and 202 chapters, his index, shelf and chapter reader. Tag chapters, ask a question, and get an answer that names its chapters. Each chapter and book downloads as PDF, Word or HTML.
  - The live site has no AI model connected, so every answer is the library's own text, with the line "AI answers are switched off for this page". Nothing says a model wrote it.
- **File a design:** his seven steps, from the matter to the dossier.
  - The dossier is saved to the person's account as they type.
  - Pictures are shrunk in the browser as in his file and kept privately.
  - The dossier exports as PDF, Word or HTML.
  - **Send for review** reaches the Styleit team or the Admin. A lawyer's copy downloads for the person to send.
- **Protect and enforce:** his rights compared, Which fits me, the filing roadmaps, the "someone copied me" steps (ticks kept), and the notice letter (kept, exportable).
- **Glossary:** his 36 terms, by search and by letter, with Read more and Ask about this.
- **Saved:** answers kept whole with who wrote them, the dossier's readiness, review requests with the reviewer's reply, and the matters put aside.
- **Admin:** **Consult us ▸ Design reviews** lists the review requests. Admins can read one, see its pictures, move it to In review, then Reviewed with a reply.
  - The reply shows in the designer's Saved tab.
  - An email is queued to the designer.
  - Every move leaves a row in the audit log.
- **Live editing:** the page is in Site ▸ Live editing. Its fixed words can be typed over like the other designed pages.

**Emails wait in the outbox.** The live site has no mail server, as before. The care-address email on a new review and the designer's email on a reply are queued like every other email.

Run every server command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- Paste the build block **once only**. Step 6 refuses to switch until the build has finished cleanly.

## Before you start

- **PR #98 is merged.** The server clones `main`.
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
- The commit line ends in `(#96)` or `(#94)`. **Tell me which.**
- There is **no `app-new` folder**. If there is one, stop and tell me.

## 2 · Back up the database

This deploy adds tables, so the backup matters this time.

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-*.dump | tail -n 2
```

**When it worked:** the new backup file is about the size of the last one, or larger. **Note its name.**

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
- The line after the clone ends in `(#98)`.
- The next line is `0`.
- Then, in order: `0228_site_words.sql`, `0229_fashion_law.sql`, `0230_fashion_law_live_page.sql`, `0231_cms_project_first_scene.sql` and `meta`, and nothing else.

A higher number than `(#98)` means something was merged after this runbook was written. Stop and paste it back.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-law.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-law.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-law.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-law.log
  echo BUILD-FINISHED
' > ../build-law.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-law.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing. If a migration fails, nothing is swapped and the old site keeps running.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-law.status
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
    curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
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
- The first line is `applied 3 migration(s): 0229_fashion_law.sql, 0230_fashion_law_live_page.sql, 0231_cms_project_first_scene.sql`.
- Both processes are `online`, and you see `web 200`.
- The API line is `{"ok":true,"migrations":{"expected":224,"applied":224}} api 200`.
  - 224 is the new code counting its own migrations; the old code counts 221. So `224` and `224` mean the new code is the one running and all three new migrations are in.
- The last line is `the old folder is app-prev-…`. **Note that name.** Step 8 needs it.

If `web` prints `000` or `502`, or the API line is not there yet, the site is still starting. Wait ten seconds and run the two `curl` lines again.

## 7 · Look at it in a browser

Sign in to https://costumedesigner.live as a designer.

1. **Resources ▸ Fashion Law Library**: sir's page, with his five tabs along the top.
2. **Law library**:
   - Open a chapter. The reader opens, and the arrows at its top go to the next and previous chapter.
   - Ask "How long does a registered design last?". The answer names its chapters and says "AI answers are switched off for this page".
   - Press **Save answer**.
3. **File a design**: type a matter name. Reload the page; the name is still there.
4. **Saved**: the answer you saved is there, saying it is the library text.

Then sign in to https://costumedesigner.live/admin as sir:

5. **Consult us ▸ Design reviews**: the list opens. It is empty until someone sends a design for review.
6. **Site ▸ Live editing ▸ Fashion law library**: the library's own page, with its words outlined. Do not save anything.
7. **Projects and characters**: open any production. Its characters are listed, each with the scene it first appears in (or `-`). Before this deploy, no production opened.

## 8 · If anything is wrong

The migrations stay. 0229 and 0230 only add, so the code coming back later finds everything people saved in the meantime. 0231 only replaces one function with a working one that takes the same input and gives the same fields, so the old code reads it the same way, and it works there too.

The old code uses none of the new tables, with **one exception: a studio's Export everything.** It reads every table a studio has, and each law table refuses a reader who is not the person the papers belong to. So while the old code runs, every export fails and says "The export could not be built: no acting user is set". Nothing is lost, and exports work again once the fix is deployed.

This was rehearsed on 16 December: main's API suite ran against a database carrying 0229 and 0230, giving `Tests  7 failed | 3124 passed (3131)`.
- Five failures are that export.
- One is a studio closure that went ahead without its export, because the export could not be built. That is why the block below checks for studios waiting to close.
- One only counts sir's pages, which are now 26 instead of 25.

That rehearsal was before 0231 was added. 0231 changes no table, and the old code calls the function it replaces in the same way.

But the old code checks at start that it knows every migration in the database. So going back takes one extra line: **the old folder is given the three new migration files**, which only lets it start. Nothing runs again.

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
cp app/packages/db/migrations/0229_fashion_law.sql app/packages/db/migrations/0230_fashion_law_live_page.sql \
   app/packages/db/migrations/0231_cms_project_first_scene.sql "$PREV/packages/db/migrations/"
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select count(*) from org_closures where completed_at is null and cancelled_at is null"
```

**When it worked:**
- Both processes are `online`.
- The API line is `{"ok":true,"migrations":{"expected":224,"applied":224}} api 200`.
- The last line is the number of studios waiting to close. If it is **not `0`**, tell me straight away. A studio whose closing day comes while the old code runs would be closed without its export.

- While the old code runs, Site ▸ Live editing lists "Fashion law library" (a draft page). Opening it there shows a plain template. Leave it alone.

**Do not restore the backup** unless I ask you to. Restoring it would also throw away everything saved on the site since step 2.
