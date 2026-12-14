# Putting 14 December on the live site (costumedesigner.live)

For the next deploy. It takes the live site from `(#84)` to the main that holds PR #90. **It replaces `deploy-13-dec-headings.md`**: that one was never run, and this main carries PR #85 too. **New migrations, no new package and no new setting.**

What goes live:

- **One scene heading printed twice is one scene (PR #85).** Sir's uploaded episode prints one heading twice, at the foot of one page and again at the top of the next. The breakdown showed that scene twice, the first card empty. Now it is one card, and a line above the cards says which page printed it twice. A scene number printed on two scenes is now said too.
- **Pinterest pictures are no longer copied (PR #86).** Pinterest's rules forbid keeping copies of pins. "Your Pinterest boards" now shows the pins live from Pinterest, each with a link back to it, and nothing is stored. Pasting a pin link no longer copies the picture. (Pinterest is not connected on the live site yet, so nothing was ever copied there.)
- **Story days from the DAY numbers in the headings (PR #87).** A heading such as `DAY 2 <place>` now starts story day 2. Scene Studio's story-day line counts them. Nothing needs re-parsing for this.
- **The Image workspace is one flow (PR #88).**
  - Any picture in My Library has **Open in Image workspace**.
  - A character's page and Look review open the Image workspace for that character or costume.
  - A generated picture has **Attach to this costume**, and the attached picture shows in Look review.
- **Scene Studio's figures follow an upload (PR #89).** After a script is uploaded, the figures at the top (scenes, characters, pages) show the new script's at once, without a reload.
- **Sir's 14 December admin pages (PR #90)**, every page in his file:
  - **Overview:** Team management and a team member's page, for the super admin only. Each team member opens only the sections picked for them, and the server refuses the rest.
  - **Registrations:** Overview, Costume designers and Production houses with who each registered, Freelancers by category, Cast, Crew, Directors, Students, Brands, Instagram brands.
  - **Projects:** Scripts.
  - **Our content:** Content pages, Catalog management.
  - **Commerce:** Subscriptions, and an order's page with its tax invoice.
  - **Marketing:** Overview, Email marketing (newsletters, offers, welcome emails), WhatsApp campaigns, Audiences and lists, Email designer, Email templates. WhatsApp campaigns are kept as drafts until a WhatsApp provider is chosen.
  - **Influencers:** Registered influencers, scripts, coupons and conversions.
  - **Site:** Profile cards with Sections, the Page designer (Desktop, Tablet, Mobile), Live editing ("Edit this page" on the site for the admin team).
  - The super admin, and your own account, can no longer be suspended, demoted or have their role changed by mistake.

Run every server command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- Paste the build block **once only**. Step 6 refuses to switch until the build has finished cleanly.

## Before you start

- **PR #90 is merged.** The server clones `main`.
- **The database changes.** The migrations add tables, columns and functions, and widen four constraints. Nothing is removed. They are listed in step 3.
- **Step 2's backup is not optional this time.**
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
grep -c '^SMTP_HOST=.' .env
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select email, admin_role from users where is_platform_admin order by email"
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- `/opt` has at least `4G` available.
- The migration line is `0204_cms_rich_text_content.sql`.
- The commit line ends in `(#84)`.
- The `SMTP_HOST` line is `1`: mail is set up, so welcome emails and campaigns can go out. `0` does not stop the deploy; say so, and those mails stay unsent.
- The last lines list the admin accounts, one per line, each with its role.
- There is **no `app-new` folder**. If there is one, stop and tell me.

**Paste the admin list back to me.** If sir's own sign-in is not in it, he cannot open `/admin`. I will give you the one line that lets him in.

## 2 · Back up the database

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
ls app-new/packages/db/migrations | awk '$0 >= "0205"'
```

**When it worked:**
- The line after the clone ends in `(#90)`.
- The next line is `0`.
- Then the fourteen new migrations, one per line, and `meta` last:
  - `0205_cms_scripts.sql`
  - `0206_cms_registrations.sql`
  - `0207_cms_order_invoices.sql`
  - `0208_cms_subscriptions.sql`
  - `0209_cms_team.sql`
  - `0210_cms_protect_super_admin.sql`
  - `0211_cms_catalog.sql`
  - `0212_cms_influencers.sql`
  - `0215_cms_marketing.sql`
  - `0216_cms_page_cards.sql`
  - `0217_cms_page_designer.sql`
  - `0218_cms_page_card_sections.sql`
  - `0219_cms_page_card_parts.sql`
  - `0225_cms_team_site_routes.sql`
  - `meta`

A higher number than `(#90)` means something was merged after this runbook was written. Stop and paste it back.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-14dec.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-14dec.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-14dec.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-14dec.log
  echo BUILD-FINISHED
' > ../build-14dec.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-14dec.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Migrate and switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing. If a migration fails, that migration is rolled back whole, nothing is swapped, and the old site keeps running.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-14dec.status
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
- The first line is `applied 14 migration(s): 0205_cms_scripts.sql, …`, ending in `0225_cms_team_site_routes.sql`.
- Both processes are `online`, and you see `web 200` and `api 200`.
- The last line is `the old folder is app-prev-…`. **Note that name.** Step 9 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the two `curl` lines again.

## 7 · Sir's script

**Re-parse sir's episode once (PR #85).** Its stored breakdown was made before the repeated-heading fix, which keeps the parser version, so Scene Studio offers no button for it. It is one request from a signed-in browser. **Tell me and I will run it; it needs your yes first.**

1. `GET /api/scripts/<id>/reparse/preview` writes nothing. It says how many scenes there are now and after, and how many analyses would lose their scene. Expect **one scene fewer**, and **0 analyses losing their scene**. If any would, stop there.
2. `POST /api/scripts/<id>/reparse` does it.

Then open **Scene Studio** on that episode:

- Every scene number is on one card, in order, with no empty card.
- Above the cards: *"One scene heading is printed twice in a row with nothing between…"*, with its page.
- The story-day line counts the days from the DAY numbers in the headings.

## 8 · Look at it in a browser

Sign in to https://costumedesigner.live/admin as sir. The new sidebar groups are **Registrations**, **Marketing** and **Influencers**, and **Site** has Profile cards and Live editing.

- **Team management** (Overview): sir's own row says Super admin, and it has no Suspend. Add a member only for a real person: their invitation email goes out at once.
- **Registrations ▸ Overview:** every account by type. **Costume designers** opens a drop-down of who they registered.
- **Projects ▸ Scripts:** the uploaded scripts, sir's episode among them.
- **Commerce ▸ Orders and payments ▸ a paid order:** its page has **Generate invoice**. Once made, **View invoice** opens the tax invoice.
- **Marketing ▸ Email marketing ▸ Welcome emails:** four cards. Nothing goes out until a welcome is written and switched On.
- **Our content ▸ Content pages ▸ Add content page:** an article opens in the **Page designer**. Switch Desktop, Tablet and Mobile. Publish, and it opens at `costumedesigner.live/p/<its address>`. Delete it again if it was only a try.
- **Site ▸ Profile cards ▸ Sections:** the Shop card's sections are outlined. Hide one and the card follows. Leave without saving: **Reset design** would also clear a design already saved.
- **Site ▸ Live editing:** pick a page. Click a word, change it, then **Discard**.
- **Pinterest:** a mood board says *"Pinterest is not connected yet by the studio"*. That is expected until a Pinterest app is made.
- **Image workspace:** My Library ▸ a picture ▸ **Open in Image workspace** opens it there.

## 9 · If anything is wrong

The migrations only add, so the old folder runs on the new database. This was rehearsed on 14 December: the live code, `(#84)`, ran its whole API test suite against a database carrying all fourteen new migrations, and every test passed (207 files, 2,914 tests).

Put it back:

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
```

**When it worked:** both processes `online`.

After going back, the 14 December admin pages are gone from the sidebar, and what was saved in them stays in the database for when the new code returns. A script re-parsed in step 7 keeps its new breakdown; the old code shows it as stored.

**Do not restore the backup** unless I ask you to. Restoring it would also throw away everything saved on the site since step 2.
