# Feature parity: sir's HTML and the app

Audit of 4 December 2026, for the hand-over to sir on Sunday 6 December. **No code was changed for the audit itself.**

**Updated the same evening, after Step 2.** The rows for what was built since are marked done or partial. The test column now credits the specs that reach a page by clicking or by a mailed link; the first version missed those.

**Updated again on 5 December.** Design Mapping is built as his module of Scene Research, except its design map. Marketplace's Sell opens its form. The image workspace row was wrong: generating from the brief was already connected and tested; it needs the image service's settings on the live site.

## What was compared

**The app:** branch `web/sunday-handover`. That is `main` at `c9fca125` (PR #61), plus today's two cast-photo commits and the hand-over work since.

**The HTML.** Each feature below is a row, whether it comes from sir's HTML, from the app, or from both.

- **Sir's 4 December "CostumeAI Studio" file.** It carries:
  - his 30 November frame;
  - his 2 December Projects, Characters and Scene Studio app;
  - his 2 December Production Houses, Budget and Size Universe app;
  - his 3 December Scene Research.
- `design/uploads/preview36.html`.
- The first approved prototype, `design/CostumeAI Studio.dc.html`.

**How the columns were filled:**
- *Page*, *backend endpoint*, *DB tables* and *tests* come from a script that reads the code. It covers 236 pages, 299 web proxy routes, 881 API endpoints, 295 tables and 263 browser spec files.
- *Frontend*, *gap* and *size* come from reading each page against sir's file.

## How to read the table

**frontend**
- **done**: built as sir drew it, on real data.
- **partial**: built, but part of sir's latest design is missing.
- **mock**: the screen shows sample or placeholder data.
- **none**: not built in the app.

**backend endpoint:** the API routes the page's own code calls. "Reuses" means the feature is not built yet, but these routes would carry it.

**DB tables:** the tables named in those routes' handlers, with the most relevant first. This is a guide, not a full data map.

**tests**
- **e2e**: Playwright specs that open the page.
- **api**: API test files that call the endpoint.
- **unit**: Vitest files that import the page's own code.
- **e2e 0** in bold means no browser test opens the page.

**size**
- **S**: half a day or less.
- **M**: about a day.
- **L**: more than a day.

**100 features:** 91 done, 7 partial, 0 mock, 2 not built. 0 built features have no browser test that opens their page.

## Today's additions (4 December)

Built today on branch `web/cast-photos-and-posters` (not merged), and the new items in sir's 4 December Studio file.

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Cast photos in one go: a zip, a folder or photos, matched to characters by name | `/characters` | **done** | `PUT /v1/characters/:id/profile`, `POST /v1/files/confirm`, `POST /v1/files/presign` | `characters`, `org_files`, `character_profiles`, `audit_events` (+6) | e2e 16: cast-photos, characters (+14) · api 6: character-profiles, files (+4) · unit 1 | On a branch, not merged and not on the live site | S |
| Production poster on its card and at the head of its page | `/projects`, `/projects/[id]` | **done** | `PUT /v1/projects/:id/cover` | `projects` | e2e 20: cast-photos, teacher-projects (+18) · unit 2 | Done on 4 Dec as sir drew it: the poster is the page's cover with the type, status and title on it, and an 86 px band on the card. On the hand-over branch, not merged | S |
| Character card, portrait first (4 Dec) | `/characters` | **done** | `GET /v1/studio/characters`, `GET /v1/studio/characters/:id` | `characters`, `character_identity`, `character_measurements`, `character_performers` (+5) | e2e 16: teacher-characters, characters (+14) · api 1: studio-characters · unit 1 | Done on 4 Dec: his 4:3 photo across the top with the standing tag on it, or his initial on colour | S |
| Character card: phone and WhatsApp (4 Dec) | `/characters`, `/characters/[id]/identity` | **done** | `GET/PUT /v1/characters/:id/identity`, `GET /v1/studio/characters`, `GET /v1/studio/characters/:id` | `characters`, `character_identity`, `character_gallery`, `character_measurements` (+6) | e2e 18: teacher-characters, characters (+16) · api 2: character-tabs, studio-characters · unit 1 | Done on 4 Dec: the Identity tab's number, or his "No phone yet" (never a made-up one). WhatsApp only for a number with its country code | S |
| Design Mapping: idea map, design process, psychology (4 Dec, Design Studio and a Scene Research tab) | `/scene-research` | **done** | `PUT /v1/scene-research/design/anatomy`, `PUT /v1/scene-research/design/answers/:key`, `POST /v1/scene-research/design/answers/:key/draft` (+1) | `design_answers`, `design_anatomy`, `design_process`, `scenes` (+1) | e2e 2: teacher-scene-research, design-mapping · unit 2 | Built on 5 Dec as his module of Scene Research: process loop (ticks saved), seven questions (answers per scene; his draft fills only empty ones, from what the scene sheet says), film anatomy (segments rewritten per production), psychology, and the match table (each test scene from what is set, or the need said). Not built: his design map itself (rays, palettes, pictures and notes per character and scene); its tab says Coming soon Since built (9 Dec, PR #69): his design map itself, per character and per scene, its rays kept by id, and a reference picture on a ray (e2e: design-map). | M |
| Video Analysis: transcript, speakers, garments, a script (4 Dec, Content Studio; My Space's Video transcription links to it) | `/video-analysis`, `/transcription` | **partial** | `GET/POST /v1/video-analyses`, `GET/PUT/DELETE /v1/video-analyses/:id`, `POST /v1/video-analyses/:id/analyse` (+4) | `video_analyses`, `transcripts`, `transcript_lines`, `usage_events` | e2e 2: video-analysis, transcription · api 1: video-analyses · llm 1: video-analysis · db 1: constraints · unit 1 | Built on 9 Dec (0183): his six steps. Words, lines, length, pace, the speakers the labels name and the garment words are counted from the text; the analysis, a speaker estimate (beside the counts, never replacing them) and the script are a model's, labelled with the model and the day, on the AI budget and the spend ledger. Not built: garments seen on screen (no image input in packages/llm), and his "use the labelled transcript" rewrite (it would put a model's labels where the person's are) | L |
| Design customizations and styling: pick a product, customise it, save, ship or pin it, priced with GST (4 Dec, replaces 3D design & styling) | — | **none** | — | — | — | Not built. The menu item opens today's styling page. Needs a product catalogue with real prices, fabrics and work charges (from sir), saved designs, and GST worked out on the server | L |
| Pinterest mood board v3: boards, then plan a look, then generated images (4 Dec) | `/designer/moodboards` | **done** | `GET /v1/image-generations`, `PATCH /v1/moodboards/:id`, `POST /v1/moodboards/:id/images` (+21) | `moodboards`, `moodboard_images`, `moodboard_image_annotations`, `moodboard_image_edits` (+9) | e2e 3: designer-create, made-to-measure-board (+1) · api 12: character-tabs, design-requests (+10) | Boards, Pinterest import and image generation exist. His three-step flow (plan sheet, prompt, images) and "write on the sheet, get a prompt" are new Since built (11 Dec, PR #75): the plan sheet is kept per board, its prompt is built from the sheet, and a generated picture is saved to the board once (e2e: pinterest-board). | M |
| Movie Merchandise as four tabs: Shop designs, My selected, My library, Plan (4 Dec) | `/merchandise`, `/merchandise/designs`, `/merchandise/selected` | **partial** | `GET/POST /v1/merchandise/picks`, `DELETE /v1/merchandise/picks/:designId` | `merch_picks`, `merchandise_designs` | e2e 10: merchandise-selected, merchandise (+8) · api 1: merchandise-picks | Done on 4 Dec: his four tabs; My selected is a real per-person list of picks. Shop designs says Coming soon until sir's product catalogue exists | M |
| Plan a collection for movie: looks, characters, cost and progress for one film (4 Dec, My Space) | `/collection-plan` | **done** | `PATCH/DELETE /v1/collection-looks/:id`, `POST /v1/projects/:id/collection-looks`, `GET/PUT /v1/projects/:id/collection-plan` | `collection_looks`, `projects`, `collection_plans` | e2e 1: collection-plan · api 1: collection-plans · unit 1 | Done on 4 Dec: his page on rows (0160); totals worked out by the server; no budget reads "—", never ₹0 | M |
| Notepad: dictate or write, tag studio items, live preview, bullets or a document back (4 Dec, top bar) | `/notes` | **partial** | `GET/POST /v1/notes`, `GET/PATCH/DELETE /v1/notes/:id`, `GET /v1/notes/taggable` | `notepad_notes`, `characters`, `projects`, `moodboards` (+1) | e2e 1: teacher-consult-notes · api 1: notes · unit 1 | Done on 4 Dec: his composer, studio tags, dictation, live preview, cards and side document; bullets, checklist or document worked out from the words by rules. 12 Dec: Attach a file (0201, `POST/DELETE /v1/notes/:id/files`), at most ten, the author's own uploads. Not built: his Table and Summary (they need a model) | M |
| Menu as sir drew it on 4 Dec: Movie Merchandise renamed, new items, Projects first | `/studio/[group]` | **done** | `GET /v1/nav-counts` | `characters`, `moodboards`, `production_houses`, `projects` (+3) | e2e 4: content-studio-menu, studio-frame (+2) · api 3: control-room, nav (+1) | Done on 4 Dec. His unbuilt Shop designs says Coming soon by name; Design Mapping opens its module since 5 Dec, Video Analysis its page since 9 Dec | S |
| Library pages: heading and caption move up into the top bar (4 Dec) | `/designer/closet`, `/designer/brands`, `/designer/shops` (+1) | **partial** | — | — | e2e 4: designer-home, image-workspace (+2) | Layout change only; not applied (our library pages are a different frame from his panels) | S |
| Sir's frame, his 2 Dec pages, every Coming soon item and Scene Research (PR #61, merged 4 Dec 04:02) | `/studio/[group]` | **done** | — | — | e2e 4: studio-frame, content-studio-menu (+2) | On main, not on the live site: needs migrations 0145 to 0159 and a deploy | M |

## Sign-in, roles and the frame

What every page stands on.

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Sign in and sign out | `/sign-in` | **done** | `POST /v1/auth/login`, `POST /v1/auth/logout`, `POST /v1/auth/refresh` | `assignments`, `characters`, `invitations`, `moodboards` (+3) | e2e 6: sign-in, accessibility (+4) · api 6: accounts, admin-console (+4) | Live site still runs the open demo access; deploying main makes it ask for a sign-in (demo logins exist there) | S |
| Register by role (Register button, role chooser) | `/sign-up/[persona]`, `/roles` | **done** | `POST /v1/auth/signup`, `GET /v1/roles` | `characters`, `projects`, `assignments`, `invitations` (+3) | e2e 1: roles · api 5: accounts, admin-console (+3) | None found | S |
| Email verification | `/verify` | **done** | `POST /v1/auth/verify`, `POST /v1/auth/verify/resend` | `assignments`, `characters`, `invitations`, `moodboards` (+3) | e2e 1: accounts · api 2: accounts, ways-in | Mail goes out only once SMTP is set on the server | S |
| Forgot and reset password | `/forgot`, `/reset/[token]` | **done** | `POST /v1/auth/forgot`, `POST /v1/auth/password`, `POST /v1/auth/reset` | `assignments`, `characters`, `invitations`, `moodboards` (+3) | e2e 1: accounts · api 3: accounts, security-pass (+1) | Mail goes out only once SMTP is set on the server. The whole journey in a browser was added on 4 Dec (accounts spec) | S |
| Invite people to a studio or production | `/invite/[token]`, `/projects/[id]/team` | **done** | `GET /v1/invitations/:token`, `POST /v1/invitations/:token/accept`, `POST /v1/projects/:id/invitations` (+1) | `invitations`, `projects`, `characters` | e2e 5: production-records, buttons-wrap-on-a-phone (+3) · api 3: accounts, control-room (+1) | Mail as above | S |
| Roles and permissions: owner, admin, designer, tailor, cast, crew, director, student, production house | `/roles`, `/settings`, `/home` | **done** | `GET /v1/me`, `GET /v1/org/members` | `assignments`, `attribute_vocabulary`, `characters`, `costumes` (+12) | e2e 14: admin-console, designer-create (+12) · api 7: accounts, admin-console (+5) | Row-level security in the database; each role has its own home | S |
| Demo sign-ins for every role | — | **done** | — | — | e2e 2: roles, studio-roles | `scripts/demo-roles.mts` is in main; the eight logins already exist on the live site | S |
| Search across the studio (top bar) | — | **done** | `GET /v1/search` | `characters`, `projects`, `scenes`, `scripts` (+1) | e2e 5: command-palette, palette-search (+3) · api 4: archived-in-lists, search (+2) | None found | S |
| Filters on lists | `/characters`, `/shop`, `/marketplace` (+1) | **partial** | `GET /v1/budget/workspaces`, `GET/PUT /v1/characters/:id/profile`, `POST /v1/lead-applications/:id/status` (+11) | `leads`, `characters`, `projects`, `vendors` (+19) | e2e 24: characters, gigs (+22) · api 17: accounts, admin-console (+15) · unit 1 | Lists filter on their own pages. The menu's Fabrics and Embroidery & zari open the Shop on that kind (4 Dec), and Marketplace's Sell opens its listing form (5 Dec). His other Shop kinds are not kinds of workshop yet, and a listing is not marked for sale or rent, so Rent opens the same page as Browse | S |
| Studio hubs with real counts (no sample figures) | `/studio/[group]` | **done** | `GET /v1/nav-counts` | `characters`, `moodboards`, `production_houses`, `projects` (+3) | e2e 4: studio-frame, chrome (+2) · api 3: control-room, nav (+1) | None found | S |
| Home and dashboard | `/home`, `/dashboard` | **done** | `GET /v1/dashboard/tiles`, `GET /v1/me` | `projects`, `scenes`, `scripts`, `vendors` (+1) | e2e 14: dashboard, home-guest-tiles (+12) · api 7: accounts, admin-console (+5) | None found | S |
| Notifications: the bell, and which ones are emailed | `/account/notifications` | **done** | `GET /v1/notifications`, `POST /v1/notifications/look-note`, `GET/PUT /v1/notifications/prefs` (+2) | `notifications`, `notification_prefs`, `project_members`, `projects` | e2e 1: messages-reach · api 1: messaging | None found | S |
| Costume AI helper (chat) | `/ask` | **done** | `POST /v1/ask` | `characters` | e2e 1: ai-helper · api 2: ask, feature-switches | Needs a model key on the server | S |
| Customer care and training videos | `/care` | **done** | `GET /v1/care`, `POST /v1/care/calls`, `GET /v1/care/calls/mine` (+4) | `messages`, `training_videos`, `care_messages`, `call_requests` (+2) | e2e 4: admin-care, care (+2) · api 5: care, consult (+3) | Contacts come from platform settings | S |
| Plans and payments: Razorpay subscriptions, GST invoices | `/plans`, `/account/billing` | **done** | `POST /v1/billing/cancel`, `POST /v1/billing/change`, `POST /v1/billing/checkout` (+8) | `invoices`, `billing_profiles`, `subscriptions`, `org_files` (+8) | e2e 2: plans-billing, plans-care · api 5: admin-console, billing-forms (+3) | Payments run only once Razorpay keys are on the server; until then each button says why not | M |
| Emails: queued, sent by a worker over SMTP, status shown on screen | — | **done** | `GET /v1/mail/:id/status` | `mail_outbox` | e2e 1: accounts · api 2: guest-care, mail | Needs SMTP settings on the server; without them mail stays queued and screens say "Not sent" | S |
| Uploads: straight to storage, type and size checked | — | **done** | `DELETE /v1/files/:id`, `GET /v1/files/:id/url`, `POST /v1/files/confirm` (+1) | `org_files`, `audit_events`, `characters`, `costumes` (+5) | e2e 2: cast-photos, moodboards-studio · api 8: files, image-generations (+6) | Pictures 25 MB, documents 20 MB, video 500 MB, audio 100 MB | S |
| Account, studio settings, notification choices | `/account`, `/settings` | **done** | `GET /v1/me`, `GET/PUT /v1/me/preferences/:key`, `GET /v1/settings` (+1) | `user_preferences`, `characters`, `projects`, `scripts` | e2e 7: accounts, settings (+5) · api 10: accounts, admin-console (+8) | None found | S |
| Admin console: studios, people, plans, features, announcements, AI budgets, health, audit, backups, care, training | `/admin`, `/admin/orgs`, `/admin/people` | **done** | `GET /v1/admin/ai-budgets`, `PUT /v1/admin/ai-budgets/:orgId`, `GET/PUT/DELETE /v1/admin/announcement` (+37) | `call_requests`, `care_messages`, `health_incidents`, `moderation_reports` (+63) | e2e 2: admin-console, admin-plans · api 9: admin-console, admin-plans (+7) | None found | S |
| About us: home, innovations, who we are, team, vision, services, FAQ, contact | `/about`, `/about/innovations`, `/about/us` | **done** | `POST /v1/care/messages` | `care_messages`, `messages` | e2e 1: teacher-about · api 3: care, guest-care (+1) | His About charts are labelled illustrative, so they are not drawn | S |
| Legal pages: terms, privacy, consent, compliance, security | `/legal/[doc]` | **done** | `GET /v1/legal/:doc` | `characters`, `scripts` | e2e 1: admin-plans · api 1: admin-plans | Wording should be checked by sir | S |

## Consult us (top menu)

The Consultants drop-down: five services, each with an enquiry form.

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Five services: design a movie project, manufacture movie merchandise, prepare multiple scripts, implement AI services, ask us more | `/consult`, `/consult/[service]` | **done** | `GET /v1/consult/services` | `consult_requests`, `call_requests`, `care_messages`, `characters` (+25) | e2e 1: teacher-consult-notes · api 1: consult | The service wording is ours; sir's points for each service are still to come | S |
| Enquiry form: checked fields, 10 a day, email to the team and a copy to the sender | `/consult/[service]` | **done** | `POST /v1/consult/requests` | `consult_requests`, `characters`, `content_types` | e2e 1: teacher-consult-notes · api 1: consult | Emails need SMTP on the server | S |
| My enquiries | `/consult` | **done** | `GET /v1/consult/requests/mine` | `consult_requests` | e2e 1: teacher-consult-notes · api 1: consult | None found | S |
| The team's enquiry queue | `/admin/care` | **done** | `GET /v1/admin/consult-queue` | `consult_requests`, `call_requests`, `care_messages`, `characters` (+25) | e2e 1: teacher-consult-notes · api 1: consult | None found | S |
| Book a call (adds 15 minutes, decided once) | `/care` | **done** | `POST /v1/care/calls`, `GET /v1/care/calls/mine` | `call_requests`, `messages` | e2e 4: admin-care, care (+2) · api 4: care, consult (+2) | None found | S |

## My Library (top menu)

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Library: every saved thing, in folders | `/library` | **done** | `GET/POST /v1/brands`, `GET /v1/care/training-videos`, `GET/POST /v1/closet` (+4) | `brands`, `research_notes`, `saved_articles`, `shop_bookmarks` (+4) | e2e 5: library, admin-care (+3) · api 4: designer-home, guest-care (+2) | None found | S |
| Closet: reference pieces with a photo or drawing | `/designer/closet` | **done** | `GET/POST /v1/closet` | `library_items` | e2e 1: designer-home · api 1: designer-home | None found | S |
| Brands you follow | `/designer/brands` | **done** | `GET /v1/brand-productions`, `GET/POST /v1/brands`, `PATCH/DELETE /v1/brands/:id` (+2) | `brands`, `brand_productions`, `projects` | e2e 1: designer-home · api 1: designer-home | None found | S |
| E-Commerce: saved shop links | `/designer/shops` | **done** | `GET/POST /v1/brands`, `GET/PUT /v1/knowledge/:collection`, `GET /v1/knowledge/starter-terms` (+2) | `glossary_terms`, `saved_articles`, `brands`, `shop_bookmarks` (+28) | e2e 1: designer-home · api 3: designer-home, knowledge (+1) | None found | S |
| Articles and knowledge, glossary | `/designer/articles` | **done** | `GET/PUT /v1/knowledge/:collection`, `GET /v1/knowledge/starter-terms` | `glossary_terms`, `project_terms`, `characters`, `org_files` (+26) | e2e 4: designer-home, knowledge (+2) · api 2: knowledge, research | None found | S |

## Design Studio

Top menu and side menu.

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Tech pack creator: the tech pack form (designs, specification, assign, priority, send or save as draft) and print | `/designer/tech-packs`, `/designer/tech-packs/[id]/print` | **done** | `GET/POST /v1/projects/:id/tech-packs`, `GET/PATCH/DELETE /v1/tech-packs/:id`, `POST /v1/tech-packs/:id/items` (+1) | `tech_packs`, `projects`, `tech_pack_items`, `library_items` (+19) | e2e 1: designer-create · api 1: designer-create | None found | S |
| Made to measure: client board, seven steps | `/designer/made-to-measure` | **done** | `GET /v1/made-to-measure`, `PUT /v1/made-to-measure/:clientId`, `GET/POST /v1/made-to-measure/:clientId/refs` (+5) | `made_to_measure_refs`, `reference_boards`, `library_items`, `m2m_pin_orders` (+23) | e2e 2: made-to-measure-board, design-studio-at-320 · api 2: m2m-pin-order, made-to-measure | None found | S |
| Measurements library | `/designer/measurements`, `/designer/measurements/sheet` | **done** | `GET /v1/measurement-library`, `PUT /v1/measurement-library/:kind/:id/profile`, `GET/POST /v1/measurement-library/:kind/:id/sets` (+5) | `measurement_sets`, `personal_clients`, `character_measurements`, `measurement_library_settings` (+23) | e2e 4: designer-create, design-studio-at-320 (+2) · api 2: designer-create, measurement-library | None found | S |
| Pinterest mood board (today's version) | `/designer/moodboards` | **done** | `PATCH /v1/moodboards/:id`, `POST /v1/moodboards/:id/images`, `PATCH/DELETE /v1/moodboards/:id/images/:imageId` (+20) | `moodboards`, `moodboard_images`, `moodboard_image_annotations`, `moodboard_image_edits` (+7) | e2e 3: designer-create, made-to-measure-board (+1) · api 11: character-tabs, design-requests (+9) | Sir's v3 flow is a separate row above | S |
| Mood board: boards you made | `/moodboards` | **done** | `PATCH /v1/moodboards/:id`, `POST /v1/moodboards/:id/images`, `PATCH/DELETE /v1/moodboards/:id/images/:imageId` (+15) | `moodboards`, `moodboard_images`, `moodboard_image_annotations`, `moodboard_image_edits` (+7) | e2e 12: moodboards, moodboards-pinterest (+10) · api 11: character-tabs, design-requests (+9) | None found | S |
| 3D design and styling: try-on on a front, side and back figure | `/designer/styling` | **done** | `GET/POST /v1/styling` | `library_items` | e2e 4: designer-create, design-studio-at-320 (+2) · api 1: designer-create | A 2D figure, not 3D. Sir's 4 Dec menu replaces it with Design customizations | S |
| My Canvas: every script as a card with a logline | `/content-studio`, `/content-studio/[scriptId]` | **done** | `GET /v1/content-studio/scripts` | `content_types`, `scripts`, `projects`, `script_loglines` | e2e 3: canvas-reader-long-script, script-pages (+1) · api 1: sections | None found | S |
| Components encyclopedia: ten subjects with real pictures | `/components`, `/components/[subject]` | **done** | `PATCH/DELETE /v1/component-pictures/:id`, `GET /v1/component-pictures/:id/file`, `GET/PUT /v1/component-saves` (+5) | `component_saves`, `component_pictures`, `moodboards`, `characters` (+15) | e2e 1: teacher-components · api 1: component-references | Sir's 4 Dec tiles use his sample product photos; ours show only real pictures | S |
| Embroidery studio | `/embroidery` | **done** | `GET/POST /v1/characters/:id/costumes`, `GET/PATCH/DELETE /v1/costumes/:id`, `GET /v1/projects/:id/characters` (+1) | `costumes`, `characters`, `projects`, `scene_characters` (+2) | e2e 10: embroidery-studio, embroidery-deep-link (+8) · api 26: analysis-summary-survives-reparse, breakdown-export (+24) | None found | S |
| Image workspace: a reference with markers and a written brief | `/image-workspace` | **done** | `POST /v1/image-briefs/:id/generate` | `image_brief_markers`, `image_briefs`, `image_generations`, `characters` (+1) | e2e 5: image-workspace, image-workspace-stock (+3) · api 2: image-generations, plans-limits | Corrected 5 Dec: generating from the brief IS connected (image-workspace.spec generates with the fake provider). On the live site it needs the image service's settings (IMAGE_PROVIDER, IMAGE_API_KEY) | S |
| Design requests | `/design-requests`, `/design-requests/[id]` | **done** | `GET/PATCH /v1/design-requests/:id`, `POST /v1/design-requests/:id/generate`, `GET /v1/design-requests/concepts/:id` (+1) | `design_requests`, `projects`, `design_request_concepts`, `design_request_annotations` (+7) | e2e 3: moodboards, reachability (+1) · api 2: design-requests, merchandise | None found | S |

## Movie Merchandise (today's version)

Sir's 4 Dec tabs are a row in the first table.

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Collections, products, designs, bundles | `/merchandise`, `/merchandise/[collectionId]`, `/merchandise/[collectionId]/products/[productId]` (+1) | **done** | `GET/PATCH/DELETE /v1/merchandise/bundles/:id`, `POST /v1/merchandise/bundles/:id/items`, `DELETE /v1/merchandise/bundles/:id/items/:productId` (+10) | `merchandise_designs`, `merchandise_products`, `merchandise_bundle_items`, `merchandise_bundles` (+6) | e2e 10: merchandise-bundles, merchandise (+8) · api 4: design-requests, merchandise-picks (+2) | None found | S |
| Upload artwork; production details per design | `/merchandise/designs` | **done** | `GET/PUT /v1/kept/:collection`, `GET/PUT /v1/kept/:collection/:ownerId`, `GET/PATCH/DELETE /v1/merchandise/designs/:id` | `merchandise_designs`, `merchandise_bundle_items`, `merchandise_bundles`, `merchandise_collections` (+7) | e2e 5: merchandise, merchandise-quality (+3) · api 2: merchandise, operations-people | None found | S |
| Production's merchandise plan and print | `/projects/[id]/merch`, `/projects/[id]/merch/print` | **done** | `GET/PUT /v1/projects/:id/records/:collection` | `projects`, `scenes` | e2e 2: merch-production, project-profile · api 2: messaging, production-records | None found | S |

## Freelance gigs, Marketplace, Community, Shop, Send proposal (top menu)

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Freelance gigs: find work, post a requirement, my gigs, leads | `/gigs`, `/gigs/[id]` | **done** | `POST /v1/lead-applications/:id/status`, `POST /v1/leads`, `POST /v1/leads/:id/publish` (+5) | `leads`, `lead_applications`, `public_leads`, `hire_requests` (+7) | e2e 5: freelancer-hired, gigs (+3) · api 5: admin-console, archived-in-lists (+3) | None found | S |
| Hire talent, offer your services (freelancer portfolios) | `/graphic-designers`, `/graphic-designers/[id]` | **done** | `GET /v1/hire-requests`, `GET /v1/public-profiles`, `POST /v1/public-profiles/:publicId/hire` (+7) | `talent_profiles`, `reviews`, `talent_jobs`, `hire_requests` (+10) | e2e 7: community-help-hire, community-portfolios (+5) · api 3: messaging, public-boards (+1) | None found | S |
| Marketplace: browse, sell, rent, item page, inbox | `/marketplace`, `/marketplace/[id]`, `/marketplace/inbox` | **done** | `PATCH /v1/market/enquiries/:id`, `GET /v1/market/inbox`, `GET/POST /v1/market/listings` (+8) | `market_listings`, `market_enquiries`, `listing_enquiries`, `market_saves` (+13) | e2e 2: shared-boards, talent-market · api 2: public-boards, talent-market | No online payment by design. Browse, Sell and Rent menu items open the same page | S |
| Discussion room | `/discussion` | **done** | `PATCH/DELETE /v1/discussion/groups/:id`, `GET/POST /v1/discussion/groups/:id/messages`, `POST /v1/discussion/groups/:id/read` (+4) | `discussion_groups`, `messages`, `discussion_messages`, `discussion_reads` (+9) | e2e 3: discussion-room, discussion-room-design (+1) · api 1: messaging | None found | S |
| Community: shared mood boards, designer directory | `/graphic-designers` | **done** | `GET /v1/community`, `GET/POST /v1/community/groups`, `POST/DELETE /v1/community/groups/:id/join` (+15) | `portfolio_works`, `freelancer_portfolios`, `portfolio_requests`, `portfolio_saves` (+22) | e2e 4: shared-boards, community-help-hire (+2) · api 2: community, students | "Moodboards (boards shared by others)" opens the community page, not a boards view | S |
| Shop: catalogue pieces of network workshops, a cart that goes out as purchase orders | `/shop` | **done** | `GET/POST /v1/projects/:id/purchase-orders`, `GET/POST /v1/shop-bookmarks`, `PATCH/DELETE /v1/shop-bookmarks/:id` (+21) | `vendors`, `shop_bookmarks`, `projects`, `tailor_requests` (+23) | e2e 2: shop, shared-boards · api 9: designer-create, designer-home (+7) | Seven category items open the same unfiltered page. Pieces show only if workshops list them | S |
| Send proposal: prepare from a template, sent, drafts, print | `/designer/proposal`, `/projects/[id]/proposal`, `/projects/[id]/proposal/print` | **done** | `GET /v1/projects/:id/proposal-figures`, `POST /v1/projects/:id/proposal/send`, `GET /v1/proposals/picker` | `projects`, `proposals`, `costumes`, `production_houses` (+9) | e2e 5: project-proposal, proposal-figures (+3) · api 4: control-room, messaging (+2) | None found | S |

## My Space (side menu)

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Projects: grid, new project wizard (seven steps), full setup | `/projects`, `/projects/new`, `/projects/new/setup` | **done** | `GET/POST /v1/projects`, `POST /v1/projects/:id/${verb}`, `GET /v1/projects/:id/activity` (+41) | `projects`, `characters`, `scenes`, `costumes` (+51) | e2e 15: teacher-projects, project-profile (+13) · api 54: accounts, activity (+52) | None found | S |
| A project's page: brief, cast, team, locations, songs, brands, glossary, house, vendors, tailors, looks, budget, activity | `/projects/[id]`, `/projects/[id]/brief`, `/projects/[id]/team` (+1) | **done** | `GET /v1/projects/:id/activity`, `GET/PUT /v1/projects/:id/records/:collection`, `PATCH /v1/projects/:id/status` | `projects`, `scenes` | e2e 12: teacher-projects, activity-feed (+10) · api 3: messaging, production-records (+1) · unit 2 | None found | S |
| Designer House: team, projects and alerts | `/designer`, `/designer/hierarchy` | **done** | `GET /v1/designer-house/hierarchy`, `GET /v1/designer/overview` | `projects`, `reviews`, `characters`, `costumes` (+5) | e2e 22: designer-house-projects, designer-hierarchy-workspace (+20) · api 2: designer-home, designer-house | None found | S |
| Scene Studio: script upload, scene cards, character view, flow, printed breakdown | `/scene`, `/scene/character`, `/scene/flow` (+1) | **done** | `GET/POST /v1/projects/:id/scripts`, `GET/DELETE /v1/scripts/:id`, `GET/POST /v1/scripts/:id/analyse` (+33) | `scripts`, `scenes`, `costume_looks`, `costume_images` (+23) | e2e 68: scene-studio-in-flow, breakdown-print (+66) · api 23: analysis-summary-survives-reparse, breakdown-export (+21) | None found | S |
| Characters: list across productions | `/characters` | **done** | `GET /v1/budget/workspaces`, `GET /v1/studio/characters`, `GET /v1/studio/characters/:id` | `characters`, `costumes`, `projects`, `character_identity` (+7) | e2e 16: characters, teacher-characters (+14) · api 2: budget-workspace, studio-characters · unit 1 | Card changes from 4 Dec are rows in the first table | S |
| A character's eight tabs: identity, measurements, palettes, mood board, hair and makeup, gallery, co-stars, spec print | `/characters/[id]`, `/characters/[id]/identity`, `/characters/[id]/measurements` (+1) | **done** | `PATCH/DELETE /v1/character-gallery/:id`, `POST /v1/character-gallery/:id/profile-photo`, `PATCH/DELETE /v1/character-looks/:id` (+3) | `character_gallery`, `character_palettes`, `character_looks`, `characters` (+9) | e2e 19: character-looks-hair-pairing, characters (+17) · api 2: character-profiles, character-tabs · unit 1 | None found | S |
| Tailor requests | `/tailor-requests`, `/tailor-requests/[id]` | **done** | `GET/POST /v1/projects/:id/tailor-requests`, `GET /v1/tailor-requests`, `GET/PATCH /v1/tailor-requests/:id` (+2) | `tailor_requests`, `projects`, `messages`, `tailor_request_files` (+7) | e2e 12: tailor-board, tailor-deadlines (+10) · api 3: tailor-desk, tailor-measurements (+1) | None found | S |
| Video transcription and audio transcriptions | `/transcription`, `/transcription/audio`, `/transcription/print` | **done** | `POST /v1/transcripts/:id/transcribe`, `GET /v1/transcripts/:id/transcription` | `transcription_jobs`, `transcripts`, `transcript_lines`, `transcript_videos` | e2e 2: transcription, write-scenes-and-audio · api 1: transcription | Automatic transcription needs ffmpeg and a model key on the server; the live site has no ffmpeg | S |
| Sizes and measurements, analytics, families, specifications | `/measurements`, `/measurements/analytics`, `/measurements/families` (+1) | **done** | `GET/PATCH/DELETE /v1/measurement-specifications/:id`, `PUT/DELETE /v1/measurement-specifications/:id/calibrations/:view`, `PUT /v1/measurement-specifications/:id/curves/:curveKey` (+13) | `measurement_specifications`, `specification_references`, `specification_garments`, `specification_poms` (+20) | e2e 32: body-measurements, body-photo-follows-measurements (+30) · api 5: body-fitting, measurement-spec-scene-survives-reparse (+3) | None found | S |
| Size Universe: size charts and knowledge base | `/size-universe`, `/size-universe/print` | **done** | `GET /v1/size-universe/cast`, `GET/PUT /v1/size-universe/chart`, `POST /v1/size-universe/chart/start` (+2) | `size_universe_values`, `size_universe_charts`, `characters`, `character_measurements` (+1) | e2e 2: size-universe, teacher-houses-budget-size · api 2: size-universe-charts, size-universe | Charts start empty until typed (his figures were invented per country) | S |
| Budgeting: sir's budget page, overview, plan, actuals, report, vouchers | `/budget`, `/budget/overview`, `/budget/plan` (+2) | **done** | `POST /v1/budget-garments`, `PATCH/DELETE /v1/budget-garments/:garment`, `GET /v1/budget/overview` (+4) | `scripts`, `budget_garments`, `projects`, `budget_plans` (+7) | e2e 4: budget-overview, budget-plan (+2) · api 2: budget-overview, budget-workspace | None found | S |
| Schedules: fittings, shoot days, meetings | `/schedules` | **done** | `GET /v1/schedule`, `POST /v1/schedule/events`, `PATCH/DELETE /v1/schedule/events/:id` (+2) | `schedule_events`, `schedule_event_costumes`, `schedule_event_scenes`, `scenes` (+11) | e2e 1: teacher-schedules · api 1: schedules | Sir has not drawn this page; drawn in his 2 Dec look | S |
| Call sheets | `/call-sheets`, `/call-sheets/[id]`, `/call-sheets/[id]/print` | **done** | `GET /v1/call-sheets`, `GET/PUT /v1/call-sheets/:eventId`, `POST /v1/call-sheets/:eventId/send` | `call_sheets`, `call_sheet_sends`, `call_sheet_calls`, `scenes` (+11) | e2e 1: teacher-schedules · api 1: schedules | Sir has not drawn this page | S |
| Inventory | `/designer/inventory` | **done** | `GET/POST /v1/inventory`, `PATCH/DELETE /v1/inventory/:id`, `POST /v1/inventory/:id/dispatch` (+1) | `inventory_items`, `vendors`, `characters`, `couriers` (+11) | e2e 3: designer-operations, preview36-operations (+1) · api 2: tailor-network-2, tailor-requests | None found | S |

## Content Studio (side menu)

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Content types | `/content` | **done** | `GET /v1/content-types`, `GET /v1/content-types/counts` | `content_types`, `projects` | e2e 5: content-type-tiles, every-production-listed (+3) · api 2: production-houses, sections | Types not switched on show as cards without a count | S |
| Scene Research: frameworks, brain map, scene analysis, garment strategy, concept map, library | `/scene-research` | **done** | `GET /v1/scene-research`, `PUT /v1/scene-research/characters/:id`, `PUT /v1/scene-research/costumes/:id` (+7) | `scenes`, `characters`, `design_answers`, `costumes` (+10) | e2e 2: teacher-scene-research, design-mapping · unit 2 | Web search needs a search key on the server. Sir's 4 Dec adds two tabs (rows in the first table) | S |
| Scene analysis | `/scene` | **done** | `GET/DELETE /v1/scripts/:id`, `GET/POST /v1/scripts/:id/analyse`, `GET /v1/scripts/:id/analyse/estimate` (+32) | `scripts`, `scenes`, `costume_looks`, `costume_images` (+23) | e2e 68: scene-costume-sheet, scene-studio (+66) · api 20: analysis-summary-survives-reparse, breakdown-export (+18) | None found | S |
| Write your own scenes, send to Scene Studio | `/write-scenes`, `/write-scenes/[id]` | **done** | `GET/POST /v1/projects/:id/written-scenes`, `GET /v1/projects/:id/written-scenes/fountain`, `PUT /v1/projects/:id/written-scenes/order` (+2) | `scenes`, `projects`, `written_scenes`, `written_scene_elements` (+3) | e2e 1: write-scenes-and-audio · api 1: written-scenes | None found | S |
| Costume AI Research (documents, tags, YouTube, web) | `/research`, `/designer/research` | **done** | `GET/POST /v1/research-notes`, `PATCH/DELETE /v1/research-notes/:id`, `POST /v1/research/answer` (+8) | `research_documents`, `research_notes`, `research_tags`, `research_document_passages` (+5) | e2e 6: designer-home, research (+4) · api 4: designer-home, research-box (+2) | Needs model and search keys on the server | S |

## Operations (side menu)

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Billing: expenses, orders, sales, statements, upload, vouchers, prints | `/designer/billing`, `/designer/billing/expenses`, `/designer/billing/orders` (+2) | **done** | `GET/POST /v1/cash-expenses`, `DELETE /v1/cash-expenses/:id`, `GET/POST /v1/cash-vouchers` (+10) | `purchase_orders`, `sales_bills`, `purchase_order_lines`, `sales_bill_lines` (+21) | e2e 6: billing-forms, billing-preview (+4) · api 4: billing-forms, billing (+2) | None found | S |
| Courier partners: shipments and tracking through Shiprocket | `/designer/couriers` | **done** | `GET/POST /v1/couriers`, `PATCH/DELETE /v1/couriers/:id`, `GET /v1/shipments` (+8) | `shipments`, `couriers`, `shiprocket_bookings`, `shiprocket_connections` (+5) | e2e 4: courier-shiprocket, designer-operations (+2) · api 3: billing, shiprocket (+1) | Live tracking needs a Shiprocket account on the server | S |
| Patterns | `/designer/patterns` | **done** | `GET/POST /v1/patterns`, `DELETE /v1/patterns/:id`, `GET /v1/patterns/:id/file` | `patterns`, `characters`, `vendors`, `library_items` (+2) | e2e 3: designer-operations, preview36-operations (+1) · api 2: tailor-network-2, tailor-requests | None found | S |
| Reports library: every printable document with a real count | `/reports` | **done** | `POST /v1/reports`, `GET /v1/reports/counts` | `projects`, `characters`, `costumes`, `hire_requests` (+17) | e2e 4: reports-unread, preview36-operations (+2) · api 3: admin-console, public-boards (+1) | None found | S |

## Resources (side menu)

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Production house directory | `/houses`, `/houses/[id]` | **done** | `GET/POST /v1/production-houses`, `PATCH/DELETE /v1/production-houses/:id`, `PUT /v1/production-houses/:id/directory` (+4) | `production_houses`, `projects`, `characters`, `scripts` (+4) | e2e 5: production-houses, teacher-houses-budget-size (+3) · api 3: house-directory, production-houses (+1) | None found | S |
| Tailor network | `/vendors`, `/vendors/[id]` | **done** | `GET/POST /v1/vendors`, `PATCH/DELETE /v1/vendors/:id`, `GET/POST /v1/vendors/:id/access-links` (+27) | `vendors`, `reviews`, `tailor_budget_lines`, `messages` (+31) | e2e 16: tailor-network, tailor-compare (+14) · api 9: billing, dependents (+7) | None found | S |
| Clients | `/designer/clients` | **done** | `GET /v1/brand-productions`, `GET/POST /v1/brands`, `PATCH/DELETE /v1/brands/:id` (+7) | `brands`, `projects`, `research_notes`, `production_houses` (+6) | e2e 3: designer-home, every-production-listed (+1) · api 15: activity, admin-console (+13) | None found | S |
| Vendors (with CSV import) | `/designer/vendors` | **done** | `POST /v1/imports/:collection`, `GET /v1/vendors`, `GET /v1/vendors/:id/access-links` (+16) | `vendors`, `tailor_requests`, `vendor_tags`, `budget_plans` (+21) | e2e 2: designer-operations, preview36-resources · api 12: designer-create, imports (+10) | None found | S |

## Other people's views (in the app, not in sir's menu)

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Tailor's workshop desk: orders, requests, costing, gallery, notes, proposals, services, team, vendors | `/tailor`, `/tailor/orders`, `/tailor/costing` (+1) | **done** | `GET /v1/tailor-request-files/:id`, `GET /v1/tailor-requests`, `GET/PATCH /v1/tailor-requests/:id` (+33) | `tailor_requests`, `proposals`, `messages`, `vendor_notes` (+39) | e2e 8: tailor-desk, tailor-board (+6) · api 5: tailor-desk, tailor-measurements (+3) | None found | S |
| Vendor's own pages: inventory, raw material, patterns, shipping, budgeting, catalogue | `/vendors/[id]/inventory`, `/vendors/[id]/shipping`, `/vendors/[id]/budgeting` | **done** | `GET/POST /v1/couriers`, `GET/POST /v1/inventory`, `PATCH/DELETE /v1/inventory/:id` (+12) | `vendors`, `inventory_items`, `couriers`, `projects` (+16) | e2e 2: tailor-profile-2, tailor-sends · api 2: tailor-network-2, tailor-requests | None found | S |
| Cast portal: my productions, my scenes and looks | `/portal/cast`, `/portal/cast/[projectId]` | **done** | `GET /v1/portal/cast`, `GET /v1/portal/cast/:projectId`, `GET /v1/portal/cast/:projectId/scenes/:sceneKey` (+16) | `characters`, `scenes`, `cast_measurement_sets`, `reviews` (+11) | e2e 1: portals · api 4: designer-house, guest-care (+2) | None found | S |
| Production house portal and look reviews | `/portal/house`, `/portal/house/[projectId]`, `/portal/looks/[projectId]` (+1) | **done** | `PUT /v1/look-reviews/costumes/:costumeId/picture`, `POST /v1/look-reviews/costumes/:costumeId/rounds`, `GET /v1/look-reviews/projects/:projectId` (+19) | `characters`, `costumes`, `reviews`, `scenes` (+14) | e2e 5: house-workspace, portals (+3) · api 4: designer-house, guest-care (+2) | None found | S |
| Students: assignments, budgeting, chat, closet, community, feedback, glossary, laws, library, mood boards, patterns, prints, styles | `/students`, `/students/assignments`, `/students/moodboards` | **done** | `GET/POST /v1/assignments`, `GET/PATCH/DELETE /v1/assignments/:id`, `GET/PUT /v1/assignments/:id/draft` (+9) | `assignments`, `assignment_drafts`, `assignment_submissions`, `moodboards` (+9) | e2e 9: students-moodboards, students-library (+7) · api 3: assignment-drafts, students (+1) | None found | S |
| Cast roster, actors, costume workspace, summary, history | `/cast`, `/actors/[id]`, `/costume` (+2) | **done** | `GET/POST /v1/performers`, `GET/PUT /v1/projects/:id/rate-card`, `GET/POST /v1/projects/:id/scripts` (+21) | `scripts`, `scenes`, `costume_looks`, `projects` (+34) | e2e 17: cast-scope, costume-detail (+15) · api 25: analysis-summary-survives-reparse, body-columns (+23) | None found | S |

## Asked about by name

| feature | page | frontend | backend endpoint | DB tables | tests | gap | size |
|---|---|---|---|---|---|---|---|
| Fabric library (the old prototype's pop-up: materials for a scene, "Add fabric" to its costing) | — | **none** | — | — | — | Not built as drawn. What is built: Shop's Fabrics, Components' Types of fabrics, a workshop's raw material, purchase orders by the metre. Which one is meant needs confirming | M |

## What the live server needs (settings, not code)

These features are built, but they do nothing on a server until the setting is there. Each one already says so on screen rather than pretending to work.

| for | settings the API reads |
|---|---|
| Today's code on the live site | A deploy of this branch once merged, and migrations `0145` to `0159` run there. There is no `0155`. My last note says the live site has not been updated yet; this machine cannot check it. |
| Every email: verification, password reset, invitations, Consult us enquiries, notifications | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `CARE_EMAIL` |
| Plan payments | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_PLUS`, `RAZORPAY_PLAN_GOLD`, `RAZORPAY_PLAN_PLATINUM` |
| Courier tracking | `SHIPROCKET_CREDENTIALS_KEY` and a Shiprocket account |
| Automatic transcription | `TRANSCRIBE_PROVIDER`, `TRANSCRIBE_API_KEY` or `OPENAI_API_KEY`, and **ffmpeg on the host**, which the live site lacks |
| The Costume AI helper, research and briefs | `LLM_PROVIDER` with `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` |
| Web search in Research and Scene Research | `BRAVE_SEARCH_API_KEY` |
| Image generation | `IMAGE_PROVIDER`, `IMAGE_API_KEY` |

## Progress on the Must list (4 December, evening)

Done, each in its own commit on `web/sunday-handover`, with its tests:
- 1, the cards and the cover;
- 2, the menu;
- 3, the Notepad (not Table or Summary; attachments since 12 Dec);
- 4, Movie Merchandise, its tabs and My selected (Shop designs says Coming soon);
- 5, Plan a collection;
- 6, the reset journey.

Also done: Should 10, in part (the Shop opens on Fabrics or Embroidery & zari).

7, the live site, is written as commands to run (`docs/deploy-sunday.md`). Step 8 follows.

## Gap list

### Must for Sunday

1. **Today's cast photos and posters, merged, with sir's 4 Dec card.**
   - A portrait-first character card.
   - The stored phone number and a WhatsApp button, or "No phone yet".
   - The poster as the project page's cover.
   - Size: S + S + S.
2. **The menu as sir drew it on 4 Dec.** Each new item opens a real page, or the honest Coming soon page until its row below is built. Size: S.
3. **Notepad in sir's 4 Dec design, on the notes backend we already have.**
   - His prompt bar and studio tags (a note linked to a production, character or scene).
   - Live preview, dictation through the browser, and the side document.
   - Size: M.
4. **Movie Merchandise as his four tabs, on the merchandise backend we already have.**
   - "My selected" becomes a saved list.
   - "Shop designs" shows an empty state until sir's products arrive.
   - Size: M.
5. **Plan a collection for movie.** A new page built from what the app already holds: characters, looks, costs and progress, per production. Size: M.
6. **A browser journey for password reset**, the one built feature no browser test walked through. Size: S.
   - The audit first listed six such features. Five were wrong: they are covered by specs that reach them by clicking or by a mailed link (`accounts`, `teacher-about`, `teacher-consult-notes`, and the upload specs), which the script did not count.
7. **The live site on this code.** I prepare the commands and you run them in the server terminal. Size: M.
8. **Steps 3 and 4.**
   - Every test, the typecheck and the build.
   - Screenshots at 1440 px and 390 px into `docs/screens/`.
   - `docs/status-for-sir.md`.

### Should (only if the Musts finish early; most likely after Sunday)

9. Pinterest mood board v3: his three steps, plan sheet then prompt then images. Size: M.
10. The Shop, Marketplace and Community menu items open the right filtered view. Size: S.
11. Library page headings move into the top bar. Size: S.
12. Video Analysis: speakers, garments and a script on top of today's transcripts. Size: L. Built on 9 Dec at `/video-analysis`, except garments seen on screen.
    - Telling speakers apart needs a transcription service that labels them.
    - A script written from a transcript would be model-written, and labelled so.
13. Design Mapping: idea map, process and psychology. It needs new tables and a page. Size: L.
14. Image workspace: generate the image from the saved brief. Size: M.

### Later (not before Sunday)

15. **Design customizations and styling.** It needs sir's product catalogue first: real prices, fabrics and work charges. His file has 59 product photos with names, but its prices are sample figures. Size: L.
16. **The fabric library as the first prototype drew it**, if that is the one meant. Size: M.
17. **Live payments and live courier tracking.** These need sir's Razorpay and Shiprocket accounts.

## What sir must give us

- **Products for "Shop designs" and Design customizations.** For each one: name, photo, price, sizes, fabrics, and the charge for each kind of work.
- **The points for each Consult us service.** The wording on screen is ours today.
- **Content he wants on the About and legal pages**, checked by him.
- **Accounts:** an SMTP mailbox, Razorpay and Shiprocket, if those should work live.
