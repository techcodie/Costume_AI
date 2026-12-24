# The release of 21 December on the live site (costumedesigner.live)

It takes the live site from main `98a7ed3b` (PR #94, live since 14 December 22:13 UTC) to the release commit `<RELEASE_SHA>`, in ONE deploy. That deploy carries #96, #97 and #98 (all three inside #99), #99 itself (main `83adcf05`), and the work of 20 December on top of it.

> **This runbook supersedes `docs/deploy-release-19-dec.md`. Do not run that one.** It was never run on the server: at most its block 1, which only looks, was given to the owner. So nothing it describes beyond looking has happened on live. Everything it would have brought (#99, and with it #96, #97 and #98) is in this release, and its expectations (230 migrations, 9 new, `build-19dec.status`) are wrong for this one. Block 1 below checks that none of its later blocks left anything behind. The runbooks it superseded (`docs/deploy-16-dec-fashion-law.md`, `docs/deploy-16-dec.md`) stay superseded.
>
> **Live is still at #94.** #99 was merged into `main` but never deployed. So every `(#94)` check below stays exactly as it was in the 19 December runbook.

**Status: DRAFT, not run.** Written on 21 December from about 03:50 IST, while the full test round was running on the Mac and before the release head was final. Nothing below has run yet: not the rehearsals, not a single block on the server. Every fact about the code was read from `web/sir-points-20-dec` at `5ac07a09` and from main `83adcf05` (#99), with `git` and `grep` only: nothing was built, tested or started for this page. Every fact about the server comes from the runbooks of 6, 14, 15, 16 and 19 December, or from the owner's notes where it says so.

## Fill in before use

Every `<…>` below must be replaced before this runbook is handed over. None of them can be filled yet: the release head is still moving and the test round is still running.

| Placeholder | What it is | How to get it, on the Mac |
|---|---|---|
| `<RELEASE_SHA>` | The full 40-character SHA the server will clone | `git rev-parse <the release ref>` |
| `<TESTED_SHA>` | The local commit the rehearsals ran on. The release goes to GitHub as ONE squashed commit (the branches' own history names material that must not leave this Mac), so `<RELEASE_SHA>` is a different commit with the SAME tree | `[ "$(git rev-parse <RELEASE_SHA>^{tree})" = "$(git rev-parse <TESTED_SHA>^{tree})" ] && echo "same tree"` must print `same tree` |
| `<RELEASE_BRANCH>` | The branch on GitHub whose head is `<RELEASE_SHA>`. `main`, once the release is merged as a PR | `git ls-remote origin <RELEASE_BRANCH>` must print `<RELEASE_SHA>` |
| `<RELEASE_LINE>` | What `git log --oneline -1` prints for it | `git log --oneline -1 <RELEASE_SHA>` |
| `<N_MIGRATIONS>` | How many `.sql` files the release ships | `git ls-tree --name-only <RELEASE_SHA> packages/db/migrations/ \| grep -c '\.sql$'` |
| `<N_NEW>` | `<N_MIGRATIONS>` minus 221, the count live ships (221 at `98a7ed3b`, counted the same way) | arithmetic |
| `<NEW_MIGRATIONS>` | The new files, in order, comma and space between them, as the migration step prints them | `git ls-tree --name-only <RELEASE_SHA> packages/db/migrations/ \| sed 's#.*/##' \| awk '/\.sql$/ && $0 > "0228_site_words.sql"' \| paste -sd, - \| sed 's/,/, /g'` |
| `<RESULT_T6.1>`, `<RESULT_T6.2>`, `<RESULT_T6.3>`, `<RESULT_T6.4>`, `<RESULT_T6.5>`, `<RESULT_T6.6>`, `<RESULT_T6.7>` | The full test round's own lines | Filled in under "Rehearsals" below, 21 December |
| `<RESULT_T6.8_LIVE>`, `<RESULT_T6.8_FIRST>`, `<RESULT_T6.8_SECOND>`, `<RESULT_T6.8_ROWS>` | The migration rehearsal's own lines | Filled in under "Rehearsals" below, 21 December |
| `<RESULT_T6.9>` | The rollback rehearsal's summary line, and one line per failure | Filled in under "Rehearsals" below, 21 December |

If the release holds exactly the files in "The database" (0229 to 0236, and 0238 to 0241; there is no 0237), `<N_MIGRATIONS>` is 233 and `<N_NEW>` is 12. Counted on 21 December at about 03:55 IST on `web/sir-points-20-dec` at `5ac07a09`: 233 `.sql` files, and after `0228_site_words.sql` exactly those twelve. So `<NEW_MIGRATIONS>` would read `0229_fashion_law.sql, 0230_fashion_law_live_page.sql, 0231_cms_project_first_scene.sql, 0232_assistant.sql, 0233_breakdown_approvals.sql, 0234_moodboard_generated_pictures.sql, 0235_assistant_media.sql, 0236_assistant_body_bound.sql, 0238_scene_character_joint_cues.sql, 0239_prompt_points_changed.sql, 0240_natural_voice_switch.sql, 0241_correct_heading_operation.sql`. A later commit can change that: count it again on `<RELEASE_SHA>`.

Filled in **during** the deploy, not before:

| Placeholder | Where it comes from |
|---|---|
| `<BACKUP_FILE>` | the name block 2 prints |
| `<APP_PREV>` | the last line of block 7: `the old folder is app-prev-…` |

## Questions before you start

Each one is something this runbook could not establish from the repository.

1. **What is in the release, exactly?** Read for this draft (21 December, from about 03:50 IST): `web/sir-points-20-dec` at `5ac07a09`. That is main `83adcf05` (#99) with these nine branches merged into it, each one's head inside `5ac07a09` when read:
   - `web/page-tops-20-dec` (`d57b0f43`), `web/image-prompt-points-20-dec` (`fe60a5be`), `web/natural-voice-20-dec` (`5e661464`), `web/speed-20-dec` (`64669b1e`), `web/no-break-fixes-20-dec` (`2aa65b00`), `web/edit-scene-20-dec` (`03d637d0`), `web/scene-studio-scenes-20-dec` (`f1ddd02a`), `web/scene-studio-characters-20-dec` (`19f7643c`), `web/approval-pdf-20-dec` (`4c157b3d`);
   - and seven commits of its own: Scene Studio's top and words, the picture tour (test code) and the big-data fixture.

   **Then, at about 07:24 IST, `web/heading-corrections-everywhere-21-dec` (head `4fcc544d`) was merged too** (merge `7a92af46`). It shows a corrected heading on many more screens (call sheets, schedules, portals, the tailor desk, Scene research, budgets, the approval PDF among them). It adds no migration, no package, no setting name, no API route and no timer; it was scanned for those only. Only the Edit scene lines below change in scope.

   **And the picture tour's fixes** (21 December, 06:59 to about 08:10 IST): phone layouts, clamped long names, names and roles for screen readers, text colours raised to 4.5:1 in the same hues, the no-break sweep's excuses for decoration and carousels, and the cast portal's "not in this cast" drawn by the server. No migration, setting, route or timer among them. After the full round on `c27aeefd`, four more commits changed code, all under `apps/web`: `90130311` (a production number's source line in the sans, not monospace), `d4ca87b3` (About's Scenes, Characters, Looks row shrinks by its own width), `06367e08` (the last measured greys to 4.5:1) and `7977a048` (a test's clock, see T6.4). No migration, setting, route or timer among them. The code was frozen at `7977a048`; `<TESTED_SHA>` is that commit plus documentation only. Any branch added after that, which adds a migration, a setting or a public route, changes this page.
2. **Which commit does the server clone, and from which branch?** The server has a read-only deploy key and has always cloned `main`. If the release is not merged into `main` on GitHub before the deploy, block 3 clones `<RELEASE_BRANCH>` instead. Nothing here pushes or merges anything.
3. **nginx's limits for costumedesigner.live are not in the repository.** Block 1 prints them. The live site has run on its current numbers until now, but this release (through #99) adds new reasons to need more:
   - **Upload size (`client_max_body_size`).** Files go to the API as base64 inside JSON, which is about 1.4 times the file. The release's own limits are below. nginx's own default is 1 MB. If the site's value is lower than a row's figure, that upload stops at nginx with a 413 and never reaches the app. The work of 20 December adds no upload.

     | Upload | Largest file | Largest request the API takes (the code's own formula) | Is it new? |
     |---|---|---|---|
     | A file attached to the assistant: a visitor's, signed out, or an admin's in Add data | 5 MB | 7,405,568 bytes, 7.06 MiB | new (#99) |
     | A Fashion Law picture | 4 MB | 5,876,122 bytes, 5.60 MiB | new on live (#97) |
     | A CMS picture (also behind the assistant's note pictures) | 8 MB | 11,748,148 bytes, 11.20 MiB | already live |
   - **Wait time (`proxy_read_timeout`).** A picture may take up to 180 seconds (`DRAW_TIMEOUT_MS`). nginx's default is 60 seconds. `docs/image-generation.md` asks for about 190 seconds for the site before pictures from mood-board notes are switched on. Below that, a slow picture is cut off at nginx while the API goes on to draw it, pay for it and keep it.
   - **The natural voice, a fact for the same setting.** The web route `/api/speech` declares `maxDuration = 60` (`apps/web/app/api/speech/route.ts`): the same 60 seconds as nginx's default, with no margin between them. What keeps a voice request inside it is the API: it stops waiting for OpenAI after 45 seconds (`SPEECH_TIMEOUT_MS`, `apps/api/src/speech/provider.ts`) and answers then. So at nginx's default, a voice request is not cut off by nginx. The pictures' 180 seconds remain the reason to raise it.
   - **Changing nginx** is a change on a shared server that other apps use. It is yours to decide, and nothing in this runbook does it.
4. **The assistant is switched ON by its own migration (#99).** 0232 seeds "Show the assistant on the site" as on, and its library starts **empty**: the client's sample passages are not seeded. #99 carries the rule that keeps the corner as it was until the library has something to quote (`apps/api/src/assistant/config.ts`, read at `83adcf05` and at `5ac07a09`: the corner is the assistant only while the switch is on **and** the first project's library has a searched item). So from the moment block 7 finishes:
   - the corner stays what it was. Members keep the app's helper over the page guides, and visitors have no corner;
   - a question sent to the assistant before then is refused with "The assistant has nothing in its library to answer from yet.";
   - /admin ▸ Site ▸ Assistant ▸ Add data says "The assistant is on, but nothing in <project>, the project the chat corner answers from, is searchable yet, so members still see the help guide. Add data to <project>, or add the app’s help guides." Here `<project>` is not a placeholder to fill: the page shows the name of the first project, the one the corner answers from;
   - the moment the library has a searched item, every visitor gets the assistant's corner.

   Which do you want straight after the deploy?
   - a) press **Add the app's help guides** in /admin ▸ Site ▸ Assistant ▸ Add data, which writes notes into the client's library;
   - b) switch **Show the assistant on the site** off in its Settings tab until the client adds material;
   - c) leave it as it is.

   Block 9 asks this again, at the moment it matters.
5. **The natural voice: it starts OFF. Keep it off at the deploy?**
   - **Off** (what 0240 seeds as `feature.aiVoice`): every page that reads an answer aloud (the chat corner's Talk, the floating helper's 🔊, the Ask page's "Read answers aloud") uses the browser's own voice, the most natural one the device lists. Nothing is sent to our server or to OpenAI for it. The page says "Answers are read in your browser’s most natural voice. In Chrome and Edge that voice runs on Google’s or Microsoft’s servers." Talk's listening is the browser's own, as before.
   - **On** (/admin ▸ Settings ▸ Feature flags ▸ "Natural voice for answers read aloud (OpenAI)"): for every signed-in member of every studio at once (visitors who are signed out keep the browser's voice), each answer read aloud is sent **as text to OpenAI** and comes back as speech. Model `gpt-audio-1.5`, voice `marin`, MP3, through OpenAI's chat completions (`apps/api/src/speech/provider.ts`). The text goes in pieces of up to 1,000 characters. Every page that reads aloud then says "Voice by OpenAI: an AI-generated voice, not a person. Answers read aloud are sent to OpenAI to be spoken."
   - **It spends money on every answer read aloud.** Each piece is priced from the tokens OpenAI reports for it, never estimated, at the prices in `apps/api/src/speech/provider.ts`, read from OpenAI's pricing page on 2026-12-20, in US dollars per million tokens:

     | | in | out |
     |---|---|---|
     | text | $2.50 | $10.00 |
     | audio | $32.00 | $64.00 |

     Only text is sent; what comes back is audio and its transcript. The cost is recorded as usage kind `speech`, against each studio's monthly AI budget: US$10 a month unless an admin has set another cap (/admin ▸ System ▸ AI usage ▸ "Each studio's monthly AI cap"). A piece whose audio did not read the text word for word is not played (the browser's voice reads it instead), but its cost is still recorded: the money was spent. One studio may ask 30 times a minute, counted in the API process.
   - **Nothing has ever been spoken through it.** There was no key on the machine it was built on (0240's own comment). So no cost per answer has been measured, and none is given here.
   - **Recommended:** leave it off at the deploy. Afterwards, only when you say so, block 10b switches it on, you hear one answer yourself, and it goes off again unless you decide to keep it.
6. **The "AI pictures" switch on live.** Block 1 prints it. #99 adds **Draw this garment** to the Look studio. It uses the costume page's own garment route, under the **AI pictures** switch only. Live runs `NODE_ENV=production`, where the image provider is OpenAI with the key in `.env`; `LLM_PROVIDER=fake` does not cover pictures. So if AI pictures is on, that button draws real, paid pictures for any designer, as the costume page's garment button already can. This release puts each picture's prompt in front of the person first, as points they may change (Draw this garment, the costume page's garment picture, and mood-board pictures). Reading the points spends nothing; drawing still does. Do you want that, or AI pictures off?
7. **T7.4, the one real picture:** only with your go-ahead, because it spends money. The browser terminal cannot show a PNG. Is the printed size, cost and hash enough, or do you want the file fetched another way?
   - `docs/image-generation.md` and `scripts/image-smoke.mts` both give the smoke as `docker compose -f docker-compose.prod.yml exec api …`.
   - Live is not laid out that way: the API runs under PM2 on the host. Block 10 gives the form for this server.
   - Those two files should be corrected in a later change.
8. **A sent breakdown version can never be deleted.** 0233 revokes UPDATE and DELETE from the app on versions and decisions. Is there a production on the demo studio, with the demo director on its team, that may carry a test version for ever? Block 9's approval steps need one, or are left out. They now include **Download PDF** of that version, which writes nothing. Without such a production, the PDF is checked on the server only (block 8: its fonts and the web's folder), not by drawing one.
9. **Re-reading scripts.** The parser moves from 0.6.2 to 0.7.0 (#99; unchanged since). Every stored script, the client's episode among them, then shows "This breakdown was made with parser 0.6.2; the current one is 0.7.0." (a script read before 0.6.2 names its own, older number) and offers a re-parse with a preview first. Nothing re-reads by itself. Re-parse the client's episode: yes or no? The preview writes nothing; its numbers come first.
10. **Queued mail holds links.** Live has no mail server, so new mails wait in the outbox, as before. A director's link mail holds the link itself, which works for 14 days; so does every backup made while it waits. When a mail server is set up later, everything queued goes out, including links that have run out. Is that acceptable, or should the outbox be looked at before mail is switched on?
11. **Disk.** Every `app-prev-…` folder keeps a full build. If block 1 shows less than 4G free on `/opt`, which old folders may go? This runbook removes nothing. (The work of 20 December adds about 2 MB of font files.)
12. **Edit scene in block 9.** It corrects one scene's heading on the demo script and then presses Undo. The breakdown log keeps both entries for ever (the correction and its undo); the heading reads as before. Yes, or leave that step out?
13. **What the old code breaks if we go back.** This is filled in by the T6.9 rehearsal: see block 11.

## What is in the release

| Part | From | Migration | On live: no mail server, no Redis, `LLM_PROVIDER=fake` |
|---|---|---|---|
| Live editing on every page the app draws (#96) | main `ff3bd9f2`, in #99 | none | Works; it calls nothing outside the app. |
| The Fashion Law Library (#97) | main `76866c74`, in #99 | 0229, 0230 | Answers are the library's own text, with "AI answers are switched off for this page". Review emails wait in the outbox. Pictures are kept in object storage under `fashion-law/`. |
| The full check of 18 December (#98, `web/qa-18-dec`) | #99 | 0231 | A production opens again in /admin ▸ Projects and characters. Live editing and Fashion Law fixes. Nothing external. |
| The costume assistant, version 1 (`web/assistant-v1`) | #99 | 0232 | No model and no key: it quotes the library. Its switch is on from the migration and its library is empty, so the corner stays as it was until the library has material (question 4). The chat's limits (240 questions and 30 files a minute, across all visitors) are kept in the API process, not in Redis. |
| Pictures from mood-board notes, and Draw this garment (`web/real-image-generation`) | #99 | 0234 | The new switch starts OFF. When on, pictures are real and paid (OpenAI, the key in `.env`). Every picture button says in plain words why a picture failed. |
| Promo videos (`ops/promo-videos`) | #99 | none | Scripts for a laptop. Nothing runs on the server. |
| The rules sweep (`web/rule-sweep`) | #99 | none | Small fixes; nothing external. |
| The no-break sweep (`web/ui-no-break`) | #99 | none | Layout fixes for phones; the sweep itself is test code. |
| Parser 0.7.0, with Word `.docx` scripts (`parser/fixes-19-dec`) | #99 | none | A `.docx` uploads like a PDF, through the same storage path. The API turns it into text with no new package. Every stored script is offered a re-parse (question 9). |
| Scene Studio's frames (`web/scene-studio-format`) | #99 | none | Display only. |
| The synthetic-script sweep (`web/synthetic-ui-sweep`) | #99 | none | Test code, plus one small change to the scene card. |
| The director's approval of a breakdown (`web/breakdown-approval`) | #99 | 0233 | See "The director's approval without mail" below. |
| `docs/checks` | #99 | none | Docs and `scripts/locked.sh`. |
| Talk, pictures on notes, the chat as a PDF (`web/assistant-voice`) | #99 | 0235 | Talk is the browser's own: Chrome, Edge and Safari can listen, Firefox cannot. The chat's PDF is printed by the browser. |
| Big files (`ops/big-files`) | #99 | 0236 | A script past 400 pages is refused, on upload, in the re-parse preview and in the re-parse; before, a PDF that long was cut to its first 400 pages without a word. The assistant's library keeps a file's text up to 5,242,880 characters. Nothing external. |
| Joint cues | #99 | 0238 | A joint cue the parser split is no longer shown as one more cast member. Nothing external. |
| Scene numbers said as ours where a script prints none (`web/position-labels`) | #99 | none | Display only: `#n` and "(our count)" wherever a spec script's scene is named, portals included. |
| The test round's fixes of 19 December | #99 | none | Wording, phone layout in Scene Studio and the assistant's corner, a ready flag on the director's decision buttons, and the Look studio's garments found under the key the looks run stores them by. Nothing external. |
| **Each page says its name once at its top** (`web/page-tops-20-dec`, and Scene Studio's own top) | 20 December | none | Display only. The breadcrumb leaves out a name the page's title already says; pages that said their name in a heading or a one-tab row again no longer do. |
| **A picture's prompt as points a person can change** (`web/image-prompt-points-20-dec`) | 20 December | 0239 | Before a picture is drawn, its prompt shows as points built by rule from the board's notes or the costume record, each with a field to change it and "Back to suggested". Three places: a mood board's pictures from notes (behind **AI pictures** and **AI pictures from mood-board notes**), Draw this garment in the Look studio, and the costume page's garment picture (behind **AI pictures**). The server builds the final prompt from the points through the same template as before, so the fixed words cannot be removed. Reading the points spends nothing; drawing is real and paid, as before. |
| **The natural voice** (`web/natural-voice-20-dec`) | 20 December | 0240 | One speaker for every page that reads aloud, choosing the most natural voice the browser lists. The OpenAI voice behind the new switch `feature.aiVoice`, seeded OFF (question 5). New API route `POST /v1/speech`, members only; web route `/api/speech`. |
| **Edit scene** (`web/edit-scene-20-dec`) | 20 December | 0241 | A person corrects a scene's INT/EXT, location or time of day as a logged `correct_heading` entry beside the parse, sent through the existing operations route. The scene keeps what the parser read; the screens of this release that draw a heading (Scene Studio's cards, panel and quick look, the Characters scripts, the costume page, the breakdown sheet and its printed scene page among them) mark a corrected one "✎ corrected", with the script's words; Undo takes it back. A scene's text, number, cast and boundaries are not editable this way. New `GET /v1/scripts/:id/heading-corrections`, members only, and web route `/api/scripts/<id>/heading-corrections`: the corrections whose scene a re-parse or a merge has taken away, so the page can say so. Nothing external. |
| **Scene Studio's Scenes and Characters screens** (`web/scene-studio-scenes-20-dec`, `web/scene-studio-characters-20-dec`) | 20 December | none | The first two tabs are renamed: "Contact sheet" is now **Scenes**, "Character scripts" is now **Characters**. Scenes: the selected scene's workspace (a player card with ‹ Prev, Next ›, Full script & breakdown, ✎ Edit scene, and the tabs Costume brief, Scene intelligence, ✦ Look studio), then **Budget overview** and **Checks** under it. Characters: a card grid, one card per speaking character, with a dot along the whole script for every scene they have a cue in. The **Costume workspace** tab gains **Production numbers** and **Sizes** (one per character). Display only; nothing external. |
| **The approval PDF** (`web/approval-pdf-20-dec`) | 20 December | none | **Download PDF** on a sent version: an A4 landscape PDF drawn on the web server with pdfkit and the Noto fonts in `apps/web/assets/fonts/noto`, for the signed-in version page (`/api/breakdown-approval-pdf/<id>`) and for a director's link (`/api/breakdown-links/<token>/pdf`). The same file either way. The fonts are found from the web process's working folder, which must be `apps/web` (block 1 shows it). No new package is downloaded; one patch is applied at install ("Settings"). |
| **Speed** (`web/speed-20-dec`) | 20 December | none | The design's fonts are served from the site (`apps/web/public/fonts`) with a one-year cache header, instead of from Google before every first paint. Page-only stylesheets left the root layout. The chat corner's code loads once the page is idle, or at once when somebody opens it. Without Redis, `/v1/events` now answers 204 instead of 503, so the failed request on every page that listens is gone; those pages poll every 30 seconds, as before. |
| **No-break fixes** (`web/no-break-fixes-20-dec`) | 20 December | none | Layout fixes across many pages. The development banner is decided on the server, so production pages no longer request `/api/dev-login` (a 404 on every page before). |
| The picture tour and the big-data fixture | 20 December | none | Test code only: a screenshot tour run on its own (`apps/web/playwright.tour.config.ts`), outside the suite and the sweep. |
| **A corrected heading, everywhere a heading is drawn** (`web/heading-corrections-everywhere-21-dec`) | 21 December | none | Edit scene's corrections (0241) now reach every view that names a scene's place, INT/EXT or time: call sheets and schedule labels, a character's appearances and sheet, the tailor's breakdown and printed note, the budget, Scene research and the design map, the Look studio, the summary and the project's places, the approval PDF and the costume plot, the scene workspace, and the cast and house portals. Each draws the corrected fact with "✎ corrected" and keeps the script's own words beside it. Read only from the stored corrections; nothing external. |
| **The picture tour's fixes** (21 December) | 21 December | none | Found by looking at every page as each role, at 390, 1024 and 1440 pixels. Long names and titles stop at a few lines on their cards (projects, clients, characters, vendors, workshops, listings, tech packs), with the whole name on hover. On a phone: tables scroll instead of crushing their words, forms stack their paired fields, admin titles, charts and rows of buttons wrap, one menu button instead of two. An email or template preview no longer runs a script pasted into its HTML. Admin figures with nothing to take a share of show "—", not "0%". Needs you no longer repeats its heading on every row. A cast link to a production you are not cast in says so. Accessibility: names for every select and text box axe found unnamed, scroll boxes reachable by keyboard, the registrations row's chevron a real button, the admin sidebar's labels darkened to pass contrast. Nothing external. |

### The director's approval without mail

The costume team sends the breakdown on screen as a numbered, frozen version to the production's director.

- **A director with an account here** sees it on the bell and in Needs you, and approves it or asks for changes with a comment. With no Redis there are no live events: pages that follow them poll every 30 seconds instead (`apps/web/lib/use-events.ts`), so a decision can take that long to show on the team's screens.
- **A director without an account.** The team makes a link. The page shows it **once**, with **Copy the link** and the line "A mail with this link is queued to … If email is not set up for this studio it is not sent, so send the link yourself."
  - On live, the team copies it and sends it themselves, on WhatsApp or by their own mail.
  - The link opens that one version, at `costumedesigner.live/breakdown/approvals/link/<token>`, for 14 days.
  - It can be withdrawn.
  - The queued mail stays in the outbox (question 10).
- **Download PDF** is on both pages, the team's and the link's: the same A4 landscape file for the same version. Downloading is not opening: only the page tells the team the link was opened.
- Like the invitation and reset links before it, this link travels in a page address, and so does its PDF's. So nginx's access log keeps both; short log retention matters, as `docs/launch-checklist.md` says.

### New public routes

Public means reachable with no session. Read from `isPublicAuthPath` in `apps/api/src/routes/auth.ts`, compared with live's. That file is unchanged since #99, so the API's public list is #99's:

| Route | Who | Guard |
|---|---|---|
| `GET /v1/assistant/config` | anybody | read only |
| `POST /v1/assistant/chat` | anybody, with an optional file | 240 questions and 30 files a minute across all visitors; files read for the one question and never kept |
| `GET /v1/breakdown-links/:token` | whoever holds a director's link | the token is the credential; an unknown, malformed or foreign one gets 404 "No breakdown version here, or not one you can open." |
| `POST /v1/breakdown-links/:token/decisions` and `…/opened` | the same | the same |

On the web side, the matching pass-through routes are new: `/api/assistant/…` and `/api/breakdown-links/<token>/…`. So is the page `/breakdown/approvals/link/<token>`. The work of 20 December adds one of those:

| Web route | Who | Guard |
|---|---|---|
| `GET /api/breakdown-links/<token>/pdf` | whoever holds a director's link | The token is the whole credential, exactly as for the page. A token of the wrong shape gets 404 without the API being asked; any other is passed to the public `GET /v1/breakdown-links/:token` above, which decides what it opens. No session is read or sent on. Each download draws the PDF on the web server; there is no limit of its own. |

Nothing else became public:
- the Fashion Law routes (#97) need a session;
- `POST /v1/speech` and `GET /v1/scripts/:id/heading-corrections` are members' routes (`orgRoute`). An unsigned request gets 401, and neither is on the guests' list (`apps/api/src/auth/guests.ts`). `POST /v1/speech` also answers 503 while `feature.aiVoice` is off.
- `/api/speech`, `/api/scripts/<id>/heading-corrections` and `/api/breakdown-approval-pdf/<id>` read the session and refuse without one.
- `/fonts/…` are static font files, public like every other file in `public/`.
- `apps/web/middleware.ts` is unchanged since live. It never asks for a session: it refreshes a token when it can, and sets the request id and the page policy. The link page and the link's PDF are public because neither reads a session, so nothing new was needed there.

### No new background work

The API's timers are the same as live's:
- the mail worker, which runs only when mail is set up;
- the export and closure jobs;
- the health checks;
- the event stream's heartbeat.

Nothing in the release adds a timer, a queue or a worker:
- for #99, checked by comparing every `setInterval` and scheduled call under `apps/api/src` at `98a7ed3b` with the parts of #99 (19 December runbook);
- for the work of 20 December, `apps/api/src` holds the same number of `setInterval` calls at `83adcf05` and `5ac07a09`, tests left out. The voice's limit of 30 a minute is a list of times in the API process, with no timer.
- `apps/api/src/server.ts` and `apps/web/instrumentation.ts` are unchanged since live.
- `apps/web/next.config.mjs` gains two things, neither of them work in the background: a one-year cache header on `/fonts/…`, and `serverExternalPackages: ['pdfkit']`, so the web server loads pdfkit from `node_modules` at run time.

## The database

Live's newest migration is `0228_site_words.sql`. Live ships 221 `.sql` files at `98a7ed3b`. None of #99's migrations has been edited since #99: from `83adcf05` to `5ac07a09`, the migrations folder only gains 0239, 0240 and 0241.

| File | From | What it does |
|---|---|---|
| `0229_fashion_law.sql` | #97 | Five per-person tables for the Fashion Law Library (drafts, matters, saved answers, pictures, review requests), and the four functions behind Consult us ▸ Design reviews. The audit log learns `law_review`. |
| `0230_fashion_law_live_page.sql` | #97 | One draft row in Site ▸ Menus and pages (`fashion-law`), so Live editing can open the library. It adds nothing if an admin already made that address. |
| `0231_cms_project_first_scene.sql` | #98 | Replaces `app.cms_project`, which read a column an older migration dropped, so a production opens again in /admin ▸ Projects and characters. |
| `0232_assistant.sql` | `web/assistant-v1`, in #99 | The assistant's settings (on the site: **on**; files up to 5 MB), menus, lanes, page openings and an **empty** library, all behind functions. The audit log learns `assistant`. |
| `0233_breakdown_approvals.sql` | `web/breakdown-approval`, in #99 | Numbered, frozen breakdown versions, who each was sent to, the decisions on them, and the director's links (only the secret's SHA-256 is kept). The app can never change or delete a version or a decision. |
| `0234_moodboard_generated_pictures.sql` | `web/real-image-generation`, in #99 | Which board each generated picture was drawn for and from which notes (append-only). A generated picture is reference-only, so it can never be published. The switch `feature.aiBoardImages` starts **off**. |
| `0235_assistant_media.sql` | `web/assistant-voice`, in #99 | Up to four pictures on an assistant library note, each a picture the CMS already stores. |
| `0236_assistant_body_bound.sql` | `ops/big-files`, in #99 | Raises the assistant library's text bound from 500,000 characters to 5,242,880, as many as a 5 MB file has bytes, by replacing the rule `assistant_items_body_bounded`. It refuses no row already kept. |
| `0238_scene_character_joint_cues.sql` | joint cues, in #99 | Adds `joint_cues` to `scene_characters`: the joint cues, as printed, that each name spoke under together with others in a scene. Every parse and re-parse writes it. The rows already on live get the empty list from the column's default, which is true for them: live parses with parser 0.6.2, and 0.7.0 is the first to split a joint cue. There is no 0237. |
| `0239_prompt_points_changed.sql` | `web/image-prompt-points-20-dec` | Which points of a picture's prompt a person changed. `moodboard_generations.points_changed` (jsonb, NOT NULL, default `[]`): the board's notes changed for that picture, by identity, each one of the notes it was built from. `costume_images.points_changed` (text[], NOT NULL, default `{}`): any of `garment`, `script`, `chosen`, `state`. Four new rules hold each column to its shape; every one decides the NULL case first. Every row already on live gets the empty list, which is true for it: nothing could change a point before. The empty default also keeps the old code's pictures working between the migration and the switch. |
| `0240_natural_voice_switch.sql` | `web/natural-voice-20-dec` | One row in `platform_settings`: `feature.aiVoice`, **off**. A row already there by that name is left as it is. No new rule. |
| `0241_correct_heading_operation.sql` | `web/edit-scene-20-dec` | The breakdown log learns one kind, `correct_heading`: the rule `breakdown_operations_kind_valid` is dropped and added again with 0057's list plus that one name. And one new rule, `breakdown_operations_heading_is_authored_and_keyed`: a heading correction names its author, and names its scene by a derived key (`p:`, `m:` or `a:`), never a row id. No table, column or row is added or changed. Every row already on live passes both rules: none is a `correct_heading`. |

- **None of them drops or renames a table or a column.** 0241 drops one rule and adds it back, wider, in the same file.
- Four re-create a shared rule with a longer list or a higher bound, each keeping what was there:
  - `admin_audit_target_kind_valid` in 0229 and 0232. 0232's list keeps 0229's `law_review`.
  - `reference_only_pictures_origin_valid` in 0234.
  - `assistant_items_body_bounded` in 0236.
  - `breakdown_operations_kind_valid` in 0241.
- 0239 uses `jsonb_path_exists`, which 0182 already uses, and live has 0182.
- Each file runs in its own transaction and is recorded only when it succeeds (`packages/db/src/migrate.ts`). So if the fifth one fails, the first four stay applied. Block 7b is for that case.

## Settings

**No new setting is needed on the server, and no new package is downloaded.**
- `pnpm-lock.yaml` is the same at `98a7ed3b` as at `83adcf05` (#99).
- From `83adcf05` to `5ac07a09` it gains three things, and no package key:
  - `pdfkit` 0.19.1 and `@types/pdfkit` 0.17.6 under `apps/web`. Both were already in the lockfile for `apps/api`, `packages/llm` and `packages/screenplay-parser`, so the install fetches nothing new for them.
  - A patch on `fontkit` 2.0.4 (`patches/fontkit@2.0.4.patch`, listed in the root `package.json` under `pnpm.patchedDependencies`). It adds one guard, with its comment line, at three places in fontkit's placing of accent marks (in both of its built files), so a font's missing anchor is skipped instead of crashing the PDF. pdfkit uses fontkit, so the patch reaches every user of pdfkit in the repository, the API included. The lockfile records the patch's hash, which is why the release's lockfile changes for fontkit.
- **The patch is applied by `pnpm install`, the way live's existing patch is.** `postgres@3.4.9` has been under `pnpm.patchedDependencies` since #51, and live's commit `98a7ed3b` carries it; the server's build runs `pnpm install --frozen-lockfile` (block 4), as every runbook since has. Whether the install on the server applied it is checked, not assumed: blocks 6 and 7 refuse to switch unless the fontkit that pdfkit loads in `app-new` carries the patch's lines.
- The other `package.json` changes since live: the `live-smoke` script line (#99), and the web's `test:sweep` script line (#99).

Every name the code reads from the environment was compared between live, #99 and the release:
- the commits: `98a7ed3b`, `83adcf05` and `5ac07a09`;
- the forms searched: `process.env[…]`, `env[…]`, `process.env.…` and `env.…`;
- the folders searched: `apps/api/src`, `apps/web/{app,lib,components}`, `apps/web/middleware.ts`, `apps/web/next.config.mjs`, `apps/web/instrumentation.ts`, `packages/*/src` and `scripts`, with tests left out.

- **New, read by the API, and not needed on live.** Block 1 checks them by name:
  - `SPEECH_API_KEY`: the natural voice's key. When it is not set, the voice uses `OPENAI_API_KEY`, which live has. Set it only if the voice should bill a separate key.
  - `SPEECH_PROVIDER`: **never set it on live** for this release. Empty means OpenAI. Under `NODE_ENV=production`, `fake` is **ignored** and the real OpenAI voice is used, so it does not make the voice free. Any value other than `openai` or `fake` makes every voice request fail with "The natural voice is not set up on this server yet." (A later build adds `elevenlabs` as a valid value, with its own variables: `docs/elevenlabs.md`. It is not in this release.)
  - `SPEECH_API_BASE`: **never set it on live.** It is a test's stand-in for OpenAI's address, and is ignored under `NODE_ENV=production`.
- **New with #99, read by the server, and never to be set on live:** `IMAGE_API_BASE`. It is a test's stand-in for OpenAI's address, and is ignored under `NODE_ENV=production`.
- **Already read, and leaned on by this release:**
  - `NODE_ENV`, which should be `production`. The rules above for `IMAGE_PROVIDER`, `IMAGE_API_BASE`, `SPEECH_PROVIDER` and `SPEECH_API_BASE` hold only under it;
  - `IMAGE_PROVIDER`: empty means OpenAI, and `fake` is ignored under production;
  - `IMAGE_API_KEY`, then `OPENAI_API_KEY`: the mood-board switch, once on, and T7.4;
  - `OPENAI_API_KEY`: also the natural voice, once on, unless `SPEECH_API_KEY` is set;
  - `PUBLIC_WEB_URL`, for the links in queued mail. **On this server it must be set in `.env`.** The `https://costumedesigner.live` default that `docs/launch-checklist.md` gives lives only in `docker-compose.prod.yml`, and live does not run the app from that file. Under PM2 the API's own default applies, which is `http://localhost:3000` (`apps/api/src/server.ts`). The link the team copies on screen is built in the browser from the page's own address, so it is right either way.
- **Read only by scripts run on a laptop. Never put these in the server's `.env`:**
  - the promo videos: `PROMO_EMAIL`, `PROMO_PASSWORD`; `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN`; `INSTAGRAM_USER_ID`, `INSTAGRAM_ACCESS_TOKEN`, `IG_GRAPH_VERSION`; `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AUTHOR_URN`, `LINKEDIN_VERSION`;
  - the read-only live check (`pnpm live-smoke`, `docs/live-smoke.md`, #99): `BASE_URL`, `SMOKE_EMAIL`, `SMOKE_PASSWORD`;
  - the parse-timing measurement (`scripts/parse-timing.mts`, #99): `SCRIPTS_DIR`.

`ffmpeg`: nothing in this release needs it on the server. Talk is the browser's; the natural voice comes back from OpenAI as MP3 and is played by the browser, with nothing converted on the server; the promo videos are made on a laptop. Transcription and a training video's length still need it, as before. On 6 December it was not installed (`docs/deploy-sunday.md`). Block 1 says whether it is now.

## Rehearsals that must pass FIRST, on the Mac

All ran on 21 December, as each line says. Each needs the services and locks of `docs/checks.md` §6. Run them on the exact commit `<TESTED_SHA>`, whose tree `<RELEASE_SHA>` carries unchanged, in this order, and paste each runner's own line where the placeholder is.

- [ ] **The release commit is on GitHub.** `git ls-remote origin <RELEASE_BRANCH>` prints `<RELEASE_SHA>`.
- [ ] **The release carries #99.** `git merge-base --is-ancestor 83adcf05 <TESTED_SHA> && [ "$(git rev-parse <RELEASE_SHA>^{tree})" = "$(git rev-parse <TESTED_SHA>^{tree})" ] && echo "carries #99"` prints `carries #99`. (The 19 December runbook tested for pass 1's `9cada457` instead. #99 was squash-merged, so `9cada457` is not an ancestor of this release and that test no longer applies. What it guarded, the assistant's empty-library rule, is in `83adcf05`: question 4.)
- [x] **The full test round, T6.1 to T6.7** (`docs/checks.md` §2):
  The full round ran on `c27aeefd` (21 December, 08:04 to 11:28 IST). Since then only the eight `apps/web` files of the four commits above changed (`git diff --name-only c27aeefd 7977a048`); nothing under `packages/` or `apps/api/`. What those commits touch was run again on `7977a048`, as each line says.
  - T6.1 build: `Tasks:    4 successful, 4 total` (`c27aeefd`); `warm build exit 0` (`7977a048`, 12:15 IST).
  - T6.2 the pure checks and the parser checks: `Tests 625 passed (625)`, `CORPUS GREEN`, `GUARDED: 38 of 42, 4 allowlisted gap(s), 0 unexpected` (parser, `c27aeefd`); `Test Files 103 passed (103) | Tests 1474 passed (1474)` and the type check's `errors: 0` (`7977a048`).
  - T6.3 the DB suite, then the API suite: `Tests 2927 passed (2927)`; `Test Files 250 passed (250) | Tests 3638 passed (3638)` (both `c27aeefd`).
  - T6.4 the full browser suite. Say what was left out, and give the no-break sweep its own line. The picture tour is not part of it: `7 failed 1 did not run 2791 passed (2.5h)` (`c27aeefd`; nothing left out). Each failure:
    - `preview22-look.spec.ts:149`, a production number's source line set in monospace: fixed in `90130311`, passes on `7977a048`.
    - `scene-studio-names-what-is-shown.spec.ts:105`, the strip's position read early: passes on the re-run (`d4ca87b3`); no strip code changed.
    - `merchandise.spec.ts:1345`, a save confirmation not seen although the design saved: passes on the re-run (`d4ca87b3`).
    - `unreadable-is-not-empty.spec.ts:210`, and its serial second test, which did not run: the test's clock, not the page. `/tailor-requests` reads its list in the browser; with about thirty pages opening at once it asked 71 s after the outage began, got its 500, and the 30 s check had run out (also on 19 December). It failed again on the re-run (`d4ca87b3`, `1 failed 1 did not run 39 passed (9.5m)`). The test now waits for that read's answer, asserts it failed, then gives the page its 30 s (`7977a048`). Both tests pass on `7977a048`.
    - `synthetic-scripts-ui.spec.ts`, `o-stress-feature.fountain`: React error #418 (hydration) on the costume view. Passes on the re-run (`4 passed (7.8m)`, `d4ca87b3`); also seen on 19 December. **Open**, intermittent, for after the deploy.
    - `synthetic-scripts-ui.spec.ts`, `v-reel-and-youtube` as PDF and as TXT: a reel or YouTube script is not flagged as "not a screenplay". A known parser gap, **not fixed in this release**, for after the deploy.
    - The last re-run, on `7977a048`, of the files the last commits touch (the made-to-measure, sizes, proposal, About, admin and registration pages, `preview22-look` and `unreadable-is-not-empty`): `56 passed (4.0m)`.
  - The no-break sweep: `4 failed 9 passed (11.1m)` (`c27aeefd`). Visitor, production-own and freelancer failed only on `/about/innovations` at 1024 px (fixed in `d4ca87b3`; visitor re-run `1 passed (1.8m)`, `0 breaks`). Platform-admin failed on one console line on `/admin/mktpl`, "Blocked script execution in 'about:srcdoc'…": the stored template holds no script, and the cause is not found. **Open**, not a break on screen. The whole sweep again on `7977a048`: `1 failed 12 passed (10.8m)`. Every role `0 breaks` but platform-admin, whose only finding is that console line, on `/admin/mktpl` at its three widths.
  - T6.5 no skips: `every test file produced a result, and nothing skipped` (`c27aeefd`; no test file has been added or removed since).
  - T6.6 no empty tasks: `every one of 5 turbo tasks has an implementer` (`7977a048`).
  - T6.7 performance budgets. The speed work of 20 December is what this measures; "not measured" is not a pass. **Measured, and over both budgets** (`7977a048`'s e2e build, every server up):
    - `JavaScript per route (gzipped, kB of 1,000 bytes), budget 250 kB — 321 routes`, `largest /measurements/specs/[id] 279.3 kB`, `median 196.8 kB`, `over budget: 9`. The same script on earlier builds still on this Mac: 14 December (`a9e22081`) `over budget: 8`, `median 193.1 kB`; main at #97 (`76866c74`) `over budget: 7`, `median 193.9 kB`. Two shared files (54.2 kB and 46.4 kB) are in every route.
    - `Sign-in LCP on throttled 4G, budget 2500 ms — 3 loads: 3044 ms, 3060 ms, 3052 ms`, `median 3052 ms, LCP element: video.gate__video`. That build sets a test sign-in video; live sets none (its sign-in draws the reel, with no `gate__video`, read 21 December), and this release adds none.
    - Live itself, the same script with `--url https://costumedesigner.live` (21 December, about 12:40 IST, over the real network): `3 loads: 3468 ms, 3532 ms, 3188 ms`, `median 3468 ms, LCP element: p.signin__sub`.
    - So the live site already misses the paint budget, and the release's page weight is within about 2% of the builds before it. Not a reason to hold the deploy; block 9 measures live again after the switch, on the same network, for the comparison. Making the shared files smaller is work for after the deploy.
- [x] **T6.8, the migrations, from the live code's schema, applied twice.**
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

     Expected: `applied 221 migration(s): …`, and every exit 0. Paste: `applied 221 migration(s): 0000_initial.sql, 0001_rls.sql, …`; `live migrate exit 0`, `live demo:login designer exit 0`, `live demo:login student+teacher exit 0`, `live demo:roles exit 0` (21 December, 08:03 IST).
  3. With the **release** code, run the same three steps on that database. Expected: `applied <N_NEW> migration(s): <NEW_MIGRATIONS>` (at `5ac07a09`: `applied 12 migration(s): 0229_fashion_law.sql, …, 0241_correct_heading_operation.sql`), and every exit 0. Paste: `applied 12 migration(s): 0229_fashion_law.sql, 0230_fashion_law_live_page.sql, 0231_cms_project_first_scene.sql, 0232_assistant.sql, 0233_breakdown_approvals.sql, 0234_moodboard_generated_pictures.sql, 0235_assistant_media.sql, 0236_assistant_body_bound.sql, 0238_scene_character_joint_cues.sql, 0239_prompt_points_changed.sql, 0240_natural_voice_switch.sql, 0241_correct_heading_operation.sql`; `first migrate exit 0`, and the three demo steps `exit 0` (release code at `c27aeefd`; the migrations and both demo scripts are unchanged from `5ac07a09` to `7977a048`).
  4. Count every table's rows, then run the same three steps **again**. Expected: `applied 0 migration(s): `, every exit 0, and no table's row count changed. Paste: `applied 0 migration(s): `; `second migrate exit 0`, and the three demo steps `exit 0`. Rows: `tables counted: 414`, then `ROWS: no table's row count changed`.

  `docs/deploy-11-dec.md` has a worked example of this table.
- [x] **T6.9, the old code against the new schema.** This is the rollback, rehearsed.
  1. In a worktree of `98a7ed3b`, copy **all** the release's new migration files into `packages/db/migrations/`: at `5ac07a09` that is twelve, 0229 to 0236 and 0238 to 0241. That is exactly what block 11 does to the old folder.
  2. Run that old code's API suite, under the e2e lock: `pnpm --filter @costume/api run test`.
  3. Paste the summary line, then each failing test with the reason it fails: `Test Files  5 failed | 216 passed (221)`, `Tests  9 failed | 3121 passed (3130)` (21 December, 12:55 to 13:13 IST; `98a7ed3b` with the twelve files copied in, 233 in its folder; the worktree clean again after). Each failure:
     - `org-export.test.ts`, five tests: "The export could not be built: no acting user is set". The same five as on 16 December: Export everything fails for every studio while the old code runs.
     - `org-closure.test.ts`, one test (`expected 2 to be 3`, the files removed): the closure on 16 December's list, which goes ahead without its export. Block 11 counts the studios waiting to close.
     - `cms-site.test.ts`, one test (`expected … to have a length of 25 but got 26`): it only counts sir's pages, which 0230 made 26. As on 16 December.
     - `the-check-and-the-type-agree.test.ts`, one test: "the database permits correct_heading, which OperationKind does not name". Predicted below from reading the old tests. On live it means only what block 11's Edit scene line says.
     - `payments.test.ts`, one test (`{ cancel: false, status: 'active' }` where `cancel: true` was expected): **not the schema**. The old test's fake billing period was fixed at 18 November to 18 December 2026, so since 18 December it has ended and cancelling no longer waits for it. #99 fixed the test (`PERIOD_START`, `PERIOD_END`); no migration touches `subscriptions`. It would fail on live's own database today.
     - Nothing else failed.

  On 16 December the same rehearsal with 0229 and 0230 only gave `Tests  7 failed | 3124 passed (3131)` (carried from `docs/deploy-16-dec-fashion-law.md` step 8). Five of those were Export everything, one a studio closure that went ahead without its export, and one a count of the client's pages. It has not been run with 0231 to 0241. From reading the old tests, not rehearsed: `apps/api/test/the-check-and-the-type-agree.test.ts`, "and the constraint permits nothing the type does not declare", should now fail too, naming `correct_heading`. That test compares the database's rule with the old code's own list of kinds; it is not a fault on live (block 11 says what it means there). Every failure goes into block 11's list before the deploy starts.

**Do not start block 2 until every box is ticked.** Block 1 only looks, so it may run before the rehearsals: its answers feed questions 3, 5, 6 and 11.

## On the server

Run every command in hPanel ▸ VPS ▸ Browser terminal.

- Paste **one block at a time**, and wait for it to finish.
- Each block says what it prints when it worked. If it prints anything else, **stop and paste it back**.
- The terminal drops when it sits idle, so the build runs under `setsid nohup` with its own log. Paste the build block **once only**.
- Blocks 6 and 7 refuse to switch until the build has finished cleanly.
- **Touch only `costume-api` and `costume-web`**, always by name. The server is shared: never touch `atoopv-engine`, `avstaging`, `whisper-service`, `supplybase`, `rasa-app`, `editor-api` or `segmentation`.
- The data stores are the compose project in `/opt/costume-ai/compose.yml`. The owner's notes give its name as `costumeai`, with Postgres on 127.0.0.1:55450 and MinIO on 127.0.0.1:59450. Use them only through `docker compose -f compose.yml exec`, as written here.
- Settings live in `/opt/costume-ai/.env`. **Never print it.** Every block below checks a setting by its name. The only values printed are `NODE_ENV`, `LLM_PROVIDER`, `IMAGE_PROVIDER` and `SPEECH_PROVIDER`, which hold no secret.

What is where, as the 14 to 16 December runbooks used it:
- The app runs from `/opt/costume-ai/app`.
  - It is a shallow `git clone`: the 14 to 16 December runbooks clone it that way and read it with `git -C app log`. `docs/deploy-sunday.md` (6 December) and the owner's notes call it "a copy, not a git folder"; the newer runbooks win, and block 1 shows which is true.
  - Old copies are kept as `app-prev-<YYYYMMDD-HHMM>`.
- PM2, as root, runs two processes:
  - `costume-api` on 127.0.0.1:3251, `node dist/server.js`;
  - `costume-web` on 127.0.0.1:3250, `next start`.
  - Both read `.env` again when they start.
  - The owner's notes give their PM2 ids as 2 and 3. Every block uses the **names**, never an id: an id is a position in PM2's list.
  - The folder each one runs in is not written in the repository. Block 1 prints the web's, because the approval PDF depends on it.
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
d() { echo "$1"; for c in $(pgrep -P "$1"); do d "$c"; done; }; for p in $(d "$(pm2 pid costume-web)"); do echo "web $p $(cat /proc/$p/comm) cwd=$(readlink /proc/$p/cwd)"; done
grep -E '^(NODE_ENV|LLM_PROVIDER|IMAGE_PROVIDER|SPEECH_PROVIDER)=' .env
for v in IMAGE_API_KEY OPENAI_API_KEY SPEECH_API_KEY SMTP_HOST REDIS_URL PUBLIC_WEB_URL IMAGE_API_BASE SPEECH_API_BASE; do echo "$v $(grep -c "^$v=." .env)"; done
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select key || ' ' || coalesce(value::text, 'null') from platform_settings where key like 'feature.%' order by key"
command -v ffmpeg ffprobe || echo "ffmpeg: not installed"
F=$(grep -rl 'costumedesigner.live' /etc/nginx/ 2>/dev/null); echo "nginx files: ${F:-none found}"
command -v nginx >/dev/null && nginx -T 2>/dev/null | awk '/^# configuration file /{f=$4} /client_max_body_size|proxy_read_timeout/{print f" "$0}' || echo "nginx -T: not available"
ls -d app-new build-19dec.status build-21dec.status 2>/dev/null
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
  - A `node` line ending in `0` means live is not running as production. Stop and tell me: the picture and voice provider rules below would not hold.
- `web …` lines: `costume-web`'s process and every process under it, each with the folder it runs in. **Paste them back.**
  - The process that serves the site (its name starts `next-server`, or is `node`) should end in `cwd=/opt/costume-ai/app/apps/web`.
  - If it ends in `cwd=/opt/costume-ai/app` or anywhere else, the approval PDF cannot find its fonts (`apps/web/assets/fonts/noto`, found from that folder) and every Download PDF answers "The PDF could not be made. The page itself is unaffected: print it, or try again." That does not stop the deploy, but tell me before block 2.
- `LLM_PROVIDER=fake`. Paste back the `NODE_ENV`, `IMAGE_PROVIDER` and `SPEECH_PROVIDER` lines, or that there are none: PM2 may set `NODE_ENV` outside `.env`.
  - A `SPEECH_PROVIDER` line does not belong on live ("Settings"). It does not stop the deploy, but tell me.
- The counts: `OPENAI_API_KEY 1`, `SMTP_HOST 0`, `REDIS_URL 0`, `PUBLIC_WEB_URL 1`, `IMAGE_API_BASE 0`, `SPEECH_API_BASE 0`.
  - `IMAGE_API_BASE 1` or `SPEECH_API_BASE 1` does not belong on live. Each is ignored under production, so it does not stop the deploy, but tell me.
  - `SPEECH_API_KEY 1` means the voice would bill that key instead of `OPENAI_API_KEY`. Tell me; it changes nothing while the voice is off.
  - `PUBLIC_WEB_URL 0` means every link in queued mail, a director's link among them, points at `http://localhost:3000` (see "Settings"). It does not stop the deploy, but tell me: it matters on the day a mail server is set up (question 10).
  - Paste the other counts back as they are.
- The `feature.` lines: **paste them back.** `feature.aiImages true` answers question 6. There is no `feature.aiBoardImages` or `feature.aiVoice` line yet: 0234 and 0240 add them in block 7.
- The ffmpeg line, and the nginx lines: **paste them back.** They answer question 3. `client_max_body_size` should be at least `12m`, the existing CMS picture's 11.20 MiB, which also covers the assistant's 7.06 MiB.
  - The nginx lines come from `nginx -T`, which prints the whole configuration nginx runs, every included file with it. Each line starts with the file it is in. A line in a file that never names the site can still apply to it, from the `http` level, so the site's own file alone cannot answer question 3.
  - If no `client_max_body_size` line is printed, nginx's default of 1 MB applies. If it prints `nginx -T: not available`, nothing can be assumed: paste it back.
  - `nginx -T` reads the configuration and checks it, as `nginx -t` does. It does not reload nginx or send it any signal.
- **Nothing** is printed for `app-new`, `build-19dec.status` or `build-21dec.status`. If any is there, stop and tell me: `build-19dec.status` would mean the 19 December runbook got as far as its block 4.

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
- Then `0228_site_words.sql`, each file of `<NEW_MIGRATIONS>` one per line (twelve at `5ac07a09`, ending `0241_correct_heading_operation.sql`), and `meta`. Nothing else.
- The last line is `<N_MIGRATIONS>`.

`WRONG COMMIT` means the branch moved after this runbook was filled in. Stop and paste it back. Delete nothing; I will say what to do with `app-new`.

### 4 · Start the build, ONCE

```sh
cd /opt/costume-ai
if [ -e build-21dec.status ] || [ ! -d app-new ]; then
  echo "NOT STARTED - the build was started before, or there is no app-new folder:"
  ls -ld build-21dec.status app-new 2>&1
else
  cd /opt/costume-ai/app-new
  setsid nohup bash -c '
    export PATH=/opt/costume-ai/bin:$PATH
    echo "pnpm $(pnpm -v)"
    pnpm install --frozen-lockfile > ../install-21dec.log 2>&1; echo "install: exit $?"
    ( pnpm --filter @costume/screenplay-parser build && pnpm --filter @costume/llm build && pnpm --filter @costume/db build && pnpm --filter @costume/api build ) > ../build-packages-21dec.log 2>&1; echo "packages: exit $?"
    ( set -a; . ../.env; set +a; pnpm --filter @costume/web build ) > ../build-web-21dec.log 2>&1; echo "web: exit $?"
    tail -n 3 ../build-web-21dec.log
    echo BUILD-FINISHED
  ' > ../build-21dec.status 2>&1 < /dev/null &
  cd /opt/costume-ai
fi
```

A `[1]+ Done` line straight after is `setsid` handing over, not the build finishing. **Do not paste this block again.** If you do, it prints `NOT STARTED` and does nothing.

### 5 · Wait for the build

Run this every two or three minutes. It changes nothing:

```sh
cat /opt/costume-ai/build-21dec.status
```

**When it worked:** it reads, in order:
- `pnpm 9.15.9`;
- `install: exit 0`, `packages: exit 0` and `web: exit 0`;
- `○ (Static) …` and `ƒ (Dynamic) …`;
- exactly one `BUILD-FINISHED`.

While it is still building, only the first one or two lines are there; that is normal. If it ends in `BUILD-FINISHED` with an `exit` that is not 0, stop and paste it back. An install that stops on the fontkit patch says so in `install-21dec.log` and prints `install: exit 1`.

### 6 · The guard: is everything ready to switch?

Nothing here changes anything. Block 7 makes the same checks again, so it cannot switch early even if pasted by mistake.

```sh
cd /opt/costume-ai
S=build-21dec.status; why=""
[ "$(grep -c '^BUILD-FINISHED$' $S 2>/dev/null)" = "1" ] || why="$why build-not-finished"
for p in install packages web; do grep -q "^$p: exit 0\$" $S 2>/dev/null || why="$why $p-failed"; done
[ -f app-new/apps/api/dist/server.js ] || why="$why no-api-build"
[ -f app-new/apps/web/.next/BUILD_ID ] || why="$why no-web-build"
[ "$(git -C app-new rev-parse HEAD 2>/dev/null)" = "<RELEASE_SHA>" ] || why="$why wrong-commit"
[ "$(ls app-new/packages/db/migrations/*.sql 2>/dev/null | wc -l)" -eq <N_MIGRATIONS> ] || why="$why migration-count"
PK=$(readlink -f app-new/apps/web/node_modules/pdfkit 2>/dev/null)
[ -n "$PK" ] && [ "$(grep -c 'A NULL anchor means' "$PK/../fontkit/dist/main.cjs" 2>/dev/null)" = "3" ] || why="$why fontkit-patch"
LAST=$(docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc "select name from costume_meta.migrations order by name desc limit 1")
[ "$LAST" = "0228_site_words.sql" ] || why="$why database-at-$LAST"
pm2 ls | grep costume
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select count(*) || ' studios waiting to close' from org_closures where completed_at is null and cancelled_at is null"
df -h /opt | tail -n 1
[ -z "$why" ] && echo "READY TO SWITCH" || echo "NOT READY:$why"
```

The `fontkit-patch` line reads the fontkit that the web's pdfkit actually loads (pdfkit's own sibling in the install) and counts the patch's three comment lines in it. It tests that the patch was applied, not that the install exited 0.

**When it worked:**
- Both processes are `online`.
- The studios line has a number. **Note it**: block 11 compares against it.
- `/opt` still has room.
- The last line is `READY TO SWITCH`.

`NOT READY` names what is missing. Paste it back. `fontkit-patch` on its own means the build is fine but the approval PDF would crash on some fonts; do not switch, paste it back.

### 7 · Migrate and switch the site (one block)

The same checks as block 6 come first. If any fails, it prints `NOT READY` and changes nothing.

If a migration fails:
- that migration is rolled back whole;
- nothing is swapped;
- the old site keeps running;
- but the migrations before it stay applied. Block 7b handles that.

```sh
cd /opt/costume-ai
S=build-21dec.status; why=""
[ "$(grep -c '^BUILD-FINISHED$' $S 2>/dev/null)" = "1" ] || why="$why build-not-finished"
for p in install packages web; do grep -q "^$p: exit 0\$" $S 2>/dev/null || why="$why $p-failed"; done
[ -f app-new/apps/api/dist/server.js ] || why="$why no-api-build"
[ -f app-new/apps/web/.next/BUILD_ID ] || why="$why no-web-build"
[ "$(git -C app-new rev-parse HEAD 2>/dev/null)" = "<RELEASE_SHA>" ] || why="$why wrong-commit"
[ "$(ls app-new/packages/db/migrations/*.sql 2>/dev/null | wc -l)" -eq <N_MIGRATIONS> ] || why="$why migration-count"
PK=$(readlink -f app-new/apps/web/node_modules/pdfkit 2>/dev/null)
[ -n "$PK" ] && [ "$(grep -c 'A NULL anchor means' "$PK/../fontkit/dist/main.cjs" 2>/dev/null)" = "3" ] || why="$why fontkit-patch"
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
cd /opt/costume-ai
curl -s -o /dev/null -w 'web %{http_code}\n' http://127.0.0.1:3250/sign-in
curl -s -w ' api %{http_code}\n' http://127.0.0.1:3251/health
curl -s 'http://127.0.0.1:3251/v1/assistant/config?path=/' | grep -o -E '"(on|maxFileMB)":[a-z0-9]+'
curl -s -w ' link %{http_code}\n' http://127.0.0.1:3251/v1/breakdown-links/not-a-link
T=00000000-0000-0000-0000-000000000000.$(printf 'A%.0s' $(seq 43))
curl -s -w ' link pdf %{http_code}\n' "http://127.0.0.1:3250/api/breakdown-links/$T/pdf"
curl -s -w ' speech %{http_code}\n' -X POST -H 'content-type: application/json' -d '{}' http://127.0.0.1:3251/v1/speech
curl -s -o /dev/null -D - http://127.0.0.1:3250/fonts/inter-v21-latin.woff2 | grep -i -E '^(HTTP|cache-control)'
curl -s -o /dev/null -D - https://costumedesigner.live/fonts/inter-v21-latin.woff2 | grep -i -E '^(HTTP|cache-control)'
ls app/apps/web/assets/fonts/noto/*.ttf | wc -l
d() { echo "$1"; for c in $(pgrep -P "$1"); do d "$c"; done; }; for p in $(d "$(pm2 pid costume-web)"); do echo "web $p $(cat /proc/$p/comm) cwd=$(readlink /proc/$p/cwd)"; done
docker compose -f compose.yml exec -T postgres psql -U costume -d costume -Atc \
  "select key || ' ' || coalesce(value::text, 'null') from platform_settings where key in ('feature.aiImages', 'feature.aiBoardImages', 'feature.aiVoice') order by key"
```

**When it worked:**
- `web 200`.
- `{"ok":true,"migrations":{"expected":<N_MIGRATIONS>,"applied":<N_MIGRATIONS>}} api 200`.
- `"on":false` and `"maxFileMB":5`. 0232 seeds the switch on, but the library is still empty, and the corner is the assistant only while the switch is on **and** the library has a searched item (`apps/api/src/assistant/config.ts`; question 4). `"on":true` here means the library already holds something: stop and paste it back.
- `{"error":"No breakdown version here, or not one you can open."} link 404`. The director's link route is public and refuses a made-up link.
- `No breakdown version here, or not one you can open. link pdf 404`. The link's PDF route is served with no session, passes a well-formed link to the API, and refuses one that opens nothing.
- `{"error":"unauthenticated"} speech 401`. The voice route is not public.
- The two font blocks: each an `HTTP/… 200` line and `cache-control: public, max-age=31536000, immutable` (the letters' case may differ). The first is the web server itself; the second is the same file through nginx and the public address.
  - If the second has `200` but a different `cache-control`, nginx is setting its own: tell me, it does not stop anything.
  - If the second is not `200`, paste it back.
- `10`: the PDF's font files, in the folder the site now runs from.
- `web …` lines, as in block 1. The serving process ends in `cwd=/opt/costume-ai/app/apps/web`, which is where those fonts are found from. Anything else: tell me before block 9's Download PDF.
- `feature.aiBoardImages false`, `feature.aiImages` as block 1 printed it, and `feature.aiVoice false`.

### 9 · Look at it in a browser (T7.2 and T7.3)

Sign in to https://costumedesigner.live with the demo logins and the password you hold.

- **Save nothing** in Live editing.
- **Press no picture button** (Generate, Draw this garment, Draw it again). Opening "See and change the points" is fine: it only reads.
- **Re-parse no script.**
- **Do not switch on the natural voice** here: that is block 10b.

Before the first page, open the browser's developer tools on the **Console** and **Network** tabs, so the last step can read them.

**Designer** (`designer@costumeai.studio`):
1. **Mood boards**, any board. Read the top of the page: the breadcrumb, the head line, any row of tabs and the first heading. The page's name (Mood board, Moodboards, Moodboard Studio or Boards) is said **once**. Before this release it was said five times.
2. **Resources ▸ Fashion Law Library** opens, with its five tabs.
   - Open a chapter; its arrows go to the next and previous chapter.
   - Ask "How long does a registered design last?". The answer names its chapters, and says "AI answers are switched off for this page".
3. **Scene Studio** on the demo script:
   - The tabs read **Scenes**, **Characters**, **Costume flow**, **Costume workspace**, **Scene intelligence & Look studio**. "Scene Studio" is said once across the top.
   - The scenes show as a strip of frames, with arrows.
   - **Find a scene or character** finds a name.
   - The banner "This breakdown was made with parser 0.6.2; the current one is 0.7.0." is there. Do not press it.
4. **Scenes screen.** Pick a frame. Beside it, the scene's workspace:
   - a player card with **‹ Prev**, **Next ›**, **Full script & breakdown** and **✎ Edit scene**;
   - the tabs **Costume brief**, **Scene intelligence** and **✦ Look studio**: open each once;
   - under the scene, **Budget overview** and **Checks**.
   - Use ‹ Prev and Next › once each: the workspace follows the scene.
5. **Edit scene, then Undo.** Only if question 12 said yes.
   1. On the scene picked in step 4, press **✎ Edit scene**. The form "Edit scene …" shows Inside / outside, Location and Time of day, each with "Script: …" under it, and Story day shown, not typed.
   2. Change **Time of day** to another value and press **Save scene**. The heading now carries **✎ corrected**; resting the pointer on it says what the script has.
   3. Press **↶ Undo** at the top of Scene Studio. The mark goes, and the heading reads as the script has it. Press nothing else (not Redo).
6. **Characters** tab: a grid of cards, one per speaking character, each with a line of dots along the whole script. **Most scenes**, **Script order** and **Name** sort it. Pressing a card opens that character's script under the grid. "Characters" is said once across the top.
7. **Costume workspace** tab: **Production numbers**, and **Sizes** ("one per character, however many scenes"), each with its figures or a line saying why a figure is not there.
8. **Mood boards**, the same board. Its **Pictures from your notes** section:
   - While either **AI pictures** or **AI pictures from mood-board notes** is off, it says "This is turned off for now by the CostumeAI team — your work is safe." and has no button and no points (`apps/web/components/BoardGenerations.tsx`). 0234 leaves the second one off, so this is what it shows straight after the deploy.
   - **Only if both are on:** press **See and change the points**. The prompt's points are listed, each with its words in a field, and "Words always added around your points" under them. Change nothing. Press **Hide the points**. Do not press **Generate images from my notes**.
9. **Scene Studio ▸ Scene intelligence & Look studio, step 2.** Each character's card lists its costume's garments. While AI pictures is off, a garment has no button at all. **Only if AI pictures is on:**
   - **Draw this garment** is there: do not press it (question 6);
   - press **See and change the points** beside it: it says "Built from the costume record — no model wrote these points. Change any point, then draw." and lists the points. Change nothing; press **Hide the points**.
10. **The chat corner** (bottom corner).
    - With the library still empty, it is the app's helper, as before the deploy (question 4). It may draw a moment after the page: its code now loads once the page is idle.
    - Once the library has material, it is the assistant: its opening line, and that its answers are quoted. In Chrome, **Talk** asks to listen. **Save this chat as PDF** waits for a first question.
11. **Ask** (`/ask`): tick **Read answers aloud**. The line under it says "Answers are read in your browser’s most natural voice. In Chrome and Edge that voice runs on Google’s or Microsoft’s servers." That is the natural voice switch being off. Untick it. Ask nothing.
12. **The console.** With the developer tools open, reload Scene Studio, then a mood board.
    - **Console:** no red line naming `/api/dev-login` or `/api/events`. Before this release, every page logged a failed `/api/dev-login` (404), and every page that listens a failed `/api/events` (503), again on each reconnect.
    - **Network**, filtered for `dev-login`: no request at all. Filtered for `events`: one request answered **204**, and no retries after it.
    - Paste back any other red line you see, with the page it was on.

**Signed out**, on https://costumedesigner.live/about/innovations:
- With the library still empty, there is no corner, as before the deploy. Skip the rest of this list.
- Otherwise the corner opens with its opening line. Ask "What is a kurta?". The answer is quoted, with its source, and nothing says a model wrote it.

**Admin** (the client's sign-in), https://costumedesigner.live/admin:
- **Site ▸ Assistant** opens his six tabs: Chatbot, Add data, Menus and links, Page openings, Bot messages, Settings.
  - **Settings** shows "Show the assistant on the site" on.
  - **Add data**, with the library still empty, says "The assistant is on, but nothing in <project>, the project the chat corner answers from, is searchable yet, so members still see the help guide. Add data to <project>, or add the app’s help guides.", with the first project's name where `<project>` is.
  - **Now answer question 4.** If the answer is a) or b), make that one change here and nothing else.
- **Settings ▸ Feature flags**: **AI pictures from mood-board notes** is off, and **Natural voice for answers read aloud (OpenAI)** is off.
- **Site ▸ Live editing ▸ Shop** opens as the real Shop page, with its words outlined. Leave without saving.
- **Projects and characters**: open any production. Its characters are listed, each with the scene it first appears in, or `-`.
- **Consult us ▸ Design reviews**: the list opens. It is empty until someone sends a design for review.

**Director's approval**, only if question 8 named a demo production:
1. As the designer, on that production in Scene Studio, press **Send for approval** to the demo director. The page says "version 1".
2. As the designer, open that version and press **Download PDF**. A PDF file arrives, named for the production, the version and the day. It opens as A4 landscape pages with the breakdown on them. Note how long it took.
   - If the page says "The PDF could not be made. The page itself is unaffected: print it, or try again.", paste that back with the output of `pm2 logs costume-web --lines 300 --nostream | grep 'approval PDF'` (the log line names the cause, a missing font file for instance, and never the page address).
3. As the director (`director@costumeai.studio`), the version is under Needs you. **Download PDF** gives the same file. **Request changes** with no comment is refused. Type a comment and send it.
4. As the designer, the comment shows on the version.

**The short walk (T7.3):** open Scene Studio (its Scenes and Characters tabs), a project, a mood board and `/admin` signed in, then the same pages in a phone-width window (390 px). Note for each page: it opened, or what broke.

**The sign-in's paint time, again (T6.7's comparison).** On the Mac, from the release worktree: `pnpm --filter @costume/web perf:budget -- --dist .next-e2e --url https://costumedesigner.live`. Paste the `Sign-in LCP` line and its `median` line. Before the switch: `median 3468 ms, LCP element: p.signin__sub` (21 December, about 12:40 IST). It only reads the public sign-in page, three times.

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

### 10b · The natural voice, heard once: only with the owner's go-ahead

**It spends money on every answer read aloud, and while it is on it is on for every signed-in member of every studio** (question 5). There is no server-side smoke script for the voice; this step is done in the browser.

1. As the admin, /admin ▸ Settings ▸ Feature flags: switch **Natural voice for answers read aloud (OpenAI)** on.
2. As the designer, open a page that reads aloud: `/ask` with **Read answers aloud** ticked, the floating helper's 🔊, or the chat corner's Talk when the corner is the assistant. The line under it now says "Voice by OpenAI: an AI-generated voice, not a person. Answers read aloud are sent to OpenAI to be spoken."
3. Ask one short question and listen to the answer.
   - The natural voice reads it: that is the check.
   - If the browser's own voice reads it instead, the page says why in one line. Paste that line back. The API's own reason is in its log, never on the page: `pm2 logs costume-api --lines 300 --nostream | grep -E 'speech service'` (it names settings, never a key's value; any echo of the key is masked to its last four characters).
4. As the admin, /admin ▸ System ▸ AI usage: its **By feature** list (the last 30 days) has gained a `speech` row, with its requests and cost. The page shows it by that key, with no label of its own.
5. **Unless the owner says to keep it, switch it off again** in Feature flags. With it off, every page goes back to the browser's voice; nothing else changes.

### 11 · If anything is wrong: go back

The migrations stay. They only add, or widen a rule, apart from 0231. 0231 replaces one function with a working one that the old code calls the same way (`docs/deploy-16-dec-fashion-law.md` step 8). The old code ignores what it does not know, **except** for the ways the T6.9 rehearsal lists:

- Rehearsed on 21 December (T6.9 above): `Tests  9 failed | 3121 passed (3130)`. What the nine mean on live:
  - **Export everything fails** for every studio while the old code runs. Each law table refuses a reader who is not its owner.
  - So a **studio whose closing day comes** while the old code runs is closed without its export. The block below counts those studios.
  - `the-check-and-the-type-agree.test.ts` fails on `correct_heading`. On live that means only what the Edit scene line below says.
  - The count of sir's pages, now 26, and the old payments test's ended billing period: nothing on live.
- From reading the code, not rehearsed. While the old code runs:
  - the assistant's corner is gone, and members get the old helper back;
  - director's links do not open, and there is no Download PDF on a version;
  - generated board pictures are not listed, and the points a person changed before a picture are not shown;
  - a heading corrected with Edit scene shows as the parser read it. The old code reaches the correction as a kind of entry it does not know and passes it over (`not_implemented`, which its pages do not draw). Undone corrections are passed over as before;
  - answers are read in the browser's voice only; the old Feature flags page does not list the natural voice switch;
  - every page requests `/api/dev-login` again and `/v1/events` answers 503 again, so the console errors come back.
  - All of that data stays, and the new code shows it again when it returns.
- **Nobody may press Re-parse while the old code runs.** It would read with the older 0.6.2 reader, which cannot read a Word file: before #99, a Word file came out as "Fountain, 0 scenes" (`apps/api/src/script-source.ts`).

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
- **Costume assistant:** a chat corner on every page, for visitors too, that answers only by quoting what the client adds in /admin ▸ Site ▸ Assistant. It appears only once he has added material; until then members keep the old helper (question 4).
- **Talking to the assistant:** in Chrome, Edge or Safari a person can ask by voice and hear the answer read out. A note's pictures come with its answer, and the chat can be saved as a PDF.
- **Voices:** answers read aloud use the most natural voice the person's browser has. A more natural voice from OpenAI is ready behind a switch, off until the owner turns it on; it costs money per answer and the page says so when it is on.
- **Mood boards:** a "Generate images from my notes" button that turns the board's notes into pictures. It stays off until the owner switches it on, and each picture costs money.
- **Pictures, point by point:** before a picture is drawn (from a board's notes, or of a garment), its prompt is shown as a short list of points, and a person can change any point first.
- **Look studio:** each character's card lists its costume's garments, with a button to draw one, when AI pictures is on.
- **Picture buttons:** when a picture cannot be made, the page says why in plain words.
- **Word scripts:** a script typed in Word (.docx) can be uploaded. Old Word (.doc), RTF and password-locked files are refused with a reason.
- **Scripts already uploaded:** Scene Studio says each was read by an older version of the reader, shows what a fresh read would change, and offers a button. Nothing changes unless someone presses it.
- **Scene Studio:** the scenes run as a strip of frames with arrows; "+" adds a scene and "⇄" merges two; there is a "Find a scene or character" box; and Undo and Redo cover what the page wrote.
- **Scene Studio's Scenes screen:** the chosen scene opens beside the strip with its costume brief, scene intelligence and Look studio, and the page shows a budget overview and a list of checks for it.
- **Edit scene:** a person can correct a scene's inside/outside, location or time of day when the script reader got it wrong. The script itself is not changed: the correction is marked "corrected" with what the script said, and Undo takes it back.
- **Characters:** Scene Studio's Characters tab opens on a card for each speaking character, with a dot for every scene they speak in. The Costume workspace shows production numbers and one size line per character.
- **Director's approval:** the costume team can send the breakdown to the production's director as a numbered version. The director approves it or asks for changes with a comment. A director without an account gets a link, which the team copies and sends themselves, because the live site sends no email. Both can download the version as a PDF.
- **Page tops:** each page says its name once at the top, so the page's own content starts higher.
- **Speed:** pages draw their text sooner (the fonts now come from the site itself), and the chat corner loads after the page.
- **Phones:** page titles, long names, form fields and card grids no longer run off the screen, on many more pages.
- **Fixes:** a measurement specification is listed once, not once per upload. A costume linked to a scene can be saved again. A scene's analysis comes from its own upload.
- **Promo videos:** nothing changes on the site. The videos are made on a laptop, and posted only when someone runs the post command.
