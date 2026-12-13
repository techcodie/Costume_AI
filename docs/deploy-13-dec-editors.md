# Putting the one-place editors on the live site (costumedesigner.live)

For the next deploy. It takes the live site to the main that holds PR #84 (and #83 before it). **Three migrations (0202, 0203, 0204), no new package and no new setting.**

**If `deploy-13-dec.md` was never run, run this one instead.** This main also holds PR #82 (Sign out in one click, Shop additions reaching the Shop, Fill sample names), so it carries everything that runbook would have put live. Both start from migration `0201_note_files.sql`.

What goes live (sir asked for all of it on 13 December):

- **Shop: a product is edited in one place.**
  - Add product, Edit, or a click on a product's row opens one drawer.
  - At its top is the Shop's own product card. It changes as you type, so you see the card buyers will see before saving.
  - Under the card it says whether the product will be on the Shop once saved, and why not when it will not.
  - A product has **up to twelve pictures**. The first is the cover on the Shop card, and the arrows change the order.
  - One Save keeps the details and the pictures together.
  - On the Shop, a product's page shows all its pictures, with small pictures below to switch between them.
  - A picture already set through the old Edit card becomes that product's first picture.
- **Marketplace: a listing is edited in one place.**
  - Edit, or a click on the row, opens a drawer with the Marketplace's own card on top. It follows what is typed.
  - Title, rent or sell, prices, deposit, city, condition, sizes and description are saved to the seller's listing and to what buyers see, together.
  - The seller's pictures are shown and not changed here: they are the seller's.
- **Freelancers: a profile is edited in one place.**
  - Edit, or a click on the row, opens a drawer with the Community's own card on top. It follows what is typed.
  - Name, role, craft, caption, city, years, rate and availability are saved to the profile and to the published Community card, together.
  - Verify and Show or Hide work from the same drawer.
- **Page text with formatting.**
  - In **Menus and pages ▸ a page**, the long texts have a small toolbar: bold, italic, underline, subheading, lists, alignment, font, size, colour and links. These long texts are a heading's text, a text section, a card's text and an answer.
  - The page's preview shows it as you type, and the published page shows it the same way.
  - No HTML is stored. The words are always kept as plain text too.
- **"Edit card" is gone from Shop, Marketplace, Freelancers and Tailor network.** What it saved for those four was never shown on the site. Design Studio, Movie Merchandise and Components keep it, because the site does show their card looks.
- **Scripts whose scene headings are printed small now split into scenes (PR #84).** Sir's series scripts print each heading as a small label (`Scene 12   DAY 3   <place>`) over larger body text. The parser treated those small labels as a page footer and removed them, so a 24-page episode came back as one scene. Now every scene is found, numbered as printed, and the place is listed without the day.
  - **A script uploaded before this deploy keeps its old one-scene breakdown.** Re-parse it after the deploy. Uploading the same file again does not work: a file already in the project is matched by its contents, and the stored breakdown comes back unchanged. Other scripts parse exactly as before.

Run every server command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- Paste the build block **once only**. Step 6 refuses to switch until the build has finished cleanly.

## Before you start

- **PR #84 is merged.** The server clones `main`.
- **The database changes.** Three migrations add to it and remove nothing:
  - `0202_shop_product_pictures.sql`: a product's pictures.
  - `0203_cms_listing_profile_edits.sql`: the admin's listing and profile edits.
  - `0204_cms_rich_text_content.sql`: Settings' Content keeps a page's formatting only while its words stand.
- **Step 2's backup is not optional this time.**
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
- The migration line is `0201_note_files.sql`.
- The last line ends in `(#81)` or `(#82)`.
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
ls app-new/packages/db/migrations | tail -n 4
```

**When it worked:**
- The line after the clone ends in `(#84)`, the change that last brought this runbook up to date.
- The next line is `0`.
- The last three file names are `0202_shop_product_pictures.sql`, `0203_cms_listing_profile_edits.sql` and `0204_cms_rich_text_content.sql`, followed by `meta`.

A higher number than `(#84)` means something was merged after this runbook was written. Stop and paste it back.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-editors.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-editors.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-editors.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-editors.log
  echo BUILD-FINISHED
' > ../build-editors.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-editors.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Migrate and switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing. If a migration fails, that migration is rolled back whole, nothing is swapped, and the old site keeps running.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-editors.status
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
- The first line is `applied 3 migration(s): 0202_shop_product_pictures.sql, 0203_cms_listing_profile_edits.sql, 0204_cms_rich_text_content.sql`.
- Both processes are `online`, and you see `web 200` and `api 200`.
- The last line is `the old folder is app-prev-…`. **Note that name.** Step 8 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the two `curl` lines again.

## 7 · Look at it in a browser

Sign in to https://costumedesigner.live/admin as sir.

- **Shop ▸ Products ▸ Add product.**
  - The drawer's top is the Shop card. Type a name and a price, and the card follows.
  - Add two pictures. Move the second one earlier with ←, and it becomes the Cover.
  - Save. The message says it is on the Shop now.
  - On the site's **Shop**, the card shows the cover. The product's page shows both pictures, and a click on the small one switches the big one.
- **Marketplace ▸ click a listing.**
  - The drawer's top is the Marketplace card. Change the price and the card follows.
  - Save, and the Marketplace on the site shows the new price.
  - Put the price back the same way if it was a real listing.
- **Freelancers and gigs ▸ click a profile.**
  - The drawer's top is the Community card. Change the caption.
  - Save, and https://costumedesigner.live/graphic-designers shows it.
  - Put it back if it was a real profile.
- **Menus and pages ▸ open a page with a text section.**
  - Select a word, click **B**, and pick a font. The preview shows it bold and in that font.
  - Publish. The page on the site shows the same.
- **Tailor network:** a workshop's row has no Edit card. Verify and Remove verification are still there.
- **Sir's script:** re-parse it. There is no button for this while the parser version is unchanged, so it is one request from a signed-in browser (`POST /api/scripts/<id>/reparse`); `GET /api/scripts/<id>/reparse/preview` first says what will change and writes nothing. Done for sir's episode on 13 December, after this deploy.
  - The contact sheet shows one card per scene, not `1 scenes`, numbered as the script prints them.
  - A card's place reads as the place alone, with no `DAY …` in front of it.

## 8 · If anything is wrong

The three migrations only add. The old folder runs on the new database as it is:

- It shows a page's plain words and leaves the formatting out.
- It does not show a product's extra pictures.
- It never calls the new listing and profile edits.

Put it back:

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
```

**When it worked:** both processes `online`.

**Do not restore the backup** unless I ask you to. Restoring it would also throw away everything saved on the site since step 2.

One thing to know before going back: with the old code, a page saved again from **Menus and pages** loses its formatting. Its words stay.
