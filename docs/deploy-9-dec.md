# Putting sir's "pages left" on the live site (costumedesigner.live)

For the deploy after 9 December 2026. It takes the live site from main `73db92a5` (deployed 8 December) to the main that holds:

- PR #68, the UI sweep;
- the pull request from `web/sir-pages-left`:
  - his Design Mapping map, Video analysis and the three Demo Studio demos (Leads, Wish list, MOU drafter);
  - sample rows for the demo pages that opened empty.

Run every server command in hPanel ▸ VPS ▸ Browser terminal; this Mac cannot reach the server. Each step says what it prints when it worked. If it prints anything else, **stop and paste it back**.

**Rehearsed on 9 December.** On this Mac, a fresh database was built by the code that is live (`73db92a5`, migrations to `0182`, the demo sign-ins made the same way). Then the new code ran on it, step by step as below, **twice**:

| | First run | Second run |
|---|---|---|
| Migrations | `applied 5 migration(s)` | `applied 0 migration(s)` |
| Exit codes | every one 0 | every one 0 |
| Row count of every table (348) | — | none changed |

Where a step quotes output, that is what the rehearsal printed.

## Before you start

- **Merge the pull request first** (GitHub ▸ the pull request ▸ *Squash and merge*). The server clones `main`.
- **No new settings are needed, and no new packages.** The lockfile and every `package.json` are unchanged since `73db92a5`. No setting is read that the server's `.env` lacks.
- **The database needs 5 migrations, `0183` to `0187`:**
  - `0183` Video analysis.
  - `0184` the Design map.
  - `0185` the Leads board.
  - `0186` a nullable column on budget rows: the Wish list's "Move to budget".
  - `0187` MOU drafts.

  Every one adds tables, a column, indexes and policies. None changes or removes anything already there.
- **Until step 5 nothing on the live site changes.** Steps 1–4 build in a separate folder while the old site keeps serving.
- **Touch only `costume-api` and `costume-web`.** The server is shared.

## 1 · Look, changing nothing

```sh
cd /opt/costume-ai && ls
export PATH=/opt/costume-ai/bin:$PATH        # pnpm; run this again in any new terminal
pm2 ls | grep costume
node -v && pnpm -v
df -h /opt
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations order by name desc limit 1"
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- pnpm prints a version. Any version is fine here; step 2 checks the one that matters.
- `/opt` has at least `4G` available. If it has less, the old folder from 8 December (`app-prev-20261208-1516`) can go: `rm -rf /opt/costume-ai/app-prev-20261208-1516`.
- The last line is `0182_proposal_editor.sql`.
- `ls` shows **no `app-new` folder**. If there is one, stop and tell me; do not delete it blind.

## 2 · Back up the database

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-*.dump
(cd app && command -v pnpm && pnpm -v)
```

**When it worked:**
- The new file is several megabytes, about the size of the last one or larger. If it is a few bytes, stop.
- The last two lines are `/opt/costume-ai/bin/pnpm` and `9.15.9`. Any other version: stop.

## 3 · The new code, into a new folder

```sh
cd /opt/costume-ai
GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
  git clone --depth 1 --branch main git@github.com:techcodie/Costume_AI.git app-new
git -C app-new log --oneline -1
git -C app-new status --short | wc -l
```

**When it worked:** the second-to-last line is the squash commit of this pull request (see "The commit" at the end), and the last line is `0`.

**If the clone is refused, upload the code instead:**
1. Upload `costume-ai-9-dec.tar.gz` from the Mac's Desktop to `/opt/costume-ai/` with hPanel's File Manager. It holds the same files as the squash commit.
2. Then run:

```sh
cd /opt/costume-ai && mkdir app-new && tar -xzf costume-ai-9-dec.tar.gz -C app-new && ls app-new
```

## 4 · Install and build

The Browser terminal drops a connection that sits idle, so the build runs in the background and writes its progress to a file:

```sh
cd /opt/costume-ai/app-new
setsid nohup bash -c '
  export PATH=/opt/costume-ai/bin:$PATH
  echo "pnpm $(pnpm -v)"
  pnpm install --frozen-lockfile > ../install-9dec.log 2>&1; echo "install: exit $?"
  ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-9dec.log 2>&1; echo "packages: exit $?"
  ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-9dec.log 2>&1; echo "web: exit $?"
  tail -n 3 ../build-web-9dec.log
  echo BUILD-FINISHED
' > ../build-9dec.status 2>&1 < /dev/null &
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. Watch it with these, as often as you like, from any connection:

```sh
cat /opt/costume-ai/build-9dec.status
pgrep -fa pnpm | head -3
```

**When it worked:**
- The status reads `pnpm 9.15.9`, `install: exit 0`, `packages: exit 0`, `web: exit 0`, then `○ (Static) …`, `ƒ (Dynamic) …` and `BUILD-FINISHED`.
- If `pgrep` lists nothing and there is no `BUILD-FINISHED`, the build stopped: read the log the last `exit` line names.
- `install-9dec.log` holds four `WARN Failed to create bin … screenplay-parser` lines. They are **normal**: the parser is not built yet at that point.

## 5 and 6 · Migrate the database, then swap the folders (one block)

These run as one block. The swap happens only if the migration succeeded, and only our two processes are restarted.

```sh
cd /opt/costume-ai/app-new
if ( set -a; . ../.env; set +a; node_modules/.bin/tsx packages/db/src/migrate.ts ); then
  cd /opt/costume-ai
  STAMP=$(date +%Y%m%d-%H%M)
  mv app app-prev-$STAMP && mv app-new app
  pm2 restart costume-api costume-web
  sleep 8; pm2 ls | grep costume
  curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:3250/sign-in
  curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:3251/health
  echo "the old folder is app-prev-$STAMP"
else
  echo "MIGRATION FAILED - nothing swapped, the old site is still running"
fi
```

**When it worked:**
- The first line is exactly what the rehearsal printed:
  `applied 5 migration(s): 0183_video_analyses.sql, 0184_design_map.sql, 0185_pipeline_leads.sql, 0186_wish_list_to_budget.sql, 0187_mou_drafts.sql`
- Both processes are `online`; `web 200` and `api 200`.
- `the old folder is app-prev-…`. **Note that name**; step 10 needs it.

If `web` prints `000` or `502`, Next is still starting. Wait ten seconds and run the two `curl` lines again.

## 7 · Fill the demo studio's empty pages

This adds sample rows only to the demo studios, and running it twice adds nothing.

```sh
pm2 ls | grep costume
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

**Type the same demo password as before, twice.** Nothing shows as you type. The script sets `designer@`'s password to what you type, so it runs only when the two match.

**When it worked:**
- `demo studio: already present`, and most tiers print `already present` or `already in place`.
- `tier T skipped — sir's design file is not at …` is expected, as on 8 December.
- A `tier V` line lists the rows it made for the pages that opened empty. In the rehearsal it began `tier V  294 rows for the pages that opened empty — component_pictures 52 · performers 6 …`.
- `tier V  MOU drafter: 1 draft · 5 clauses, authored by the demo sign-in`.
- The last line is `demo sign-in: designer@costumeai.studio signs in to "Dev Atelier" (every figure marked as sample data)`.

## 8 · The other demo sign-ins: the freelancer's and the tailor's own shelves

`demo-roles` now also gives the freelancer's and the tailor's own studios their sample shelf. It sets the six role sign-ins' password to what you type, so **type the same shared demo password**.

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

**When it worked:**
- Six lines `demo role sign-in: production@… director@… cast@… crew@… freelancer@… tailor@…`.
- `every one of them sees sample data only`.
- `tier V  Freelance studio (demo): 140 rows — …` and `tier V  Tailor’s own workshop (demo): 140 rows — …`. A second run says `already in place — nothing changed`.

## 9 · Let sir into the CMS at `/admin`

The CMS opens only for a platform admin. First see who is one:

```sh
cd /opt/costume-ai
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select email, admin_role from users where is_platform_admin"
```

If sir's sign-in is not listed, make it one. Put **his sign-in email** between the quotes, in lower case:

```sh
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -c \
  "update users set is_platform_admin = true where lower(email) = 'HIS-EMAIL-HERE' returning email, admin_role"
```

**When it worked:** it prints his email with `super_admin` and `UPDATE 1`. The `super_admin` comes from a trigger that has been on live since 8 December (`0164`); the rehearsal printed `designer@costumeai.studio|t|super_admin` for the same statement. `UPDATE 0` means no account has that email: check the spelling.

## 10 · Look at it in a browser

Sign in at https://costumedesigner.live as `designer@costumeai.studio`, then open:

- **Leads.** Four columns with sample leads, a lost shelf, and "Won this month".
- **Wish list.** Two hearted marketplace pieces and a running total.
- **Send proposal ▸ MOU drafter.** One draft with five clauses, and one term still open.
- **Scene Research ▸ Design Mapping.** The map: pick a character or a scene, then add or edit an idea.
- **Video analysis.**
- **About ▸ Demo Studio.** Nothing says "Coming soon".
- Pages that opened empty before:
  - Components
  - Call sheets
  - Billing ▸ Vouchers
  - Merchandise
  - a production's Team
  - Look reviews

Then sign in as sir and open `/admin`.

## 11 · If anything is wrong: put the old folder back

**Putting the old folder back is NOT enough by itself.** The old API checks the database against the migrations it ships, finds 5 it does not know, and refuses to start (`MIGRATION DRIFT`).

So the old folder gets copies of the new migration files first. The 5 new migrations only add tables, one nullable column, indexes and policies, so the old code works on the migrated database: it never reads the new tables, and it writes budget rows without the new column, which leaves it empty as allowed. This rollback was **not** rehearsed this time; the same procedure was rehearsed and used for 8 December's 18 migrations.

```sh
cd /opt/costume-ai
PREV=app-prev-<the name step 6 printed>
n=0; for f in app/packages/db/migrations/*.sql; do
  [ -e "$PREV/packages/db/migrations/$(basename "$f")" ] || { cp "$f" "$PREV/packages/db/migrations/"; n=$((n+1)); }
done; echo "copied $n migration files"
mv app app-bad-$(date +%Y%m%d-%H%M) && mv "$PREV" app
pm2 restart costume-api costume-web
sleep 5; pm2 ls | grep costume
```

**When it worked:** `copied 5 migration files`, and both processes are `online`.

**Restore the backup only if the data itself is wrong.** Ask first: it throws away everything written since step 2.

```sh
docker compose -f compose.yml exec -T postgres pg_restore -U costume -d costume --clean --if-exists < backup-<stamp>.dump
```

## The commit

Filled in when the pull request is merged.
