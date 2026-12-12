# Putting everything up to 11 December on the live site (costumedesigner.live)

**Done: run on 12 December 2026.** Live switched to `8d6c8ea0` (#81) at 09:34 server time; the old folder is `app-prev-20261212-0934`. The next deploy follows **`deploy-13-dec.md`**.

For the next deploy. It takes the live site from main `96abb157` (PR #69, switched on 9 December) to the main that holds PR #70 to PR #81. **It replaces `deploy-10-dec.md`**, which was never run: everything that runbook put live is included here.

What goes live:

- **From 10 December (PR #70 to #74):**
  - Video analysis, the page with eight tabs.
  - Scene Studio's "✦ Scene intelligence & Look studio".
  - Readable buttons and faster pictures.
  - The 11 December UI fixes.
  - Parser 0.6.2: a script uploaded before this deploy shows a re-parse banner.
- **From 11 December (PR #75):**
  - **Consult us**, as sir's file has it:
    - Ask us more books a call on his calendar: Mon to Sat, 10 AM to 6 PM IST, no calls 1 to 2 PM.
    - Design a movie project (seven tabs, with a script PDF).
    - Prepare multiple scripts and Implement AI services.
    - The CMS reads every booking and sets the call hours.
  - **Student registration:**
    - Four steps, with an ID file. A student under 18 needs a guardian.
    - The teacher's approval queue, and a class join link.
    - Switch studio in the account menu.
    - A waiting registration shows under Needs you.
  - **Payments:**
    - Sir's plans: Starter (free), Studio and Production House, monthly or yearly.
    - Credits, a credit wallet with packs, storage add-ons, designer and viewer seats, and his Estimate your month.
    - Online payment in the Shop and the Marketplace.
    - The CMS's Payouts and prices.
    - **Every payment stays switched off until the Razorpay keys are in** (step 11).
  - **Pinterest on the mood boards:**
    - Connect, import a whole board or single pins, his plan sheet and prompt, and Generated images.
    - Pinterest stays "not connected yet" until the keys are in.
  - **Free AI services for testing:** Groq or Gemini for text, Cloudflare for pictures, Groq for speech. One setting each (step 11).
  - **Scene Studio:** all thirteen breakdown categories can be tagged, and tagged elements print on the master and scene sheets.
- **From 12 December (PR #76), checks and fixes, no new migration:**
  - Settings ▸ Team can make an invited guest a designer or viewer, which takes a team seat.
  - ✕ Close never opens a section the account does not have.
  - Roles shows a guest where each role starts, without links into the studio's own pages.
  - The CMS Menus page opens on its first tab for every admin.
  - AI Research says the passages it found still stand when written answers are off.
- **From 12 December (PR #77), the last open items, six new migrations:**
  - **Fabric Library:** a fabric supplier's page lists the materials it sells with a price per unit, and Add to costing puts one on a costume's budget (0196).
  - **Billing:** Save & e-mail sends an invoice to the party; a payment can be recorded by hand (cash, cheque, transfer); a credit or debit note names the invoice it corrects, prints it, and keeps that invoice from being deleted (0198).
  - **CMS ▸ Approvals ▸ Forum:** hide a Global forum post or reply, or show it again, each with a reason (0197).
  - **Busy and Away:** "My status" in the Community head; people marked Busy or Unavailable show it instead of "Active now" (0199).
  - **Proposals:** the production house's "Open the proposal" link (in the mail, and now in its workspace) opens the proposal as it was sent. Before this it said "This production could not be read." Its "Print or save as PDF" counts as a download, shown on Send proposal's Sent list (0200).
  - **Notepad ▸ Attach a file:** a picture, document or recording kept on a note, opened from it, at most ten (0201).
  - A fit card of another production offers the switch; "Find designers in {city}" opens the directory on that city; Track orders opens each purchase order.
- **From 12 December (PR #78), one fix, no new migration:**
  - A guest (a production house, crew, cast or a director) who types or pastes the address of one of the studio's own pages sees "Not open to your role" with **Go to your home**. Before this the page said "API UNREACHABLE", as if the site were down.
- **From 12 December (PR #80), two more guest fixes, no new migration:**
  - A look waiting in **Needs you** opens on its production's look reviews, at that look, where it is approved or given notes. It used to open the costume's printed sheet, and a production house following it read "Could not load this character."
  - The list of productions and **New project** tell a guest they are not open to them, instead of "The productions could not be read just now".
- **From 12 December (PR #81), one fix, no new migration:**
  - **✕ Close** on Components, Billing and Inventory goes to a section the account has, or home. A student closed them onto a "not found" page.

Run every server command in hPanel ▸ VPS ▸ Browser terminal; this Mac cannot reach the server.

- Paste **one block at a time** and wait for it to finish.
- Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- The build runs in the background. Step 6 refuses to switch until the build has finished cleanly.
- Paste the build block **once only**.

**Rehearsed again on 12 December, on the code of PR #77 (`4c0945a6`).** PR #78 to PR #81 change no migration and no package, so the rehearsal holds for them.
1. A fresh database was built on this Mac by the code that is live (`96abb157`), with the designer, student and role demo sign-ins made the same way.
2. The new code then ran on it twice, step by step as below. These are the commands' own lines:

| | Live code | New code, first run | New code, second run |
|---|---|---|---|
| Migrations | `applied 187 migration(s)` | `applied 14 migration(s)` | `applied 0 migration(s)` |
| Exit codes (migrate, designer demo, student demo, roles demo) | every one 0 | every one 0 | every one 0 |
| Row count of every table (369) | — | — | none changed |

Where a step quotes output, that is what the rehearsal printed.

## Before you start

- **PR #77 to PR #81 are merged.** The server clones `main`.
- **No new packages.** The lockfile and every `package.json` are unchanged since `96abb157`.
- **No new setting is needed to deploy.** Step 11 adds the optional ones (AI, Razorpay, Pinterest) when sir has them. Until then those features say plainly that they are not set up.
- **The database needs 14 migrations.** Twelve only add tables, columns, checks and functions. Two change rows that already exist:

  | | What it does |
  |---|---|
  | `0188` | Video analysis: names, scenes, frames, wish-list folders (new tables) |
  | `0189` | Look studio (new tables) |
  | `0190` | Consult bookings on the calls table (new columns, one exclusion rule). Seeds the call hours |
  | `0191` | Student registrations, class join links (new tables) |
  | `0192` | Payments. **Changes rows** (see below) |
  | `0193` | Pinterest on reference boards (new tables, new columns) |
  | `0194` | Lets the free providers' health check and speech jobs be recorded (widens two checks) |
  | `0195` | Turns on the twelve breakdown categories that said SOON. **Changes 12 rows** of the category list |
  | `0196` | A supplier's materials and prices (new table) |
  | `0197` | The CMS can hide and show forum posts and replies (functions only) |
  | `0198` | A note names the invoice it corrects (new column on billing documents, empty on every row) |
  | `0199` | Busy and Away (new column on people, empty on every row: everybody starts Available) |
  | `0200` | Proposal downloads (two new columns on proposals: a count that starts at 0, and a date that starts empty) |
  | `0201` | Files on a note (new table) |

  **`0192` changes two things:**
  - **Every sample-data studio** (`source = 'demo'`, not paying through Razorpay) moves to **Production House, active**, so the demos never meet a limit. Rehearsal: 12 of 12 demo studios moved from a Studio trial to Production House, active.
  - **Every studio whose trial or paid plan has already lapsed** moves to **Starter**, the free plan. Before this they were read-only. Step 1 counts them first.
- **Until step 6 nothing on the live site changes.**
- **Touch only `costume-api` and `costume-web`.** The server is shared.

## 1 · Look

```sh
cd /opt/costume-ai && ls -d app* && export PATH=/opt/costume-ai/bin:$PATH
pm2 ls | grep costume
df -h /opt
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations order by name desc limit 1"
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select 'will move to Starter: ' || count(*) from subscriptions s join orgs o on o.id = s.org_id
   where s.plan <> 'student' and coalesce(o.source, '') <> 'demo' and (s.status = 'read_only'
     or (s.status = 'trialing' and s.trial_ends_at <= now())
     or (s.status = 'cancelled' and (s.current_period_end is null or s.current_period_end <= now()))
     or (s.status = 'active' and s.cancel_at_period_end and s.current_period_end <= now()))"
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- The migration line is `0187_mou_drafts.sql`.
- `/opt` has at least `4G` available.
- There is **no `app-new` folder**. If there is one, stop and tell me.
- The last line is `will move to Starter: N`. **Note N.** Those studios were read-only and become Starter. Step 13 needs the number.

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
- **Note the backup's name.** Step 13 may need it.

## 3 · The new code, into a new folder

```sh
cd /opt/costume-ai
GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
  git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
git -C app-new log --oneline -1
git -C app-new status --short | wc -l
```

**When it worked:** the second-to-last line ends in `(#81)`, the change that last brought this runbook up to date, and the last line is `0`. A higher number means something was merged after this runbook was written: stop and paste it back.

## 4 · Start the build, ONCE

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-11dec.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-11dec.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-11dec.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-11dec.log
  echo BUILD-FINISHED
' > ../build-11dec.status 2>&1 < /dev/null &
cd /opt/costume-ai
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.**

## 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-11dec.status
```

**When it worked:** it reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …`, and exactly one `BUILD-FINISHED`.

- While it is still building, only the first one or two lines are there. That is normal.
- If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

## 6 · Migrate the database and switch the site (one block)

This block checks the build before it touches anything. If the build has not finished cleanly, it prints `NOT READY` and changes nothing.

```sh
cd /opt/costume-ai
S=/opt/costume-ai/build-11dec.status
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
- The first line is: `applied 14 migration(s): 0188_video_analysis_curation.sql, 0189_look_studio.sql, 0190_consult_bookings.sql, 0191_student_registrations.sql, 0192_payments_complete.sql, 0193_pinterest_boards.sql, 0194_free_providers.sql, 0195_element_categories_enabled.sql, 0196_vendor_materials.sql, 0197_forum_moderation.sql, 0198_note_against_invoice.sql, 0199_people_presence.sql, 0200_proposal_downloads.sql, 0201_note_files.sql`
- Both processes are `online`, and you see `web 200` and `api 200`.
- `the old folder is app-prev-…`. **Note that name**; step 13 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the two `curl` lines again.

## 7 · Sample content for the designer demo

This adds sample rows only to the demo studios. Running it twice adds nothing.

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
- `tier W` (Video analysis) and `tier V` (Look studio) print their rows the first time.
- The last line is `demo sign-in: designer@costumeai.studio signs in to "Dev Atelier" (every figure marked as sample data)`.

## 8 · The student demo, and the new teacher demo

This makes the teacher sign-in `teacher@costumeai.studio`. It gives the demo student a registration waiting for that teacher's approval, so sir can try the approval queue. Running it twice changes nothing.

```sh
cd /opt/costume-ai/app
read -rsp "demo password: " PW; echo; read -rsp "same again: " PW2; echo
if [ "$PW" = "$PW2" ] && [ ${#PW} -ge 12 ]; then
  ( set -a; . <(grep -E '^(DATABASE_URL|S3_[A-Z_]+)=' ../.env); set +a
    DEMO_STUDENT_EMAIL=student@costumeai.studio DEMO_TEACHER_EMAIL=teacher@costumeai.studio \
    DEMO_STUDENT_PASSWORD="$PW" node_modules/.bin/tsx scripts/demo-login.mts --no-analyse )
else
  echo "the two passwords differ or are shorter than 12 characters - nothing was changed"
fi
unset PW PW2
```

**When it worked:**
- A line `student studio  registration …` appears.
- The last line is `demo teacher sign-in: teacher@costumeai.studio signs in to "Demo class studio" as a teacher, with the student's registration to approve at /students/registrations`.

The teacher's password is the one you typed: the same shared demo password.

## 9 · The other demo sign-ins

Only if 9 December's step 8 was never run. It is safe to run again. **Type the same shared demo password.**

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

**When it worked:** six lines `demo role sign-in: …`, then `every one of them sees sample data only`.

## 10 · Let sir into the CMS at `/admin`, if not done already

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

**When it worked:** his email with `super_admin`, and `UPDATE 1`.

## 11 · Keys, when sir has them (repeat for each one)

**Never paste a key into a chat or a screenshot.** This block asks for one setting's name, then its value hidden as you type. It writes the setting into `/opt/costume-ai/.env` without printing it. A setting that is already there is replaced, not doubled.

```sh
cd /opt/costume-ai && umask 077
read -rp "setting name: " K; read -rsp "value (hidden): " V; echo
if printf '%s' "$K" | grep -Eq '^[A-Z][A-Z0-9_]*$' && printf '%s' "$V" | grep -Eq '^[A-Za-z0-9_./:+=@-]+$'; then
  { grep -v "^$K=" .env; printf '%s=%s\n' "$K" "$V"; } > .env.tmp && mv .env.tmp .env \
    && echo "$K set: $(grep -c "^$K=" .env) line"
else
  echo "refused: a name is CAPITALS_AND_UNDERSCORES, and a value is letters, digits and . / : + = @ _ - only - nothing was changed"
fi
unset K V
```

**When it worked:** `NAME set: 1 line`. If it says `refused` for a real key, stop and tell me: the key has a character the build cannot read safely, and it needs quoting first.

After the last setting of a session, restart once:

```sh
cd /opt/costume-ai && pm2 restart costume-api costume-web && sleep 15 && pm2 ls | grep costume
```

**The settings, by what sir sends:**

| Sir sends | Setting names (values from him; the plain ones you can type as shown) |
|---|---|
| A **Groq** key (free) | `LLM_PROVIDER` = `compat` · `LLM_BASE_URL` = `https://api.groq.com/openai/v1` · `LLM_MODEL` = `llama-3.3-70b-versatile` · `LLM_API_KEY` = his key · `LLM_VISION_MODEL` = `meta-llama/llama-4-scout-17b-16e-instruct` · `TRANSCRIBE_BASE_URL` = `https://api.groq.com/openai/v1` · `TRANSCRIBE_MODEL` = `whisper-large-v3-turbo` · `TRANSCRIBE_API_KEY` = the same key |
| A **Gemini** key instead (free) | `LLM_PROVIDER` = `compat` · `LLM_BASE_URL` = `https://generativelanguage.googleapis.com/v1beta/openai` · `LLM_MODEL` = `gemini-2.5-flash` · `LLM_API_KEY` = his key · `LLM_VISION_MODEL` = `gemini-2.5-flash` |
| A free tier, to show ₹0 instead of "cost unknown" | `LLM_PRICE_INPUT_PER_MTOK` = `0` · `LLM_PRICE_OUTPUT_PER_MTOK` = `0` |
| A **Cloudflare** account (pictures) | `IMAGE_PROVIDER` = `cloudflare` · `CLOUDFLARE_ACCOUNT_ID` · `CLOUDFLARE_AI_TOKEN` |
| **Razorpay** test or live keys | `RAZORPAY_KEY_ID` · `RAZORPAY_KEY_SECRET` · `RAZORPAY_WEBHOOK_SECRET`. Razorpay's webhook address is `https://costumedesigner.live/v1/billing/webhooks/razorpay` |
| A **Pinterest** developer app | `PINTEREST_APP_ID` · `PINTEREST_APP_SECRET` · `PINTEREST_REDIRECT_URI` = `https://costumedesigner.live/api/pinterest/callback` · `PINTEREST_TOKEN_KEY` = make one with `openssl rand -base64 32` |

To check a setting is there without printing it: `grep -c '^LLM_API_KEY=' /opt/costume-ai/.env` prints `1`. After a restart, `/admin` ▸ Settings and Health name the services in use. They show names only, never keys.

These model names were current when written and could not be tried from this Mac. If the AI health check reports a model as unknown, the provider's model list names the current one.

## 12 · Look at it in a browser

Sign in at https://costumedesigner.live:

- **As `designer@costumeai.studio`:**
  - **Consult us** (top menu): Ask us more shows sir's calendar; Saturday has times, Sunday none, and 1 to 2 PM is closed.
  - **Plans & pricing**: Starter, Studio and Production House, with a Monthly / Yearly switch. The demo studio reads Production House.
  - **Payments** (from Plans or Settings ▸ Billing): the wallet, seats and Estimate your month. Buying says payments are not set up yet, until step 11's Razorpay keys.
  - **Scene Studio**: all thirteen categories in the tag bar, with no SOON. A script uploaded before 10 December shows the re-parse banner. Click **Re-parse with the current parser**.
  - **Mood boards**: the Pinterest strip says Pinterest is not connected yet by the studio, until step 11's Pinterest keys.
- **As `teacher@costumeai.studio`:** Needs you lists the student's registration, and it opens the queue. Approve it, then sign in as `student@costumeai.studio`: Your enrolment reads approved.
- **In `/admin` as sir:**
  - Consult: the bookings, and the Call hours card.
  - Commerce ▸ Payouts and prices.

## 13 · If anything is wrong

**Because `0192` changes rows, putting the old folder back has one extra step.** The old code has no Starter plan, and it stops with an error on any studio that is on Starter. That means the N studios step 1 counted, plus any trial that ran out after the switch. So this block also puts every Starter studio back to read-only, which is how the old code showed a lapsed studio. It was tried on the rehearsal database, and the checks accept it.

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
n=0; for f in app/packages/db/migrations/*.sql; do
  [ -e "$PREV/packages/db/migrations/$(basename "$f")" ] || { cp "$f" "$PREV/packages/db/migrations/"; n=$((n+1)); }
done; echo "copied $n migration files"
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -c \
  "update subscriptions set plan = 'plus', status = 'read_only', updated_at = now() where plan = 'starter'"
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 15; pm2 ls | grep costume
```

**When it worked:** `copied 14 migration files`, `UPDATE N` (or a few more), and both processes `online`.

The demo studios stay on Production House, which the old code knows.

**Restore the backup only if the data itself is wrong.** Ask first: it throws away everything written since step 2.

```sh
cd /opt/costume-ai
docker compose -f compose.yml exec -T postgres pg_restore -U costume -d costume --clean --if-exists < backup-<stamp>.dump
```
