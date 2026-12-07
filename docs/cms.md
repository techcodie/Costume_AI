# The CMS — sir's admin panel, built for real

**The design:** `design/uploads/costume-cms-7dec.html` ("Costume CMS 7th dec", md5 `e571f5ea…`). It is the teacher's 7 December 2026 prototype. Every number in it comes from a random generator.

**The goal:** the same panel at `/admin`, where every figure is read from the database and every button changes something real.

**The rule:** follow his file, page by page and button by button. Where his file asks for something the product has no data for, we build the data. We do not draw a placeholder. Questions for sir are collected at the end of this file and asked once, when the build is done.

## How it is put together

**Look**
- `app/cms.css` holds his stylesheet, every value kept. It was copied by `scripts/studio-css.mts --prefix cms --fence-elements` from `design/uploads/costume-cms-7dec.styles.html`. That file is a capture of the four `<style>` blocks his page has once its script has run (two in the markup, two injected by the script), in cascade order. Do not edit it by hand.
- `app/cms-app.css` is ours: the glue.

**Frame**
- `components/cms/CmsShell.tsx`: his sidebar, top bar, global search and approval bell.
- `components/cms/layer.tsx`: his drawer, dialog, confirm box, form dialog and toast.
- `components/cms/CmsTable.tsx`: his table. It differs from his file in one way: rows, ticks and actions are keyed by `id`, never by their position on the page.
- `components/cms/charts.tsx`: his KPI tile, sparkline, line chart, donut and bars.

**Routes**
- `/admin` is his Dashboard. `/admin/<key>` is every other page, using his keys.
- `/admin/pages/<id>` is the page editor.

**Server**
- Every read and write goes to `/v1/admin/cms/…`. The app's gate (`isConsolePath`) refuses anyone who is not a platform administrator before a route runs.
- Every route then checks the admin's ROLE against his Roles and permissions modules, in the database: `app.require_cms(module)`.
- Every write leaves one `admin_audit` row: actor, action, item, before and after, and IP.

**Reasons**
- His panel asks for none. The console's old rule was a reason on every write.
- Now a reason is asked only where the act needs explaining later: suspending a person, ending their sessions, making an organisation read-only, cancelling a closure. His "Are you sure?" box carries the reason field for those.
- Every other write is audited without one, and the column says NULL. It never holds a reason we invented.

## Pages and what backs them

Status key:
- **built**: works on real data, with API and database tests. The browser tests for each group are `cms-people.spec.ts`, `cms-system.spec.ts`, `cms-content.spec.ts`, `cms-commerce.spec.ts`, `cms-site.spec.ts` and `admin-console.spec.ts`.
- **next**: being built.
- **todo**: not started.

| His page | Backed by | Status |
|---|---|---|
| Dashboard | counts across every table below, the lead funnel from `cms_leads`, health from the integration checks; reads again every ten seconds (0172) | built |
| Usage analytics | `user_events` (0165): a page a person opened, sent by the app's page-view beacon | built |
| Login geography | `login_events` (0165): every sign-in, failed or not, with device and IP. The place is the one on the person's profile, because the server has no IP-to-place database (question 4) | built |
| Users | `users` (0165: phone, country, state, city, KYC state, approval state; 0172: notes limit) + home org plan + counts | built |
| Approval queue | waiting sign-ups (only while "New sign-ups wait for approval" is on), `user_kyc_documents` (0165), `moderation_reports`, marketplace listings waiting for review (0168) | built |
| Production houses | orgs whose owner signed up as a production house, + verification (0170) | built |
| Freelancers and gigs | `freelancer_portfolios`/`public_portfolios`, `leads`/`public_leads`, `lead_applications` (0170) | built |
| Tailor network | tailor accounts' workshops, `tailor_requests` (0170) | built |
| Projects and characters | `projects`, `project_details`, `characters`, `scenes`, `project_songs` (0172) | built |
| Notepad usage | `notepad_notes`: counts and sizes only, never content; Set limit is `users.notes_limit` (0172) | built |
| Design Studio library | `cms_designs` (0167), shown to users in the Studio | built |
| Movie Merchandise | `cms_merch_products` (0167), shown to users on Movie Merchandise | built |
| Components | `cms_components` (0167), shown to users beside their own uploads | built |
| Size Universe | `cms_size_charts` (0167), shown to users as the standard charts | built |
| Measurements library | `cms_measurements` (0167), shown to users as the how-to-measure guide | built |
| Shop | `cms_shop_products` + `cms_brands` (0168), shown to users on Shop | built |
| Marketplace | `public_listings` (0168: rent or sell, city, views, review state) | built |
| Orders and payments | `cms_orders` (0168): placed from Shop. Cash on delivery only; no payment gateway takes money yet (question 1) | built |
| Leads | `cms_leads` (0168) pipeline, fed by Consult us, posted leads and orders | built |
| Consult us requests | `consult_requests`, `call_requests` (statuses widened to his, 0168) | built |
| Proposals | `proposals` + `proposal_reads` (0168) | built |
| Menus and pages | `cms_menu_items` (over the code's menus), `cms_pages`, `cms_banners`, `cms_notices` (0169), and the site reads them: see "The site's menus, pages, banners and announcements" below | built |
| Messaging | `cms_message_templates`, `cms_messages` (0166). Email goes through the existing outbox. WhatsApp and SMS wait for a provider (question 2) | built |
| Storage and images | every file table, the MinIO orphan scan and clean, per-studio extra quota (`subscriptions.extra_storage_gb`, 0173) | built |
| AI usage | `usage_events` (0173: user, latency, ok) | built |
| Activity log | `user_events` (0165) | built |
| Admin audit log | `admin_audit` (0164: ip) | built |
| Settings | roles and permissions (`cms_role_permissions`, 0164), feature switches, plans and limits, integrations by env-var NAME, backups, admin team (`cms_admin_invites`); the old console's studios, health, AI budgets and care settings sit inside his cards | built |

His Edit card (the card editor, `cms_card_styles`, 0167) is on Marketplace, Shop, Freelancers and Tailor network. A picture an admin puts on a CMS page has a permanent address, `/api/cms-image/<sha>` (0174), so a page's pictures do not expire with a signed link.

## Where this departs from his file, and why

- **Row identity.** His tables address a row by its position on the page; ours by its id.
- **The "Sample data" stamp** is not drawn. Nothing on these pages is sample data.
- **Plans** are ours, not his Free/Pro/Studio. Those three names exist only in his file.

## The site's menus, pages, banners and announcements (0169)

**Menus**
- The menus stay the app's code (`apps/web/lib/studio.ts`). The CMS stores what an admin changed over them, keyed by the code key each item stands for: order, label, shown or hidden, deleted. Every link, address and test id (`menu-<k>`, `nav-<key>`, `studio-…`) stays the code's.
- Opening Menus and pages stores any code item not yet stored (`POST …/menus/sync`, keys only). Nothing stored, or a failed read, draws the code exactly.
- A code item the admin deletes is kept as removed, so it does not come back as new. An item the code gains later is drawn at the end of its list until the Menus page stores it.
- An item the admin adds has no code behind it: "Edit page" makes (or finds) its CMS page, and the item shows on the site only while that page is published.
- `lib/site-menus.ts` lays the arrangement over the code; `PageShell` reads it with no session and hands it to `StudioShell`.
- **The roles' own lists.** His menus are a costume designer's, which is also what a production house, a freelancer, cast, crew, directors and anyone without a role draw. A tailor's, a student's and an invited guest's lists are their own (preview36's): on those, the admin's hides and renames apply wherever the same key appears, and his order and added items do not.

**Pages**
- His page list is seeded as drafts with his default sections. A published page is at `/p/<address>` for anybody. Where the app has a coded page for the address (About us `/about-us` → `/about/us`, Innovations → `/about/innovations`, the policies → `/legal/<doc>`), the published CMS page is shown there instead, and the coded page is the fallback.
- Each showing counts one view. On the site, an image nobody chose is not drawn and a button is a link.
- `/admin/pages/open?title=<title>` is his ensurePage: the exact title, else the first title containing it, else a new draft. It is what his "Edit "<page>" page content" bars should link to. A prefetch never makes a page.
- Pictures go through the kit's `uploadImage` (`POST /api/admin/cms/images`), which this group does not build. Until that endpoint exists, choosing a picture says "The image was not stored."

**Banners and announcements**
- His five Consult us banners are seeded switched off: they make claims about the service, so an admin switches each on.
- His four sample announcements are not seeded. The console's one banner (`announcement.banner`) moved into the list with its id and dates.
- `/v1/admin/announcement` (GET, PUT, DELETE) still works and acts on the list. PUT adds; DELETE switches every announcement off.

**Training videos** are a tab of Menus and pages. `/admin/training` opens it.

## Questions for sir (asked once, at the end)

Money and providers
1. **Payments:** which gateway takes money for Shop, Merchandise and paid designs? Razorpay is connected for subscriptions only, so Shop takes cash on delivery for now.
2. **WhatsApp and SMS:** which provider? Indian SMS needs DLT registration. Until then those channels are recorded as not sent.

People and privacy
3. **KYC:** storing Aadhaar card images needs care. Should we use a KYC service, or ask for masked Aadhaar only?
4. **Login places:** use an IP-to-place database (an extra download, and a licence to accept), or keep the place from the person's profile?
5. **Two-step sign-in** for admins: his Admin team table shows it. Should we build it?
6. **Projects and characters** shows every studio's work to the admin team. Confirm that this is meant, given the Studio's privacy promise.

Content
7. **Size charts:** should his four standard size charts be put in as starting data?
8. **Required fields** in his content forms: should "Required" be enforced when a user fills them, or only shown?
9. **Merchandise orders:** how is a Movie Merchandise item ordered — through Shop's cash on delivery, or another way?
10. **Design Author:** should the author on a design be editable, or always the admin who made it?

Commerce
11. **Movie project** requests in Consult us: should they ask for the scope of work?
12. **Proposals:** should a proposal carry a price?
13. **Brands:** can a brand add its own Shop products, or only the CostumeAI team?
14. **Gigs as leads:** should a posted gig also become a lead in the pipeline?
15. **Lead types:** which types should the Leads page offer?

The site
16. **Consult us banners:** his five are stored switched off. Each makes a claim, for example "Your script is seen only by our admin team" and "From cutting to dispatch, you see every step". Which are true today and should be switched on?
17. **His About-us copy** names "Mohit" as Founder. It is stored as a draft. Should it be published as written?
18. **Added menu items** open a CMS page. Should an added item be able to point at any address instead?
19. **Plans:** should plan prices and limits be editable from Settings, or stay fixed in code?

## Building one of his pages (read this before starting a group)

**His file**
- The design is `design/uploads/costume-cms-7dec.html`.
- A readable copy of its script, formatted, sits at `/private/tmp/claude-501/-Users-anshbaheti-Costume-AI/af727c0c-dee2-4fc4-8fce-6f90a8a9f253/scratchpad/sir-dec7/parts/cms.pretty.js`. Each page is `VIEWS.<key>`: grep for it. The helpers his pages share are `table`, `drawer`, `formModal`, `confirmBox`, `kpi`, `line`, `donut`, `hbars` and `cardEdit`.
- Follow it: the same KPI tiles, cards, tables (the same columns, filters, search fields and bulk actions), drawers, forms (the same fields, labels and order), toasts (his words) and empty states.

**The kit** (`apps/web/components/cms/*`)
- Use it; do not edit its files. If you need something it lacks, add a new file beside it, and say so in your report.
- `cx('btn g sm')` prefixes his classes.
- His pieces:
  - `Kpi`, `LineChart`, `Donut`, `HBars`
  - `CmsTable` (columns `{k, l, a, f, v}`, `filters`, `search`, `actions`, `bulk`, `onRow`, `add`/`onAdd`)
  - `useLayer()`: `.open(<Drawer …/>)`, `.open(<FormModal …/>)`, `.open(<ConfirmBox …/>)`, `.toast(…)`
  - `Chip`, `Nm`, `Nmt`, `Kv`, `Mini`, `Tabs`, `Sw`, `Btn`, `Note`, `Empty`
- Reads use `useRead(path)` and writes use `send(path, method, body)` (`components/cms/api.ts`).
- After a write that changes a sidebar count, call `useCms().refreshCounts()`.

**A page**
- `apps/web/app/admin/<his key>/page.tsx` (`export const dynamic = 'force-dynamic'`) renders one client component from `components/cms/pages/<Name>.tsx`.
- The sidebar, title and line come from `components/cms/nav.ts`. Do not change them.

**Data**
- Your group has ONE migration number. Every table:
  - has RLS ENABLED and FORCED and exactly one policy;
  - if only functions read it (the usual case), uses the policy `FOR SELECT USING ("<col>" = app.current_org()::text)` on a column whose CHECK means it can never hold a uuid;
  - is declared in `packages/db/src/schema.ts`;
  - for every CHECK, has a refusal test in `packages/db/test/constraints.test.ts`, its name in AUDITED, and NOT NULL pins for the columns its CHECK reads bare. Decide NULL first: `col IS NULL OR …`;
  - if functions-only, is added to `CMS_FUNCTIONS_ONLY` in `packages/db/test/rls.test.ts`;
  - if it has an `org_id`, makes it NOT NULL.
- Reads: `app.cms_<thing>()` SECURITY DEFINER, starting with `PERFORM app.require_cms('<Module>')`. The modules are Users, Content, Commerce, Leads, Logs, Settings, Storage and Messaging. Answer jsonb in the shape the page needs.
- Writes: they check the module the same way and end with `PERFORM app.cms_audit(v_admin, '<kind>.<verb>', '<target_kind>', id, NULL, before, after)`.
  - Use only the target kinds 0164 lists. If you truly need another, do not edit that constraint; say so in your report.
- Counts: `app.cms_counts_<group>() RETURNS jsonb` with his sidebar keys. Search: `app.cms_search_<group>(text) RETURNS jsonb`, at most 3 hits per kind (`{kind, page, table, id, title, sub}`). `app.cms_counts()` and `app.cms_search()` add every such function up. Never replace those two.
- Grants: `REVOKE ALL … FROM PUBLIC; GRANT EXECUTE … TO costume_app` for what the API calls.

**API**
- One file, `apps/api/src/routes/cms-<group>.ts`. Register it in `apps/api/src/app.ts` with one line after `registerCmsMessaging`.
- Use `cms()`, `cmsJson()`, `isReply()` and `str()` from `routes/cms.ts`.
- To send a message, use `sendCmsMessage` (`cms/messages.ts`).
- Tests go in `apps/api/test/cms-<group>.test.ts`. They assert real effects: rows written, counts equal counts read in the test, refusals by sentence, and one audit row per act.

**Tests to run**
- `POSTGRES_PORT=5741 MINIO_PORT=9341 API_TEST_DB=costume_api_test_<group> npx vitest run test/cms-<group>.test.ts` (apps/api).
- `POSTGRES_PORT=5741 DB_TEST_DB=costume_db_test_<group> npx vitest run` (packages/db).
- `npx tsc --noEmit -p .` in apps/api and apps/web.
- Do NOT run Playwright, `next dev` or `pnpm build`. This machine has 8 GB and the browser tests run one at a time. Write `apps/web/tests/cms-<group>.spec.ts` (`tests/fixtures.ts`: `seedOrg` and `useSession`; make the seeded user an admin with `update users set is_platform_admin = true`); the integrator runs it.

**The site**
- What an admin publishes must show where users look. Each group's list below says where.

**Rules**
- CLAUDE.md applies in full: no invented numbers; rows keyed by identity, never position; no `any`; no non-null `!`.
- Commits: one logical change each; never push; never mention Claude; no Co-Authored-By line.

## Who builds what

| Group | Branch, worktree | Migration | Pages | The site |
|---|---|---|---|---|
| People and System | `web/cms-admin`, `costume-ai-cms` | 0165, 0166, 0170+ | Dashboard, Usage analytics, Login geography, Users, Approval queue, Production houses, Freelancers and gigs, Tailor network, Projects, Notepad, Storage, AI usage, Activity log, Admin audit log, Settings | Settings: place, phone, KYC |
| Our content | `web/cms-content`, `costume-ai-cms-content` | 0167 | Design Studio library, Movie Merchandise, Components, Size Universe, Measurements library, his card editor (`cms_card_styles`) | users see the published designs, merchandise, components, standard size charts and the measuring guide |
| Commerce and Growth | `web/cms-commerce`, `costume-ai-cms-commerce` | 0168 | Shop, Marketplace, Orders and payments, Leads, Consult us requests, Proposals | Shop shows platform products and places orders; a listing says rent or sell, its city and its views, and waits for review when that switch is on; Consult us shows the customer the progress steps |
| Site | `web/cms-site`, `costume-ai-cms-site` | 0169 | Menus and pages (top, utility, side, pages, banners, announcements), the page editor, Messaging | the site's menus, pages, Consult us banners and announcements come from what the admin set |
