# Tonight's release on the live site (costumedesigner.live), 19 December

It takes the live site from main `98a7ed3b` (PR #94, live since 14 December 22:13 UTC) to the release commit `<RELEASE_SHA>`.

> **This runbook supersedes `docs/deploy-16-dec-fashion-law.md`. Do not run that one.** Its block 1 was given to the owner and was not run, so nothing it describes has happened on live. Everything it would have brought (#96, #97, #98) is in this release, and its expectations (`(#98)`, 224 migrations) are wrong for tonight. `docs/deploy-16-dec.md` (#96 alone) is not needed either.

**Status: DRAFT, not run.** Written on 19 December between 06:15 and 07:00 IST, before the release head was final. Nothing below has run yet: not the rehearsals, not a single block on the server. Every fact about the code was read from the commits named below. Every fact about the server comes from the runbooks of 6, 14, 15 and 16 December, or from the owner's notes where it says so.

## Fill in before use

Every `<…>` below must be replaced before this runbook is handed over. None of them can be filled tonight: the release head is still being merged.

| Placeholder | What it is | How to get it, on the Mac |
|---|---|---|
| `<RELEASE_SHA>` | The full 40-character SHA the server will clone | `git rev-parse <the release ref>` |
| `<TESTED_SHA>` | The local commit the rehearsals ran on. The release goes to GitHub as ONE squashed commit (the branches' own history names material that must not leave this Mac), so `<RELEASE_SHA>` is a different commit with the SAME tree | `[ "$(git rev-parse <RELEASE_SHA>^{tree})" = "$(git rev-parse <TESTED_SHA>^{tree})" ] && echo "same tree"` must print `same tree` |
| `<RELEASE_BRANCH>` | The branch on GitHub whose head is `<RELEASE_SHA>`. `main`, once the release is merged as a PR | `git ls-remote origin <RELEASE_BRANCH>` must print `<RELEASE_SHA>` |
| `<RELEASE_LINE>` | What `git log --oneline -1` prints for it | `git log --oneline -1 <RELEASE_SHA>` |
| `<N_MIGRATIONS>` | How many `.sql` files the release ships | `git ls-tree --name-only <RELEASE_SHA> packages/db/migrations/ \| grep -c '\.sql$'` |
| `<N_NEW>` | `<N_MIGRATIONS>` minus 221, the count live ships (221 at `98a7ed3b`, counted the same way) | arithmetic |
| `<NEW_MIGRATIONS>` | The new files, in order, comma and space between them, as the migration step prints them | `git ls-tree --name-only <RELEASE_SHA> packages/db/migrations/ \| sed 's#.*/##' \| awk '/\.sql$/ && $0 > "0228_site_words.sql"' \| paste -sd, - \| sed 's/,/, /g'` |
| `<RESULT_T6.1>`, `<RESULT_T6.2>`, `<RESULT_T6.3>`, `<RESULT_T6.4>`, `<RESULT_T6.5>`, `<RESULT_T6.6>`, `<RESULT_T6.7>` | The full test round's own lines | "Rehearsals" below |
| `<RESULT_T6.8_LIVE>`, `<RESULT_T6.8_FIRST>`, `<RESULT_T6.8_SECOND>`, `<RESULT_T6.8_ROWS>` | The migration rehearsal's own lines | "Rehearsals" below |
| `<RESULT_T6.9>` | The rollback rehearsal's summary line, and one line per failure | "Rehearsals" below |

If the release holds exactly the files in "The database" (0229 to 0236, and 0238; there is no 0237), `<N_MIGRATIONS>` is 230 and `<N_NEW>` is 9. Counted at 07:24 IST on pass 3 with pass 2 merged in (`8c9681ce`): 230 `.sql` files, and after `0228_site_words.sql` exactly those nine. A later commit can change that: count it again on `<RELEASE_SHA>`.

Filled in **during** the deploy, not before:

| Placeholder | Where it comes from |
|---|---|
| `<BACKUP_FILE>` | the name block 2 prints |
| `<APP_PREV>` | the last line of block 7: `the old folder is app-prev-…` |

## Questions before you start

Each one is something this runbook could not establish from the repository.

1. **What is in the release, exactly?** Read for this draft (19 December, 06:15 to 06:45 IST):
   - pass 1, `release/2026-12-19` at `85cf68ee`;
   - pass 2, `release/2026-12-19-p2` at `a2cc2ade`, while it was merging `web/breakdown-approval` at `f2da1da8` with conflicts still open;
   - `web/assistant-voice` at `70233dc4`.

   Are `web/carried-fixes-19-dec`, `ops/big-files`, `ops/live-smoke` and `ops/tooling-gaps` in it? None was read for this runbook. Any of them that adds a migration, a setting or a public route changes this page.

   **Both passes moved while this was written.** At 06:37 IST:
   - pass 1 was at `9cada457`, six commits after `85cf68ee`. They change the assistant's corner (question 4) and edit `0232_assistant.sql` itself.
   - pass 2 was at `dfefd858`. It had finished merging `web/breakdown-approval` (`f2da1da8`), and had merged `web/carried-fixes-19-dec` (`a392c34e`) and `docs/checks` (`a239a571`). **`9cada457` was not in it.**
   - No branch named above has a migration after 0235. Only their migration folders were listed.
   - The diffs `85cf68ee..9cada457` and `a2cc2ade..dfefd858` add no setting read, timer, upload limit or public path. They were scanned for those four only.

   **And again at 06:52 IST:**
   - pass 1 was still at `9cada457`; pass 2 was at `3ba320f3`, one commit after `dfefd858`; `web/assistant-voice` was at `4fb0fbff`, five commits after `70233dc4`. None of the three adds a migration after 0235, or a setting name beyond `IMAGE_API_BASE` ("Settings"), and neither of the last two carries `9cada457`.
   - **`ops/big-files` (`85876342`) now has a migration after 0235**, written at 06:45, after the 06:37 look: `0236_assistant_body_bound.sql`. It raises the assistant library's text bound from 500,000 characters to 5,242,880 by replacing the rule `assistant_items_body_bounded`. It adds no upload limit, public path or timer. It is not in either pass and does not carry `9cada457`. If it ships, "The database" gains its row, and the counts below grow by one.
   - `ops/live-smoke` (`9fbb8637`) and `ops/tooling-gaps` (`c7459bec`) have no migration after 0235 and no setting name beyond `IMAGE_API_BASE`. Neither is in pass 2.

   **The release must carry pass 1's `9cada457` (or later) before block 3.** The migration ledger records file names only (`packages/db/src/migrate.ts`). So if live applies the older `0232_assistant.sql`, its later edit is never applied there.
2. **Which commit does the server clone, and from which branch?** The server has a read-only deploy key and has always cloned `main`. If the release is not merged into `main` on GitHub before the deploy, block 3 clones `<RELEASE_BRANCH>` instead. Nothing here pushes or merges anything.
3. **nginx's limits for costumedesigner.live are not in the repository.** Block 1 prints them. The live site has run on its current numbers until now, but this release adds new reasons to need more:
   - **Upload size (`client_max_body_size`).** Files go to the API as base64 inside JSON, which is about 1.4 times the file. The release's own limits are below. nginx's own default is 1 MB. If the site's value is lower than a row's figure, that upload stops at nginx with a 413 and never reaches the app.

     | Upload | Largest file | Largest request the API takes (the code's own formula) | Is it new? |
     |---|---|---|---|
     | A file attached to the assistant: a visitor's, signed out, or an admin's in Add data | 5 MB | 7,405,568 bytes, 7.06 MiB | new |
     | A Fashion Law picture | 4 MB | 5,876,122 bytes, 5.60 MiB | new on live (#97) |
     | A CMS picture (also behind the assistant's note pictures) | 8 MB | 11,748,148 bytes, 11.20 MiB | already live |
   - **Wait time (`proxy_read_timeout`).** A picture may take up to 180 seconds (`DRAW_TIMEOUT_MS`). nginx's default is 60 seconds. `docs/image-generation.md` asks for about 190 seconds for the site before pictures from mood-board notes are switched on. Below that, a slow picture is cut off at nginx while the API goes on to draw it, pay for it and keep it.
   - **Changing nginx** is a change on a shared server that other apps use. It is yours to decide, and nothing in this runbook does it.
4. **The assistant is switched ON by its own migration.** 0232 seeds "Show the assistant on the site" as on, and its library starts **empty**: the client's sample passages are not seeded. What happens from the moment block 7 finishes depends on question 1:
   - **With `9cada457`** (pass 1's head at 06:37): the corner stays what it was. Members keep the app's helper over the page guides, and visitors have no corner. This lasts until something in the library is searched (`apps/web/components/studio/StudioChat.tsx`). A question sent before then is refused with "The assistant has nothing in its library to answer from yet." /admin ▸ Site ▸ Assistant ▸ Add data says "The assistant is on, but its library is empty, so members still see the help guide. Add data, or add the app’s help guides."
   - **Without it** (pass 2 at `dfefd858` alone): every visitor, signed in or not, gets the assistant's corner with nothing to quote, and members lose the helper.
   - **Either way**, the moment the library has a searched item, every visitor gets the assistant's corner.

   Which do you want straight after the deploy?
   - a) press **Add the app's help guides** in /admin ▸ Site ▸ Assistant ▸ Add data, which writes notes into the client's library;
   - b) switch **Show the assistant on the site** off in its Settings tab until the client adds material;
   - c) leave it as it is.

   Block 9 asks this again, at the moment it matters.
5. **Is web/assistant-voice's "server voice" in this release?** The brief says it ships OFF. At `70233dc4` there is no server voice.
   - Talk uses the browser's own speech recognition and voice (`apps/web/lib/useTalk.ts`).
   - It needs no setting and no key, and sends no sound to our server. In Chrome the recognition itself is Google's, as it already is for the typing microphone.
   - If a later commit adds a server voice, it needs its own row here.
6. **The "AI pictures" switch on live.** Block 1 prints it. The release adds **Draw this garment** to the Look studio. It uses the costume page's own garment route, under the **AI pictures** switch only. Live runs `NODE_ENV=production`, where the image provider is OpenAI with the key in `.env`; `LLM_PROVIDER=fake` does not cover pictures. So if AI pictures is on, that button draws real, paid pictures for any designer, as the costume page's garment button already can. Do you want that, or AI pictures off?
7. **T7.4, the one real picture:** only with your go-ahead, because it spends money. The browser terminal cannot show a PNG. Is the printed size, cost and hash enough, or do you want the file fetched another way?
   - `docs/image-generation.md` and `scripts/image-smoke.mts` both give the smoke as `docker compose -f docker-compose.prod.yml exec api …`.
   - Live is not laid out that way: the API runs under PM2 on the host. Block 10 gives the form for this server.
   - Those two files should be corrected in a later change.
8. **A sent breakdown version can never be deleted.** 0233 revokes UPDATE and DELETE from the app on versions and decisions. Is there a production on the demo studio, with the demo director on its team, that may carry a test version for ever? Block 9's approval step needs one, or is left out.
9. **Re-reading scripts.** The parser moves from 0.6.2 to 0.7.0. Every stored script, the client's episode among them, then says "This breakdown predates the current parser" and offers a re-parse with a preview first. Nothing re-reads by itself. Re-parse the client's episode: yes or no? The preview writes nothing; its numbers come first.
10. **Queued mail holds links.** Live has no mail server, so new mails wait in the outbox, as before. A director's link mail holds the link itself, which works for 14 days; so does every backup made while it waits. When a mail server is set up later, everything queued goes out, including links that have run out. Is that acceptable, or should the outbox be looked at before mail is switched on?
11. **Disk.** Every `app-prev-…` folder keeps a full build. If block 1 shows less than 4G free on `/opt`, which old folders may go? This runbook removes nothing.
12. **What the old code breaks if we go back.** This is filled in by the T6.9 rehearsal: see block 11.

## What is in the release

| Part | From | Migration | On live tonight: no mail server, no Redis, `LLM_PROVIDER=fake` |
|---|---|---|---|
| Live editing on every page the app draws (#96) | main `76866c74` | none | Works; it calls nothing outside the app. |
| The Fashion Law Library (#97) | main `76866c74` | 0229, 0230 | Answers are the library's own text, with "AI answers are switched off for this page". Review emails wait in the outbox. Pictures are kept in object storage under `fashion-law/`. |
| The full check of 18 December (#98, `web/qa-18-dec`) | pass 1 | 0231 | A production opens again in /admin ▸ Projects and characters. Live editing and Fashion Law fixes. Nothing external. |
| The costume assistant, version 1 (`web/assistant-v1`) | pass 1 | 0232 | No model and no key: it quotes the library. Its switch is on from the migration and its library is empty. With `9cada457`, the corner becomes the assistant only once the library has material (question 4). The chat's limits (240 questions and 30 files a minute, across all visitors) are kept in the API process, not in Redis. |
| Pictures from mood-board notes, and Draw this garment (`web/real-image-generation`) | pass 1 | 0234 | The new switch starts OFF. When on, pictures are real and paid (OpenAI, the key in `.env`). Every picture button now says in plain words why a picture failed. |
| Promo videos (`ops/promo-videos`) | pass 1 | none | Scripts for a laptop. Nothing runs on the server. |
| The rules sweep (`web/rule-sweep`) | pass 1 | none | Small fixes; nothing external. |
| The no-break sweep (`web/ui-no-break`) | pass 1 | none | Layout fixes for phones; the sweep itself is test code. |
| Parser 0.7.0, with Word `.docx` scripts (`parser/fixes-19-dec`) | pass 2 | none | A `.docx` uploads like a PDF, through the same storage path. The API turns it into text with no new package. Every stored script is offered a re-parse (question 9). |
| Scene Studio's frames (`web/scene-studio-format`) | pass 2 | none | Display only. |
| The synthetic-script sweep (`web/synthetic-ui-sweep`) | pass 2 | none | Test code, plus one small change to the scene card. |
| The director's approval of a breakdown (`web/breakdown-approval`) | pass 2 | 0233 | See "The director's approval without mail" below. |
| `docs/checks` | pass 2 | none | Docs and `scripts/locked.sh`. |
| Talk, pictures on notes, the chat as a PDF (`web/assistant-voice`) | `70233dc4` | 0235 | Talk is the browser's own: Chrome, Edge and Safari can listen, Firefox cannot. The PDF is printed by the browser. Nothing new on the server beyond 0235. |
| Big files (`ops/big-files`) | pass 3 | 0236 | A script past 400 pages is refused, on upload, in the re-parse preview and in the re-parse; before, a PDF that long was cut to its first 400 pages without a word. The assistant's library keeps a file's text up to 5,242,880 characters. Nothing external. |
| Joint cues (`a781a504` to `9f4deb5b`) | pass 2 | 0238 | A joint cue the parser split is no longer shown as one more cast member. Nothing external. |
| Scene numbers said as ours where a script prints none (`web/position-labels`, `666f6493`) | pass 3 | none | Display only: `#n` and "(our count)" wherever a spec script's scene is named, portals included. |
| The test round's fixes (19 December, after 07:30) | pass 3 | none | Wording that was false on some scripts (a parser warning, the Look studio's line), phone layout in Scene Studio and the assistant's corner, a ready flag on the director's decision buttons, Scene Studio's frames first, and the Look studio's garments found under the key the looks run stores them by (before, a real look was never listed and Draw this garment was refused). Nothing external. |

### The director's approval without mail

The costume team sends the breakdown on screen as a numbered, frozen version to the production's director.

- **A director with an account here** sees it on the bell and in Needs you, and approves it or asks for changes with a comment. With no Redis there are no live events: pages that follow them poll every 30 seconds instead (`apps/api/src/app.ts`), so a decision can take that long to show on the team's screens.
- **A director without an account.** The team makes a link. The page shows it **once**, with **Copy the link** and the line "A mail with this link is queued to … If email is not set up for this studio it is not sent, so send the link yourself."
  - On live, the team copies it and sends it themselves, on WhatsApp or by their own mail.
  - The link opens that one version, at `costumedesigner.live/breakdown/approvals/link/<token>`, for 14 days.
  - It can be withdrawn.
  - The queued mail stays in the outbox (question 10).
- Like the invitation and reset links before it, this link travels in a page address. So nginx's access log keeps it; short log retention matters, as `docs/launch-checklist.md` says.

### New public routes

Public means reachable with no session. Read from `isPublicAuthPath` in `apps/api/src/routes/auth.ts`, compared with live's:

| Route | Who | Guard |
|---|---|---|
| `GET /v1/assistant/config` | anybody | read only |
| `POST /v1/assistant/chat` | anybody, with an optional file | 240 questions and 30 files a minute across all visitors; files read for the one question and never kept |
| `GET /v1/breakdown-links/:token` | whoever holds a director's link | the token is the credential; an unknown, malformed or foreign one gets 404 "No breakdown version here, or not one you can open." |
| `POST /v1/breakdown-links/:token/decisions` and `…/opened` | the same | the same |

On the web side, the matching pass-through routes are new: `/api/assistant/…` and `/api/breakdown-links/<token>/…`. So is the page `/breakdown/approvals/link/<token>`. Nothing else became public: the Fashion Law routes need a session. `apps/web/middleware.ts` is unchanged.

### No new background work

The API's timers are the same as live's:
- the mail worker, which runs only when mail is set up;
- the export and closure jobs;
- the health checks;
- the event stream's heartbeat.

Nothing in the release adds a timer, a queue or a worker. This was checked by comparing every `setInterval` and scheduled call under `apps/api/src` at `98a7ed3b` with `85cf68ee`, `f2da1da8`, `a2cc2ade` and `70233dc4`. `apps/api/src/server.ts`, `apps/web/instrumentation.ts` and `next.config` are unchanged.

## The database

Live's newest migration is `0228_site_words.sql`. Live ships 221 `.sql` files at `98a7ed3b`.

| File | From | What it does |
|---|---|---|
| `0229_fashion_law.sql` | #97 | Five per-person tables for the Fashion Law Library (drafts, matters, saved answers, pictures, review requests), and the four functions behind Consult us ▸ Design reviews. The audit log learns `law_review`. |
| `0230_fashion_law_live_page.sql` | #97 | One draft row in Site ▸ Menus and pages (`fashion-law`), so Live editing can open the library. It adds nothing if an admin already made that address. |
| `0231_cms_project_first_scene.sql` | #98 | Replaces `app.cms_project`, which read a column an older migration dropped, so a production opens again in /admin ▸ Projects and characters. |
| `0232_assistant.sql` | `web/assistant-v1` | The assistant's settings (on the site: **on**; files up to 5 MB), menus, lanes, page openings and an **empty** library, all behind functions. The audit log learns `assistant`. |
| `0233_breakdown_approvals.sql` | `web/breakdown-approval` | Numbered, frozen breakdown versions, who each was sent to, the decisions on them, and the director's links (only the secret's SHA-256 is kept). The app can never change or delete a version or a decision. |
| `0234_moodboard_generated_pictures.sql` | `web/real-image-generation` | Which board each generated picture was drawn for and from which notes (append-only). A generated picture is reference-only, so it can never be published. The switch `feature.aiBoardImages` starts **off**. |
| `0235_assistant_media.sql` | `web/assistant-voice` | Up to four pictures on an assistant library note, each a picture the CMS already stores. |
| `0236_assistant_body_bound.sql` | `ops/big-files` (in pass 3) | Raises the assistant library's text bound from 500,000 characters to 5,242,880, as many as a 5 MB file has bytes, by replacing the rule `assistant_items_body_bounded`. It refuses no row already kept. |
| `0238_scene_character_joint_cues.sql` | pass 2's joint cues (`a781a504`) | Adds `joint_cues` to `scene_characters`: the joint cues, as printed, that each name spoke under together with others in a scene. Every parse and re-parse writes it. The rows already on live get the empty list from the column's default, which is true for them: live parses with parser 0.6.2, and 0.7.0 is the first to split a joint cue. There is no 0237. |

- **None of them drops or renames a table or a column.**
- Three re-create a shared rule with a longer list, each including the ones before it:
  - `admin_audit_target_kind_valid` in 0229 and 0232. 0232's list keeps 0229's `law_review`.
  - `reference_only_pictures_origin_valid` in 0234.
- Each file runs in its own transaction and is recorded only when it succeeds (`packages/db/src/migrate.ts`). So if the fifth one fails, the first four stay applied. Block 7b is for that case.

## Settings

**No new setting is needed on the server, and no new package.**
- `pnpm-lock.yaml` is the same at `98a7ed3b` as at each part read.
- The only `package.json` change is a test script line.

Every name the code reads from the environment was compared between live and each part of the release:
- the parts: `85cf68ee`, `f2da1da8`, `a2cc2ade`, `70233dc4`;
- the forms searched: `process.env[…]`, `env[…]`, `env.…`, and quoted all-capital names with an underscore;
- the folders searched: `apps/api/src`, `apps/web/{app,lib,components}`, `packages/*/src` and `scripts`, with tests left out.

- **New, read by the server, and never to be set on live:** `IMAGE_API_BASE`. It is a test's stand-in for OpenAI's address, and is ignored under `NODE_ENV=production`.
- **Already read, and leaned on by this release.** Block 1 checks them by name:
  - `NODE_ENV`, which should be `production`;
  - `IMAGE_PROVIDER`: empty means OpenAI, and `fake` is ignored under production;
  - `IMAGE_API_KEY`, then `OPENAI_API_KEY`: the mood-board switch, once on, and T7.4;
  - `PUBLIC_WEB_URL`, for the links in queued mail. **On this server it must be set in `.env`.** The `https://costumedesigner.live` default that `docs/launch-checklist.md` gives lives only in `docker-compose.prod.yml`, and live does not run the app from that file. Under PM2 the API's own default applies, which is `http://localhost:3000` (`apps/api/src/server.ts`). The link the team copies on screen is built in the browser from the page's own address, so it is right either way.
- **Read only by the promo-video scripts, on a laptop. Never put these in the server's `.env`:**
  - `PROMO_EMAIL`, `PROMO_PASSWORD`;
  - `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN`;
  - `INSTAGRAM_USER_ID`, `INSTAGRAM_ACCESS_TOKEN`, `IG_GRAPH_VERSION`;
  - `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AUTHOR_URN`, `LINKEDIN_VERSION`.

`ffmpeg`: nothing in this release needs it on the server. Talk is the browser's, and the promo videos are made on a laptop. Transcription and a training video's length still need it, as before. On 6 December it was not installed (`docs/deploy-sunday.md`). Block 1 says whether it is now.

## Rehearsals that must pass FIRST, on the Mac

None has run yet. Each needs the services and locks of `docs/checks.md` §6. Run them on the exact commit `<TESTED_SHA>`, whose tree `<RELEASE_SHA>` carries unchanged, in this order, and paste each runner's own line where the placeholder is.

- [ ] **The release commit is on GitHub.** `git ls-remote origin <RELEASE_BRANCH>` prints `<RELEASE_SHA>`.
- [ ] **The release carries pass 1's `9cada457`** (question 1). A squashed commit has no ancestry to test, so test the tested commit's ancestry and the release's tree: `git merge-base --is-ancestor 9cada457 <TESTED_SHA> && [ "$(git rev-parse <RELEASE_SHA>^{tree})" = "$(git rev-parse <TESTED_SHA>^{tree})" ] && echo "carries 9cada457"` prints `carries 9cada457`. (0232 was edited twice more after `9cada457`, so comparing that one file with pass 1's is the wrong test.) Without it, live applies the older `0232_assistant.sql`, and the later edit never reaches live. At 06:49 IST neither pass 2 (`3ba320f3`) nor `web/assistant-voice` (`4fb0fbff`) carried it.
- [ ] **The full test round, T6.1 to T6.7** (`docs/checks.md` §2):
  - T6.1 build: `<RESULT_T6.1>`
  - T6.2 the pure checks and the parser checks: `<RESULT_T6.2>`
  - T6.3 the DB suite, then the API suite: `<RESULT_T6.3>`
  - T6.4 the full browser suite. Say what was left out, and give the no-break sweep its own line: `<RESULT_T6.4>`
  - T6.5 no skips: `<RESULT_T6.5>`
  - T6.6 no empty tasks: `<RESULT_T6.6>`
  - T6.7 performance budgets: `<RESULT_T6.7>`
- [ ] **T6.8, the migrations, from the live code's schema, applied twice.**
  1. Make a fresh, empty database with its own name.
  2. Build its schema with the **live** code, `98a7ed3b`, from a worktree of that commit:
     - `pnpm --filter @costume/db run migrate` against the empty database;
     - then `pnpm demo:login`, for the designer and for the student and teacher;
     - then `pnpm demo:roles`.

     What the two scripts read (the same names at both commits):
     - `scripts/demo-login.mts`:
       - `DATABASE_URL` (or `POSTGRES_PORT`) and `PUBLIC_WEB_URL`;
       - `DEMO_EMAIL`, `DEMO_NAME` and `DEMO_PASSWORD`;
       - `DEMO_STUDENT_EMAIL`, `DEMO_STUDENT_NAME` and `DEMO_STUDENT_PASSWORD`;
       - `DEMO_TEACHER_EMAIL`, `DEMO_TEACHER_NAME` and `DEMO_TEACHER_PASSWORD`;
       - `DEMO_FIRST`, and the `S3_` settings (or `MINIO_PORT`).
     - `scripts/demo-roles.mts`:
       - `DATABASE_URL` (or `POSTGRES_PORT`);
       - `DEMO_ROLES_DOMAIN` and `DEMO_ROLES_PASSWORD`;
       - `DEMO_FIRST`, and the same `S3_` settings. It stores pictures, so MinIO must be running.

     Rules for these settings:
     - On this empty database no account has a password yet, so both scripts refuse until `DEMO_FIRST=1` is set. Their own comments keep that for a development database, so set it here only, never on the server.
     - A password needs at least twelve characters.
     - A teacher needs a student.
     - Use throwaway local values, never the live password.

     Expected: `applied 221 migration(s): …`, and every exit 0. Paste: `<RESULT_T6.8_LIVE>`
  3. With the **release** code, run the same three steps on that database. Expected: `applied <N_NEW> migration(s): <NEW_MIGRATIONS>`, and every exit 0. Paste: `<RESULT_T6.8_FIRST>`
  4. Count every table's rows, then run the same three steps **again**. Expected: `applied 0 migration(s): `, every exit 0, and no table's row count changed. Paste: `<RESULT_T6.8_SECOND>` and `<RESULT_T6.8_ROWS>`

  `docs/deploy-11-dec.md` has a worked example of this table.
- [ ] **T6.9, the old code against the new schema.** This is the rollback, rehearsed.
  1. In a worktree of `98a7ed3b`, copy the release's new migration files into `packages/db/migrations/`. That is exactly what block 11 does to the old folder.
  2. Run that old code's API suite, under the e2e lock: `pnpm --filter @costume/api run test`.
  3. Paste the summary line, then each failing test with the reason it fails: `<RESULT_T6.9>`

  On 16 December the same rehearsal with 0229 and 0230 gave `Tests  7 failed | 3124 passed (3131)` (carried from `docs/deploy-16-dec-fashion-law.md` step 8). Five of those were Export everything, one a studio closure that went ahead without its export, and one a count of the client's pages. Every failure tonight goes into block 11's list before the deploy starts.

**Do not start block 2 until every box is ticked.** Block 1 only looks, so it may run before the rehearsals: its answers feed questions 3, 6 and 11.

## On the server

Run every command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time**, and wait for it to finish.
- Each block says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- The terminal drops when it sits idle, so the build runs under `setsid nohup` with its own log. Paste the build block **once only**.
- Blocks 6 and 7 refuse to switch until the build has finished cleanly.
- **Touch only `costume-api` and `costume-web`**, always by name. The server is shared: never touch `atoopv-engine`, `avstaging`, `whisper-service`, `supplybase`, `rasa-app`, `editor-api` or `segmentation`.
- The data stores are the compose project in `/opt/costume-ai/compose.yml`. The owner's notes give its name as `costumeai`, with Postgres on 127.0.0.1:55450 and MinIO on 127.0.0.1:59450. Use them only through `docker compose -f compose.yml exec`, as written here.
- Settings live in `/opt/costume-ai/.env`. **Never print it.** Every block below checks a setting by its name.

What is where, as the 14 to 16 December runbooks used it:
- The app runs from `/opt/costume-ai/app`.
  - It is a shallow `git clone`: the 14 to 16 December runbooks clone it that way and read it with `git -C app log`. `docs/deploy-sunday.md` (6 December) and the owner's notes call it "a copy, not a git folder"; the newer runbooks win, and block 1 shows which is true.
  - Old copies are kept as `app-prev-<YYYYMMDD-HHMM>`.
- PM2, as root, runs two processes:
  - `costume-api` on 127.0.0.1:3251, `node dist/server.js`;
  - `costume-web` on 127.0.0.1:3250, `next start`.
  - Both read `.env` again when they start.
  - The owner's notes give their PM2 ids as 2 and 3. Every block uses the **names**, never an id: an id is a position in PM2's list.
- Postgres and MinIO run in Docker.

### 1 · Look

Nothing here changes anything. It can be run any time, even before the rehearsals.

```sh
cd /opt/costume-ai && ls -d app* && export PATH=/opt/costume-ai/bin:$PATH
pm2 ls | grep costume
df -h /opt
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations order by name desc limit 1"
git -C app log --oneline -1
curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
P=$(pm2 pid costume-api); for p in $P $(pgrep -P "$P"); do echo "$p $(cat /proc/$p/comm) NODE_ENV=production: $(tr '\0' '\n' < /proc/$p/environ | grep -c '^NODE_ENV=production$')"; done
grep -E '^(NODE_ENV|LLM_PROVIDER|IMAGE_PROVIDER)=' .env
for v in IMAGE_API_KEY OPENAI_API_KEY SMTP_HOST REDIS_URL PUBLIC_WEB_URL IMAGE_API_BASE; do echo "$v $(grep -c "^$v=." .env)"; done
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select key || ' ' || coalesce(value::text, 'null') from platform_settings where key like 'feature.%' order by key"
command -v ffmpeg ffprobe || echo "ffmpeg: not installed"
F=$(grep -rl 'costumedesigner.live' /etc/nginx/ 2>/dev/null); echo "nginx files: ${F:-none found}"
command -v nginx >/dev/null && nginx -T 2>/dev/null | awk '/^# configuration file /{f=$4} /client_max_body_size|proxy_read_timeout/{print f" "$0}' || echo "nginx -T: not available"
ls -d app-new build-19dec.status 2>/dev/null
```

**When it worked:**
- `costume-api` and `costume-web` are `online`.
- `/opt` has at least `4G` available.
- The migration line is `0228_site_words.sql`.
- The commit line ends in `(#94)`.
- The API line is `{"ok":true,"migrations":{"expected":221,"applied":221}} api 200`.
- A line for `costume-api`'s process, and for any process it started, each ending in a count. This reads the running process's own settings and prints only the count, never a value.
  - The `node` line should end in `1`.
  - If PM2 starts the API through a shell, the shell's line can say `0`. Only the `node` line matters.
  - A `node` line ending in `0` means live is not running as production. Stop and tell me: the picture provider rules below would not hold.
- `LLM_PROVIDER=fake`. Paste back the `NODE_ENV` and `IMAGE_PROVIDER` lines, or that there are none: PM2 may set `NODE_ENV` outside `.env`.
- The counts: `OPENAI_API_KEY 1`, `SMTP_HOST 0`, `REDIS_URL 0`, `PUBLIC_WEB_URL 1`, `IMAGE_API_BASE 0`.
  - `IMAGE_API_BASE 1` does not belong on live. It is ignored under production, so it does not stop the deploy, but tell me.
  - `PUBLIC_WEB_URL 0` means every link in queued mail, a director's link among them, points at `http://localhost:3000` (see "Settings"). It does not stop the deploy, but tell me: it matters on the day a mail server is set up (question 10).
  - Paste the other counts back as they are.
- The `feature.` lines: **paste them back.** `feature.aiImages true` answers question 6.
- The ffmpeg line, and the nginx lines: **paste them back.** They answer question 3. `client_max_body_size` should be at least `12m`, the existing CMS picture's 11.20 MiB, which also covers the assistant's 7.06 MiB.
  - The nginx lines come from `nginx -T`, which prints the whole configuration nginx runs, every included file with it. Each line starts with the file it is in. A line in a file that never names the site can still apply to it, from the `http` level, so the site's own file alone cannot answer question 3.
  - If no `client_max_body_size` line is printed, nginx's default of 1 MB applies. If it prints `nginx -T: not available`, nothing can be assumed: paste it back.
  - `nginx -T` reads the configuration and checks it, as `nginx -t` does. It does not reload nginx or send it any signal.
- **Nothing** is printed for `app-new` or `build-19dec.status`. If either is there, stop and tell me.

### 2 · Back up the database

```sh
cd /opt/costume-ai
STAMP=$(date +%Y%m%d-%H%M)
docker compose -f compose.yml exec -T postgres pg_dump -U costume -d costume -Fc > backup-$STAMP.dump
ls -lh backup-*.dump | tail -n 2
```

**When it worked:** the new file is about the size of the last one, or larger. A file of a few bytes means the dump failed: stop. **Note its name**: `<BACKUP_FILE>`.

### 3 · The new code, into a new folder

```sh
cd /opt/costume-ai
if [ -e app-new ]; then
  echo "STOP - app-new is already there. Nothing was done."
else
  GIT_SSH_COMMAND="ssh -F /dev/null -i ~/.ssh/costumeai_deploy -o IdentitiesOnly=yes" \
    git clone --depth 1 --branch <RELEASE_BRANCH> git@github.com:techcodie/Costume_AI.git app-new
  git -C app-new log --oneline -1
  [ "$(git -C app-new rev-parse HEAD)" = "<RELEASE_SHA>" ] && echo "commit OK" || echo "WRONG COMMIT - stop"
  git -C app-new status --short | wc -l
  ls app-new/packages/db/migrations | awk '$0 >= "0228"'
  ls app-new/packages/db/migrations/*.sql | wc -l
fi
```

**When it worked:**
- The line after the clone is `<RELEASE_LINE>`, and the next is `commit OK`.
- Then `0`.
- Then `0228_site_words.sql`, each file of `<NEW_MIGRATIONS>` one per line, and `meta`. Nothing else.
- The last line is `<N_MIGRATIONS>`.

`WRONG COMMIT` means the branch moved after this runbook was filled in. Stop and paste it back. Delete nothing; I will say what to do with `app-new`.

### 4 · Start the build, ONCE

```sh
cd /opt/costume-ai
if [ -e build-19dec.status ] || [ ! -d app-new ]; then
  echo "NOT STARTED - the build was started before, or there is no app-new folder:"
  ls -ld build-19dec.status app-new 2>&1
else
  cd /opt/costume-ai/app-new
  setsid nohup bash -c '
    export PATH=/opt/costume-ai/bin:$PATH
    echo "pnpm $(pnpm -v)"
    pnpm install --frozen-lockfile > ../install-19dec.log 2>&1; echo "install: exit $?"
    ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-19dec.log 2>&1; echo "packages: exit $?"
    ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-19dec.log 2>&1; echo "web: exit $?"
    tail -n 3 ../build-web-19dec.log
    echo BUILD-FINISHED
  ' > ../build-19dec.status 2>&1 < /dev/null &
  cd /opt/costume-ai
fi
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.** If you do, it prints `NOT STARTED` and does nothing.

### 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-19dec.status
```

**When it worked:** it reads, in order:
- `pnpm 9.15.9`;
- `install: exit 0`, `packages: exit 0` and `web: exit 0`;
- `○ (Static) …` and `ƒ (Dynamic) …`;
- exactly one `BUILD-FINISHED`.

While it is still building, only the first one or two lines are there; that is normal. If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back.

### 6 · The guard: is everything ready to switch?

Nothing here changes anything. Block 7 makes the same checks again, so it cannot switch early even if pasted by mistake.

```sh
cd /opt/costume-ai
S=build-19dec.status; why=""
[ "$(grep -c '^BUILD-FINISHED$' $S 2>/dev/null)" = "1" ] || why="$why build-not-finished"
for p in install packages web; do grep -q "^$p: exit 0\$" $S 2>/dev/null || why="$why $p-failed"; done
[ -f app-new/apps/api/dist/server.js ] || why="$why no-api-build"
[ -f app-new/apps/web/.next/BUILD_ID ] || why="$why no-web-build"
[ "$(git -C app-new rev-parse HEAD 2>/dev/null)" = "<RELEASE_SHA>" ] || why="$why wrong-commit"
[ "$(ls app-new/packages/db/migrations/*.sql 2>/dev/null | wc -l)" -eq <N_MIGRATIONS> ] || why="$why migration-count"
LAST=$(docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc "select name from costume_meta.migrations order by name desc limit 1")
[ "$LAST" = "0228_site_words.sql" ] || why="$why database-at-$LAST"
pm2 ls | grep costume
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select count(*) || ' studios waiting to close' from org_closures where completed_at is null and cancelled_at is null"
df -h /opt | tail -n 1
[ -z "$why" ] && echo "READY TO SWITCH" || echo "NOT READY:$why"
```

**When it worked:**
- Both processes are `online`.
- The studios line has a number. **Note it**: block 11 compares against it.
- `/opt` still has room.
- The last line is `READY TO SWITCH`.

`NOT READY` names what is missing. Paste it back.

### 7 · Migrate and switch the site (one block)

The same checks as block 6 come first. If any fails, it prints `NOT READY` and changes nothing.

If a migration fails:
- that migration is rolled back whole;
- nothing is swapped;
- the old site keeps running;
- but the migrations before it stay applied. Block 7b handles that.

```sh
cd /opt/costume-ai
S=build-19dec.status; why=""
[ "$(grep -c '^BUILD-FINISHED$' $S 2>/dev/null)" = "1" ] || why="$why build-not-finished"
for p in install packages web; do grep -q "^$p: exit 0\$" $S 2>/dev/null || why="$why $p-failed"; done
[ -f app-new/apps/api/dist/server.js ] || why="$why no-api-build"
[ -f app-new/apps/web/.next/BUILD_ID ] || why="$why no-web-build"
[ "$(git -C app-new rev-parse HEAD 2>/dev/null)" = "<RELEASE_SHA>" ] || why="$why wrong-commit"
[ "$(ls app-new/packages/db/migrations/*.sql 2>/dev/null | wc -l)" -eq <N_MIGRATIONS> ] || why="$why migration-count"
LAST=$(docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc "select name from costume_meta.migrations order by name desc limit 1")
[ "$LAST" = "0228_site_words.sql" ] || why="$why database-at-$LAST"
if [ -n "$why" ]; then
  echo "NOT READY - nothing was changed:$why"
else
  cd /opt/costume-ai/app-new
  if ( set -a; . ../.env; set +a; node_modules/.bin/tsx packages/db/src/migrate.ts ); then
    cd /opt/costume-ai
    STAMP=$(date +%Y%m%d-%H%M)
    if mv app app-prev-$STAMP && mv app-new app; then
      pm2 restart costume-api costume-web
      sleep 15; pm2 ls | grep costume
      curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:3250/sign-in
      curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
      echo "the old folder is app-prev-$STAMP"
    else
      echo "SWAP FAILED after the migrations - restart nothing, paste this back"; ls -d app*
    fi
  else
    cd /opt/costume-ai
    echo "MIGRATION FAILED - nothing swapped, the old site is still running. Do block 7b next."
  fi
fi
```

**When it worked:**
- The first line is `applied <N_NEW> migration(s): <NEW_MIGRATIONS>`.
- Both processes are `online`, and you see `web 200`.
- The API line is `{"ok":true,"migrations":{"expected":<N_MIGRATIONS>,"applied":<N_MIGRATIONS>}} api 200`. Both numbers equal, and equal to `<N_MIGRATIONS>`, mean the new code is the one running and every new migration is in.
- The last line is `the old folder is app-prev-…`. **Note that name**: it is `<APP_PREV>`, and block 11 needs it.

If `web` prints `000` or `502`, or the API line is not there yet, the site is still starting. Wait ten seconds and run the two `curl` lines again.

`SWAP FAILED` means the database has the new migrations but the folders did not swap. Do not restart anything: the old code would refuse to start against the new database. Paste it back.

### 7b · Only if block 7 printed MIGRATION FAILED

The old code is still serving. But it checks at start that it knows every migration in the database, so it would now refuse to restart. Its `/health` also answers 503 meanwhile.

This block gives the old folder the migration files that did apply. That only lets the old code start again; nothing runs again.

```sh
cd /opt/costume-ai
NEW=$(docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select name from costume_meta.migrations where name > '0228_site_words.sql' order by name")
echo "applied before the failure: ${NEW:-none}"
for n in $NEW; do cp "app-new/packages/db/migrations/$n" app/packages/db/migrations/; done
curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
```

**When it worked:** the names that applied are listed, and the API line is `{"ok":true,…} api 200`, with both of its numbers equal. **Then stop and paste everything back, including block 7's error.**
- Do not run block 7 again.
- Do not restart anything.
- If 0229 applied, every studio's Export everything fails until this is resolved (16 December rehearsal).

### 8 · Check from the server (T7.1)

```sh
curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:3250/sign-in
curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
curl -s 'http://127.0.0.1:3251/v1/assistant/config?path=/' | grep -o -E '"(on|maxFileMB)":[a-z0-9]+'
curl -s -w ' link %{http_code}\n' http://127.0.0.1:3251/v1/breakdown-links/not-a-link
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select key || ' ' || coalesce(value::text, 'null') from platform_settings where key in ('feature.aiImages', 'feature.aiBoardImages') order by key"
```

**When it worked:**
- `web 200`.
- `{"ok":true,"migrations":{"expected":<N_MIGRATIONS>,"applied":<N_MIGRATIONS>}} api 200`.
- `"on":false` and `"maxFileMB":5`. 0232 seeds the switch on, but the library is still empty, and the corner is the assistant only while the switch is on **and** the library has a searched item (`apps/api/src/assistant/config.ts`, pinned by `apps/api/test/assistant.test.ts` "an empty library"; question 4). `"on":true` here means the release does not carry `9cada457`, or the library already holds something: stop and paste it back.
- `{"error":"No breakdown version here, or not one you can open."} link 404`. The director's link route is public and refuses a made-up link.
- `feature.aiBoardImages false`, and `feature.aiImages` as block 1 printed it.

### 9 · Look at it in a browser (T7.2 and T7.3)

Sign in to https://costumedesigner.live with the demo logins and the password you hold.

- **Save nothing** in Live editing.
- **Press no picture button.**
- **Re-parse no script.**

**Designer** (`designer@costumeai.studio`):
1. **Resources ▸ Fashion Law Library** opens, with its five tabs.
   - Open a chapter; its arrows go to the next and previous chapter.
   - Ask "How long does a registered design last?". The answer names its chapters, and says "AI answers are switched off for this page".
2. **Scene Studio** on the demo script:
   - The scenes show as a strip of frames, with arrows.
   - **Find a scene or character** finds a name.
   - The line "This breakdown predates the current parser" is there. Do not press it.
3. **Mood boards**, any board. Its **Pictures from your notes** section says "This is turned off for now by the CostumeAI team — your work is safe." While either switch is off, it has no button and no prompt to see (`apps/web/components/BoardGenerations.tsx`). The switches are **AI pictures** and **AI pictures from mood-board notes**, which sits under it. Migration 0234 leaves the second one off.
4. **Scene Studio ▸ Look studio, step 2.** Each character's card lists its costume's garments. If AI pictures is on, **Draw this garment** is there: do not press it (question 6).
5. **The chat corner** (bottom corner).
   - With `9cada457` and the library still empty, it is the app's helper, as before the deploy.
   - Once the library has material, or without `9cada457` (question 4), it is the assistant: its opening line, and that its answers are quoted.
   - When it is the assistant, with Talk in this release, in Chrome: **Talk** asks to listen.
   - When it is the assistant, **Save this chat as PDF** waits for a first question.

**Signed out**, on https://costumedesigner.live/about/innovations:
- With `9cada457` and the library still empty, there is no corner, as before the deploy. Skip the rest of this list.
- Otherwise the corner opens with its opening line.
- Ask "What is a kurta?". With an empty library and without `9cada457`, the reply is one of the admin's fixed lines from Bot messages, not a quoted answer. Once the library has material, the answer is quoted, with its source. Either way, nothing says a model wrote it.

**Admin** (the client's sign-in), https://costumedesigner.live/admin:
- **Site ▸ Assistant** opens his six tabs: Chatbot, Add data, Menus and links, Page openings, Bot messages, Settings.
  - **Settings** shows "Show the assistant on the site" on.
  - **Add data**, with `9cada457` and the library still empty, says "The assistant is on, but its library is empty, so members still see the help guide. Add data, or add the app’s help guides."
  - **Now answer question 4.** If the answer is a) or b), make that one change here and nothing else.
- **Settings ▸ Feature flags**: **AI pictures from mood-board notes** is off.
- **Site ▸ Live editing ▸ Shop** opens as the real Shop page, with its words outlined. Leave without saving.
- **Projects and characters**: open any production. Its characters are listed, each with the scene it first appears in, or `-`.
- **Consult us ▸ Design reviews**: the list opens. It is empty until someone sends a design for review.

**Director's approval**, only if question 8 named a demo production:
1. As the designer, on that production in Scene Studio, press **Send for approval** to the demo director. The page says "version 1".
2. As the director (`director@costumeai.studio`), the version is under Needs you. **Request changes** with no comment is refused. Type a comment and send it.
3. As the designer, the comment shows on the version.

**The short walk (T7.3):** open Scene Studio, a project, a mood board and `/admin` signed in, then the same pages in a phone-width window (390 px). Note for each page: it opened, or what broke.

### 10 · One real picture (T7.4): only with the owner's go-ahead

**It spends money on one picture.**
- It sends three invented notes, keeps nothing in the database, and prints the provider, model, size, tokens, cost and the start of the picture's hash. It never prints a key.
- The block exports `NODE_ENV=production` itself, after `.env` is read, so nothing in `.env` can undo it, and the fake provider and the test address can never be used.
- This is the form for this server, where the API runs under PM2. `docs/image-generation.md` gives a Docker form that does not apply here.

```sh
cd /opt/costume-ai/app
( set -a; . ../.env; set +a; export NODE_ENV=production; node_modules/.bin/tsx scripts/image-smoke.mts /tmp/image-smoke.png )
ls -l /tmp/image-smoke.png
```

**When it worked:**
- `provider openai · model gpt-image-2 · prompt … characters from 3 notes`.
- Then `drawn in …s · openai gpt-image-2 · 1024 × 1024 image/png · … input + … output tokens · $… at prices read 2026-11-22 · sha256 …`.
- Then the file's line.

Anything else is the service's own reason, with the key masked: paste it back.
- `refused the key (HTTP 401)`: the key is wrong.
- `must be verified`: the organisation is verified on the OpenAI platform first.

Only after a good run, and only if you say so, the client turns on **AI pictures from mood-board notes** in /admin ▸ Settings ▸ Feature flags.

### 11 · If anything is wrong: go back

The migrations stay. They only add, apart from 0231. 0231 replaces one function with a working one that the old code calls the same way (`docs/deploy-16-dec-fashion-law.md` step 8). The old code ignores what it does not know, **except** for the ways the T6.9 rehearsal lists:

- `<RESULT_T6.9>`: every failure from the rehearsal, each with what it means on live.
- Expected from the 16 December rehearsal, until T6.9 says otherwise:
  - **Export everything fails** for every studio while the old code runs. Each law table refuses a reader who is not its owner.
  - So a **studio whose closing day comes** while the old code runs is closed without its export. The block below counts those studios.
- From reading the code, not rehearsed. While the old code runs:
  - the assistant's corner is gone, and members get the old helper back;
  - director's links do not open;
  - generated board pictures are not listed.
  - All of that data stays.
- **Nobody may press Re-parse while the old code runs.** It would read with the older 0.6.2 reader, which cannot read a Word file: before this release, a Word file came out as "Fountain, 0 scenes" (`apps/api/src/script-source.ts`).

The old code checks at start that it knows every migration in the database. So the old folder first gets the new migration files, which only lets it start; nothing runs again.

```sh
cd /opt/costume-ai
PREV=<APP_PREV>
OLD=$(git -C "$PREV" log --oneline -1 2>/dev/null)
echo "$PREV holds: ${OLD:-no commit}"
if [ -d app ] && printf '%s\n' "$OLD" | grep -q '(#94)$'; then
  for f in app/packages/db/migrations/*.sql; do n=$(basename "$f"); [ -e "$PREV/packages/db/migrations/$n" ] || cp "$f" "$PREV/packages/db/migrations/$n"; done
  ls "$PREV"/packages/db/migrations/*.sql | wc -l
  BAD=app-bad-$(date +%Y%m%d-%H%M)
  if mv app "$BAD" && mv "$PREV" app; then
    pm2 restart costume-api costume-web
    sleep 15; pm2 ls | grep costume
    curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
    docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
      "select count(*) || ' studios waiting to close' from org_closures where completed_at is null and cancelled_at is null"
  else
    echo "SWAP FAILED - restart nothing, paste this back"; ls -d app*
  fi
else
  echo "STOP - $PREV is not the folder block 7 moved aside (its commit must end in (#94)), or app is missing. Nothing was changed."
fi
```

The old folder is checked by what it holds, not only by its name: `/opt/costume-ai` keeps several `app-prev-…` folders (question 11), and a mistyped name would otherwise bring back an older site still.

**When it worked:**
- The first line is `<APP_PREV> holds: ` and then the same commit line block 1 printed for `app`, ending in `(#94)`.
- The count line is `<N_MIGRATIONS>`.
- Both processes are `online`.
- The API line is `{"ok":true,"migrations":{"expected":<N_MIGRATIONS>,"applied":<N_MIGRATIONS>}} api 200`.
- The last line is the number of studios waiting to close. **If it is not `0`, tell me straight away**, with the number block 6 printed: each of those studios would close without its export (see above).

**Do not restore the backup** unless I ask you to. Restoring it would also throw away everything saved on the site since block 2.

## What changes for people using the site

In plain words, one line per change. Tell the client.

- **Live editing:** every designed page can now have its words typed over in /admin ▸ Site ▸ Live editing, not only three of them.
- **Fashion Law Library:** designers get Resources ▸ Fashion Law Library and students get Fashion Laws. Answers are the library's own text, because the live site has no AI model for writing text (pictures are a separate switch: question 6).
- **Admin, Projects and characters:** a production opens again and lists its characters.
- **Costume assistant:** a chat corner on every page, for visitors too, that answers only by quoting what the client adds in /admin ▸ Site ▸ Assistant. With pass 1's latest commit it appears only once he has added material; until then members keep the old helper (question 4).
- **Talking to the assistant** (with web/assistant-voice): in Chrome, Edge or Safari a person can ask by voice and hear the answer read out. A note's pictures come with its answer, and the chat can be saved as a PDF.
- **Mood boards:** a "Generate images from my notes" button that turns the board's notes into pictures. It stays off until the owner switches it on, and each picture costs money.
- **Look studio:** each character's card lists its costume's garments, with a button to draw one, when AI pictures is on.
- **Picture buttons:** when a picture cannot be made, the page now says why in plain words.
- **Word scripts:** a script typed in Word (.docx) can be uploaded. Old Word (.doc), RTF and password-locked files are refused with a reason.
- **Scripts already uploaded:** Scene Studio says each was read by an older version of the reader, shows what a fresh read would change, and offers a button. Nothing changes unless someone presses it.
- **Scene Studio:** the scenes run as a strip of frames with arrows; "+" adds a scene and "⇄" merges two; there is a "Find a scene or character" box; and Undo and Redo cover what the page wrote.
- **Director's approval:** the costume team can send the breakdown to the production's director as a numbered version. The director approves it or asks for changes with a comment. A director without an account gets a link, which the team copies and sends themselves, because the live site sends no email.
- **Phones:** page titles, long names, form fields and card grids no longer run off the screen.
- **Fixes:** a measurement specification is listed once, not once per upload. A costume linked to a scene can be saved again. A scene's analysis comes from its own upload.
- **Promo videos:** nothing changes on the site. The videos are made on a laptop, and posted only when someone runs the post command.
