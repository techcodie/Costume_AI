# Putting reference pictures, Pinterest links and sir's admin sidebar on the live site (costumedesigner.live)

For the next deploy. It takes the live site from `(#90)` to the main that holds PRs #91, #92 and #93. **Two new migrations, no new package and no new setting.**

What goes live (sir's decision of 14 December):

- **Pinterest, shown by Pinterest.** Paste the link of a public Pinterest pin, board or profile, and Pinterest's own embed shows it, live. No Pinterest app, no sign-in, and nothing asked of Pinterest. Two places:
  - **Moodboards ▸ Pinterest:** the person's own links.
  - **A board on the Pinterest mood board page:** that board's links, for the team.
  A `pin.it` link copied from the Pinterest phone app works too (#92): the server follows it to the pin or board it leads to.
  The old "Connect Pinterest" buttons are gone, and **Settings ▸ Connected apps ▸ Pinterest** says *Works by link*.
- **The consent form.** Before anyone works with pictures on a mood board or in the Image workspace, they are asked once to agree that the pictures are for reference only. Who agreed, and when, is recorded.
- **Saving is turned off, as far as a website can.** On those pages:
  - right-click, dragging a picture out, Ctrl/⌘+S and Ctrl/⌘+P do nothing;
  - printing leaves the pictures out;
  - the pictures blur when the window is left, and for a moment after Print Screen;
  - a faint mark with the person's name and the date lies over the pictures.

  **No website can stop a screenshot or a phone camera.** Nothing on screen claims it does; the mark is what makes a copy traceable.
- **The admin sidebar is sir's 14 December file, item for item (#93).** Orders and payments is under Overview as well as Commerce. Email marketing opens into Newsletters, Promotional offers and Welcome emails, and Welcome emails into People joining, People subscribing and Not subscribing, each with its count.
- **Reference pictures cannot be published on the portal.** A picture that has been on a mood board, a reference board or in the Image workspace, or that the AI made from one, is refused on the Community, gigs, the Marketplace and every CMS picture, with one sentence saying why. The database enforces it, and pictures already on boards are included.

Run every server command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- Paste the build block **once only**. Step 6 refuses to switch until the build has finished cleanly.

## Before you start

- **PRs #91, #92 and #93 are merged.** The server clones `main`.
- **The database changes, in two migrations.**
  - `0226` redefines one counting function for the admin sidebar. It only reads.
  - `0227` adds three tables, one column, three functions and triggers. Nothing is removed. It also fills the new reference-only list from the pictures already on boards.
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
curl -s -o /dev/null -w 'pin.it %{http_code}\n' https://pin.it/4bQcRlbGt
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- `/opt` has at least `4G` available.
- The migration line is `0225_cms_team_site_routes.sql`.
- The next line is `t`. The migration fills the list from every studio's boards, which needs that. If it is `f`, stop and tell me.
- The commit line ends in `(#90)`.
- There is **no `app-new` folder**. If there is one, stop and tell me.
- The last line is `pin.it 308`: the server can reach Pinterest's short links. Anything else does not stop the deploy (only `pin.it` links are affected, and they then ask for the full address), but paste it back afterwards.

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
ls app-new/packages/db/migrations | awk '$0 >= "0226"'
```

**When it worked:**
- The line after the clone ends in `(#93)`.
- The next line is `0`.
- Then `0226_cms_email_counts_by_kind.sql`, `0227_reference_only_pictures.sql`, and `meta` last.

A higher number than `(#93)` means something was merged after this runbook was written. Stop and paste it back.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-refimg.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-refimg.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-refimg.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-refimg.log
  echo BUILD-FINISHED
' > ../build-refimg.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-refimg.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Migrate and switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing. If the migration fails, it is rolled back whole, nothing is swapped, and the old site keeps running.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-refimg.status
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
    docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
      "select origin, count(*) from reference_only_pictures group by 1 order by 1"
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
- The first line is `applied 2 migration(s): 0226_cms_email_counts_by_kind.sql, 0227_reference_only_pictures.sql`.
- Both processes are `online`, and you see `web 200` and `api 200`.
- Then one line per kind of picture already on boards, such as `moodboard|12`. Pictures on boards are now reference-only. No lines at all means nothing on live was on a board yet; that is fine too.
- The last line is `the old folder is app-prev-…`. **Note that name.** Step 8 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the two `curl` lines again.

## 7 · Look at it in a browser

Sign in to https://costumedesigner.live as a designer.

- **Moodboards:** the consent form, *"Before you work with pictures here"*, appears once. Tick the box, then **Agree and continue**. Opened again, it does not ask again.
- A picture on a board carries a faint mark with your name and today's date. Right-clicking it says *"Right-click is turned off here…"*.
- **Moodboards ▸ Pinterest:** paste the link of a public Pinterest board. It shows, live, as on Pinterest.
- **On a phone:** in the Pinterest app, open a pin, tap Share, then Copy link. Paste it in the same box. The pin shows.
- **Mood boards (the Pinterest page) ▸ a board:** under the pins, **From Pinterest** takes a board, profile or pin link the same way.
- **Settings ▸ Connected apps:** Pinterest says *Works by link*.
- **Image workspace:** the consent form and the mark are there too.
- **/admin, signed in as the super admin:** the sidebar matches sir's 14 December file. Overview lists Orders and payments. Email marketing opens into its three kinds, and Welcome emails into its three.

## 8 · If anything is wrong

The migrations only add and redefine. But the old code checks at start that it knows every migration in the database, so going back takes one extra line: **the old folder is given the two new migration files**, which only lets it start. Nothing runs again.

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
cp app/packages/db/migrations/0226_cms_email_counts_by_kind.sql app/packages/db/migrations/0227_reference_only_pictures.sql "$PREV/packages/db/migrations/"
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:3251/health
```

**When it worked:** both processes `online`, and `api 200`.

After going back:
- The consent form, the mark and the Pinterest embeds are gone, and the old Pinterest screens return. The admin sidebar is the old one.
- The database still refuses to publish a reference picture. The old code does not know that refusal, so it shows a general error instead of the sentence.
- What was saved stays in the database for when the new code returns.

**Do not restore the backup** unless I ask you to. Restoring it would also throw away everything saved on the site since step 2.
