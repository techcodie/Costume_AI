# Putting 15 December on the live site (costumedesigner.live)

It takes the live site from `(#93)` to the main that holds PR #94. **One new migration, no new package, no new setting.**

What goes live:

- **Live editing shows sir's real pages (PR #94).** In /admin ▸ Site ▸ Live editing, the Home page, About us and Innovations used to open as a plain template ("Write a short, clear line…", "Need help? Contact us"), which looked nothing like the pages. Publishing one replaced the designed page with that template. Now they open as themselves, in their design, and every text on them can be typed over. Save draft keeps the words from visitors; Publish shows them. The design, pictures, counts and contact details never change.
- **About us is the designed page again.** On live it currently shows the template page sir published. After this deploy it shows the designed About us. Sir's three changes on the template:
  - the founder's name, **Mohit Dandwani**: step 7 carries it over to the founder card;
  - **"Costumes of Cinema"** in place of "CostumeAI Studio" in the hero line, and the founder card's **"Heads the Creative foundation of team"**: the designed page has no matching text for either. Sir types them where he wants them in Live editing.
- **Sample cards for Profile cards (step 8).** /admin ▸ Site ▸ Profile cards shows Shop 0, Movie merchandise 0, Design Studio 0 and Marketplace 0, so sir has no card to style. Step 8 adds sample cards, each named "(sample)" where a person reads it:
  - Shop: 3 brands and 6 products, each with a drawn picture;
  - Movie merchandise: 6 products;
  - Design Studio: 6 free designs;
  - Marketplace: the demo studio's listed pieces, shared with every studio.

  They show on the real Shop, Movie merchandise, Design Studio and Marketplace pages too, for everyone signed in. None of them can be bought:
  - **Shop:** the samples are out of stock. The Shop takes cash on delivery orders even while online payments are off, so a sample with stock could be ordered. The first run on live, on 14 Dec, added them with stock; step 8b sets it to 0.
  - **Movie merchandise** takes no orders, and **Design Studio** buying is not open.
  - **Marketplace:** buying is paid online only, and online payments are off.

  **Remove them before the Shop opens for real** (the command is in step 8). An admin who raises a sample's stock in /admin ▸ Shop makes it orderable at once.

Run every server command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- Paste the build block **once only**. Step 6 refuses to switch until the build has finished cleanly.

## Before you start

- **PR #94 is merged.** The server clones `main`.
- **The database changes.** One migration adds one table (`site_words`) and four functions. Nothing is removed or changed.
- **Touch only `costume-api` and `costume-web`.** The server is shared.

## 1 · Look

Nothing here changes anything.

```sh
cd /opt/costume-ai && ls -d app* && export PATH=/opt/costume-ai/bin:$PATH
pm2 ls | grep costume
df -h /opt
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations order by name desc limit 1"
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select rolsuper from pg_roles where rolname = current_user"
git -C app log --oneline -1
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- `/opt` has at least `4G` available.
- The migration line is `0227_reference_only_pictures.sql`.
- The next line is `t`.
- The commit line ends in `(#93)`.
- There is **no `app-new` folder**. If there is one, stop and tell me.

## 2 · Back up the database

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-*.dump | tail -n 2
```

**When it worked:** the new backup file is a few megabytes, about the size of the last one (4.3M) or larger.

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
- The line after the clone ends in `(#94)`.
- The next line is `0`.
- Then `0228_site_words.sql`, and `meta` last.

A higher number than `(#94)` means something was merged after this runbook was written. Stop and paste it back.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-15dec.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-15dec.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-15dec.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-15dec.log
  echo BUILD-FINISHED
' > ../build-15dec.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-15dec.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Migrate and switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing. If the migration fails, it is rolled back whole, nothing is swapped, and the old site keeps running.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-15dec.status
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
    curl -s -o /dev/null -w 'words %{http_code}\n' http://127.0.0.1:3251/v1/site/words/about-us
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
- The first line is `applied 1 migration(s): 0228_site_words.sql`.
- Both processes are `online`, and you see `web 200`, `api 200` and `words 200`.
- The last line is `the old folder is app-prev-…`. **Note that name.** Step 10 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the `curl` lines again.

## 7 · Carry the founder's name over

Sir typed **Mohit Dandwani** on the template's founder card. This puts it on the designed page's founder card. It changes nothing else, and does nothing if About us already has saved words.

```sh
cd /opt/costume-ai
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "insert into site_words (page, words, published_at) values ('about-us', jsonb_build_object('us.team.card.15m9ipm', 'Mohit Dandwani'), now()) on conflict (page) do nothing returning page"
```

**When it worked:** it prints `about-us`, then `INSERT 0 1`. `INSERT 0 0` alone means About us already had saved words: nothing was changed, and that is fine.

## 8 · Sample cards for Profile cards

This adds the sample cards once. Running it again adds nothing.

```sh
cd /opt/costume-ai/app
( set -a; . <(grep -E '^(DATABASE_URL|S3_[A-Z_]+)=' ../.env); set +a
  node_modules/.bin/tsx scripts/sample-catalogue.mts )
```

**When it worked:**
- `sample catalogue: 18 pictures · 3 brands · 6 shop products · 6 merchandise · 6 designs`
- `sample catalogue: 5 of the demo studio's listed pieces published to every studio's marketplace`. A number below 5 is fine: a piece somebody sold or withdrew is not shared.

To take every sample away later, the same block with `--remove` after `sample-catalogue.mts`. It deletes exactly what this step added, and nothing an admin made.

## 8b · Make the sample Shop products out of stock

Only for a site where step 8 ran before this step existed (live: 14 Dec). The script now adds them out of stock; this does the same for the six already there, found by their fixed ids. It changes nothing else, and running it again changes nothing.

```sh
cd /opt/costume-ai
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -At <<'SQL'
update cms_shop_products set stock = 0
  where id in ('5a3b1e00-0000-4000-8000-000000000011', '5a3b1e00-0000-4000-8000-000000000012', '5a3b1e00-0000-4000-8000-000000000013',
               '5a3b1e00-0000-4000-8000-000000000014', '5a3b1e00-0000-4000-8000-000000000015', '5a3b1e00-0000-4000-8000-000000000016')
    and stock <> 0;
select count(*) || ' sample products can be ordered' from cms_shop_products
  where id in ('5a3b1e00-0000-4000-8000-000000000011', '5a3b1e00-0000-4000-8000-000000000012', '5a3b1e00-0000-4000-8000-000000000013',
               '5a3b1e00-0000-4000-8000-000000000014', '5a3b1e00-0000-4000-8000-000000000015', '5a3b1e00-0000-4000-8000-000000000016')
    and stock > 0;
select count(*) || ' orders for a sample' from cms_orders o, jsonb_array_elements(o.items) i
  where i->>'productId' in ('5a3b1e00-0000-4000-8000-000000000011', '5a3b1e00-0000-4000-8000-000000000012', '5a3b1e00-0000-4000-8000-000000000013',
                            '5a3b1e00-0000-4000-8000-000000000014', '5a3b1e00-0000-4000-8000-000000000015', '5a3b1e00-0000-4000-8000-000000000016');
SQL
```

**When it worked:** `UPDATE 6` (or `UPDATE 0` on a second run), then `0 sample products can be ordered` and `0 orders for a sample`. A number above 0 on the last line means somebody ordered a sample before this ran: it is in /admin ▸ Commerce ▸ Orders and payments, to cancel.

## 9 · Look at it in a browser

1. Open https://costumedesigner.live/about/us signed out. It is the designed About us: "One studio for every look in…", Who we are, the team cards, Vision, the questions and Contact us. The first team card says **Mohit Dandwani**, with **M** in its circle.
2. Sign in to https://costumedesigner.live/admin as sir. Open **Site ▸ Live editing ▸ Innovations**. The right side is the Innovations page itself, with dashed outlines round its texts. Click "Put together" near the bottom and type a word: the bar says `1 unsaved change`. Press **Discard**.
3. Open **About us** in the same sitemap. Its founder card says Mohit Dandwani. The state reads `Published`.
4. Open the **Home page**: the globe page, in its design.
5. Open **Site ▸ Profile cards**. Shop, Movie merchandise and Design Studio each read 6, each with a card and its picture. Marketplace reads 0 while live has **New listings wait for review** on: the shared pieces wait in **Commerce ▸ Marketplace**, and once each is approved there, Marketplace reads the number step 8 printed.

## 10 · If anything is wrong

The migration only adds. But the old code checks at start that it knows every migration in the database, so going back takes one extra line: **the old folder is given the new migration file**, which only lets it start. Nothing runs again.

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
cp app/packages/db/migrations/0228_site_words.sql "$PREV/packages/db/migrations/"
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:3251/health
```

**When it worked:** both processes `online`, and `api 200`.

After going back, About us shows sir's template page again, as it does today. The words saved in Live editing stay in the database for when the new code returns. The sample cards stay too: they are data, and the old code shows them the same way.

**Do not restore the backup** unless I ask you to. Restoring it would also throw away everything saved on the site since step 2.
