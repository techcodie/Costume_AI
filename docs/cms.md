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

His Edit card (the card editor, `cms_card_styles`, 0167) is on Design Studio, Movie Merchandise and Components, the three kinds whose card look the site reads. The Tailor network has none (a workshop is never shown as a card on the site), and Shop, Marketplace and Freelancers no longer carry it: there, Edit and a row's click open the item itself in one drawer whose top is the site's own card, drawn live from what is typed, and one Save writes the item (0202 for the Shop; 0203 for a listing or a profile, saved to the owner's row and its published copy together). A picture an admin puts on a CMS page has a permanent address, `/api/cms-image/<sha>` (0174), so a page's pictures do not expire with a signed link.

## Sir's 14 December additions (`Costume CMS 14th dec.html`)

Built on branch `web/cms-14-dec-people`. Each page is his view, on real rows; where a button of his has nothing real behind it, it is disabled with one sentence saying why.

| His page | Backed by | Status |
|---|---|---|
| Scripts (Projects) | `scripts` and the parser's breakdown; `scripts.admin_reviewed_at` for Mark reviewed (0205) | built |
| Registrations: Overview, Costume designers, Production houses (with his drop-downs by role), Freelancers by category, Cast, Crew, Directors, Students, Brands, Instagram brands, registered houses and tailors | `users.registered_via` and who registered whom, recorded from sign-up onwards and never backfilled; `cms_instagram_brands` (0206) | built |
| Order page and tax invoice (from Orders and payments) | `cms_order_invoices` (0207): issued once per paid order, every printed figure copied at that moment; the number is the company's one GST series; the rate and place of supply are the admin's to choose | built |
| Subscriptions | `subscriptions`, `invoices`, `payment_orders`, `org_addons`, `plan_catalogue` (functions only, 0208). A purchase is an invoice, so there is no failed or refunded purchase to show; money-moving buttons are the member's, from their Billing page | built |
| Team management, a team member's page, Preview as | the `team` admin role, `cms_sections`, `cms_section_routes`, `cms_team_profiles` (0209). `app.cms_route_gate` runs before every `/v1/admin` route, so a team member reaches only their sections' routes; the sidebar follows it. Only the Aadhaar's last four digits are kept; OTP sign-in and the card and resume uploads are not built | built |
| Influencers: Registered influencers, scripts, coupons, conversions | `cms_influencers` and their channels, `cms_influencer_scripts`, `cms_influencer_briefs` and their recipients, `cms_coupons` and who each is given to, `cms_coupon_orders`, `cms_influencer_payouts` (functions only, 0212). Briefs and coupons are emailed through the mail outbox and Messaging; WhatsApp is recorded as waiting for a provider. See "Influencers, as built" below | built |
| Catalog management (Our content) | the tables each place already reads: `cms_shop_products`, `cms_merch_products`, `cms_designs`, `cms_components`, so what is placed is on that place's public page; `cms_catalog_costs` for his Cost price, and `app.cms_catalog_place` for Place, Take down and Hold (0211). The Marketplace is shown read only. See "Catalog management, as built" below | built |

A new page that calls a new `/v1/admin` route needs a `cms_section_routes` row for its section, or a team member given that section is refused by the gate. The e2e test `cms-team.spec.ts` checks that every sidebar page is a section.

### Catalog management, as built (question 20, decided without waiting for sir)

His page is one inventory whose category decides the place an item goes to. It is built as **one page with a tab per place the CostumeAI team owns** (Shop products, Merchandise, Design Studio, Components), because each place needs fields the others do not. What was assumed, each of which sir can change:

- **An item is made in its place.** Each tab's Add stock and Edit form is that place's own fields: a Shop product's brand, category, fulfilment, quantity, selling price, description and photo; Merchandise's product type, canvas template, minimum order, quantity and selling price (₹2,000 or more); a design's category and price (0 for free); a Component's group, era and region. The form writes through that place's own routes, to the table its public page reads. So his "Placed in" drop-down, which moves an item between places, and his "Categories and placement" tab are not built: an item cannot move between places whose fields differ.
- **Place, Take down, Hold** are each place's own statuses: Place sets Live (Shop, Merchandise) or Published (Design Studio, Components); Take down sets Hidden on the Shop and Draft elsewhere; Hold sets Hidden on the Shop and on Merchandise, and Draft where a place has no hidden state. His bulk Place selected and Hold selected do the same for the rows ticked. Each act is one audit row, `catalog_item.place`, `catalog_item.take_down` or `catalog_item.hold`, naming every item it moved.
- **The Shop's brand is chosen in the form**, from the brands the Shop already has. The team's own stock is sold under whichever brand the admin picks; nothing here creates a brand. A Live product of a brand that is not verified is not on the Shop, and the row and the message after saving say so.
- **Cost price** is kept, because his form has it: for a Shop product, Merchandise and a design (Components carry no price). It is in `cms_catalog_costs`, read and written only by functions that check the admin's role (the Shop's under Commerce, the rest under Content), shown only in the catalog's form, and carried by no public read. A change is audited as `catalog_item.cost`. An item with no cost has none: it is never shown as 0.
- **Delete** asks first. A Shop product that has sold, or that an order names, is kept, with the sentence "This product has orders, so it is kept. Take it down instead." Merchandise, designs and components delete as their own pages do.
- **The Marketplace** is the studios' own listings, so its tab is read only. His file has Approve and Remove (no reason) on his Marketplace page, and they stay there; the catalog adds no moderation of its own.
- **Tiles and cards.** His Items in inventory, Placed live and Waiting or on hold count the four places the admin's role opens; a place the role does not open is named under the tiles rather than counted as nothing. His Marketplace card counts the live listings and says they are listed by studios.
- **His subtitle** "Add stock once, and its category decides where it goes" describes the inventory model that is not built; the page's subtitle is "Add stock to each place we own, and place it live".
- A team member given Catalog management reaches the catalog's routes and those of the four places it writes to (`cms/catalog`, `cms/shop`, `cms/merch`, `cms/designs`, `cms/components`, `cms/images`), and not the Marketplace's.

### Influencers, as built (question 21, decided without waiting for sir)

His file defines the four Influencers pages twice: Coming soon cards first, and later the full pages, which replace them in what a browser renders (opened in a real browser on 14 December: all four render as full pages). The full pages are built. What was assumed:

- **Who is an influencer.** Creators do not register themselves yet: the team adds each one (Add influencer), with their channels, followers and engagement as the creator's own page shows them, and the campaign they applied to with the fee they asked. Nothing is counted by us from a platform. His Approve and Decline decide a waiting application once; an edit that keeps the campaign keeps the decision, and a new campaign waits again. Followers on a card are the channels' sum; engagement is weighted by followers. The page's subtitle says "Every creator we work with" rather than his "Everyone who registered".
- **Scripts** are plain text, a blank line between paragraphs; his rich-text toolbar is not built. A script with nothing written is a Placeholder, one with words is Ready. Copy is never sent; Delete asks first. Reference pictures are uploaded like the rest of the panel's pictures, and the mail carries each as a link that opens for seven days.
- **His Send** (from a card, the selection bar, or a script's Send to influencers): scripts, subject, message with {name} as the first name, Email and WhatsApp, a coupon, and his payout options (fixed fee, bonus over a view count, barter, affiliate commission, currency, terms, post-by date, methods). One brief is kept per Send, with the payout options as offered, and each person gets their own mail through the outbox, recorded in Messaging. **WhatsApp has no provider**: each WhatsApp message is recorded in Messaging as not connected, and the send says so. His "Open WhatsApp" link to a person's own chat is on their profile. Attaching a coupon gives it to everyone the brief goes to, and each mail carries that person's own code. Preview mail writes nothing.
- **Coupons** follow his form: code (3 to 20 capitals, digits, - or _), percentage or flat, minimum order, total uses, what it applies to, commission, personal codes (CODE-FIRSTNAME, with the person's reference number if two would match), start and end with his quick end times and live timer (a new coupon starts at the next full hour and runs a week, as in his file, so it reads Scheduled until then); Pause, Resume, Delete (a coupon on an order is kept: pause it instead), and Email, which sends each person their own code. Coupons and conversions are his Commerce module; influencers, scripts and briefs are Leads.
- **Conversions and commission are computed only from orders that carried a coupon** (`cms_coupon_orders`, one row per order, with the discount it took). **Checkout does not take a coupon yet**, so no order carries one and the pages are empty until it does; they say so. A conversion is Pending, Confirmed (paid, shipped or delivered) or Refunded from its order's status, and a failed payment is no sale. Commission is the coupon's rate on what was paid, for one person's code only: a code shared by several people earns no one. A conversion's status is its order's, changed on Orders and payments, so his Confirm and Mark refunded on a conversion are not here. His Mark paid pays exactly what is due (confirmed commission less what was paid), by the method the person chose, once.
- **Team members**: Registered influencers and Influencer scripts reach `cms/influencers` (scripts also `cms/images`); Influencer coupons reaches `cms/coupons` and `cms/influencers` (its picker); Influencer conversions reaches `cms/coupons`. A member with Registered influencers alone sends briefs without attaching a coupon.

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

14 December
20. **Catalog management** is built as a tab per place the team owns, not as his one inventory whose category decides the place (see "Catalog management, as built"). Is that right, or should one item be able to move between places? Which brand should the team's own stock be sold under, and should the catalog ever place stock into the Marketplace, which today holds only studios' listings?
21. **Influencers** are built as his full pages (see "Influencers, as built"). Two things need him: should creators sign up themselves on a public page, and when should checkout take a coupon (until it does, no order carries one, so conversions and commission stay empty)? Which WhatsApp provider should briefs and coupons go through?
22. **Team sign-in by mobile OTP** and the **KYC and resume uploads** on a team member's page are not built. Should a team member sign in with an OTP, and should their Aadhaar and PAN cards be kept as images (question 3 applies)?

### Decided on 12 December, until sir says otherwise

These were decided for him so the site has no open ends. Each is the safer of the choices, and sir can change any of them. **As built** means the site does this today. **Decided** means the answer to use when that piece of work is done; nothing has been built for it yet.

| # | Decision |
|---|---|
| 1 | **As built: Razorpay.** Since 0192 a Shop order, a Marketplace purchase and a rental are paid through a Razorpay order, as credits and add-ons are. Cash on delivery stays as the other choice. |
| 2 | **As built: not sent until sir chooses a provider.** WhatsApp Business and DLT-registered SMS both need his own business registration, so nothing can be switched on for him. E-mail works today. |
| 3 | **As built: the person uploads their Aadhaar and PAN in Settings, and the admin team marks them verified or rejected** (0165). A KYC service, which would mean no card images are kept here, is the next step when sign-ups grow. |
| 4 | **As built: the place on the person's profile.** An IP-to-place database adds a licence and a download for a map that is often wrong at city level. |
| 5 | **Decided: not now.** Admins sign in with a password. Two-step sign-in is the next security item when the admin team grows past sir. |
| 6 | **As built: admin team only.** Only the CostumeAI admin team sees every studio's work, which is what running the site needs. The Studio's privacy wording is for other studios, and that holds. |
| 7 | **Decided: no.** His four size charts are for him to add in the CMS. Starting data a studio did not make would read as its own measurements. |
| 8 | **As built: shown, not enforced.** "Required" is a label on his forms until a real form needs it. |
| 9 | **Decided: through Shop.** A merchandise item offered for sale is listed as a Shop product, so it is paid the same way. |
| 10 | **Decided: the admin who made it.** The author is recorded, not typed, so it cannot name somebody who did not write it. |
| 11 | **Decided: yes, as one free-text field** on a Movie project request. |
| 12 | **Decided: no price on a proposal yet.** The price is agreed when the order is placed. |
| 13 | **Decided: only the CostumeAI team** adds Shop products for now. |
| 14 | **Decided: no.** A gig stays a gig. An admin can add a lead from it by hand. |
| 15 | **As built: the types the Leads page has now.** New ones are added when sir names them. |
| 16 | **As built: all five stay off.** Sir switches on each one he can stand behind. A banner promising something the site does not do is the one thing this file forbids. |
| 17 | **As built: stays a draft.** Publishing a founder's name is sir's call, and it is one switch in the CMS. |
| 18 | **As built: CMS pages only.** An item pointing at any address could point off the site without anyone noticing. |
| 19 | **As built: editable by an admin.** Since 0192 the plans are a catalogue an admin edits: name, monthly and yearly price, offered or not. A new price makes a new Razorpay plan, and a studio already paying keeps its price until it changes plan. |

## Adding to the CMS

**His file**
- The design is `design/uploads/costume-cms-7dec.html`.
- Its script is inline at the end of that file (run it through a formatter to read it). Each page is `VIEWS.<key>`: search for it. The helpers his pages share are `table`, `drawer`, `formModal`, `confirmBox`, `kpi`, `line`, `donut`, `hbars` and `cardEdit`.
- Follow it: the same KPI tiles, cards, tables (the same columns, filters, search fields and bulk actions), drawers, forms (the same fields, labels and order), toasts (his words) and empty states.

**The kit** (`apps/web/components/cms/*`)
- Every page uses it. Changing a kit file changes every page, so add a new file beside it where you can.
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
- A change takes the next migration number. Every table:
  - has RLS ENABLED and FORCED and exactly one policy;
  - if only functions read it (the usual case), uses the policy `FOR SELECT USING ("<col>" = app.current_org()::text)` on a column whose CHECK means it can never hold a uuid;
  - is declared in `packages/db/src/schema.ts`;
  - for every CHECK, has a refusal test in `packages/db/test/constraints.test.ts`, its name in AUDITED, and NOT NULL pins for the columns its CHECK reads bare. Decide NULL first: `col IS NULL OR …`;
  - if functions-only, is added to `CMS_FUNCTIONS_ONLY` in `packages/db/test/rls.test.ts`;
  - if it has an `org_id`, makes it NOT NULL.
- Reads: `app.cms_<thing>()` SECURITY DEFINER, starting with `PERFORM app.require_cms('<Module>')`. The modules are Users, Content, Commerce, Leads, Logs, Settings, Storage and Messaging. Answer jsonb in the shape the page needs.
- Writes: they check the module the same way and end with `PERFORM app.cms_audit(v_admin, '<kind>.<verb>', '<target_kind>', id, NULL, before, after)`.
  - Use the target kinds 0164 lists. A new kind is a change to that constraint, in its own migration.
- Counts: `app.cms_counts_<group>() RETURNS jsonb` with his sidebar keys. Search: `app.cms_search_<group>(text) RETURNS jsonb`, at most 3 hits per kind (`{kind, page, table, id, title, sub}`). `app.cms_counts()` and `app.cms_search()` add every such function up. Never replace those two.
- Grants: `REVOKE ALL … FROM PUBLIC; GRANT EXECUTE … TO costume_app` for what the API calls.

**API**
- One file per group, `apps/api/src/routes/cms-<group>.ts`, registered in `apps/api/src/app.ts` beside the others.
- Use `cms()`, `cmsJson()`, `isReply()` and `str()` from `routes/cms.ts`.
- To send a message, use `sendCmsMessage` (`cms/messages.ts`).
- Tests go in `apps/api/test/cms-<group>.test.ts`. They assert real effects: rows written, counts equal counts read in the test, refusals by sentence, and one audit row per act.

**Tests**
- `npx vitest run test/cms-<group>.test.ts` in apps/api, and the whole suite in packages/db.
- `pnpm -w run typecheck`.
- A browser spec, `apps/web/tests/cms-<group>.spec.ts` (`tests/fixtures.ts`: `seedOrg` and `useSession`; make the seeded user an admin with `update users set is_platform_admin = true`). After each visit to the console, wait for `[data-testid="cms-root"][data-hydrated="true"]` before typing or clicking.
- The API, database and browser suites share one Postgres: run them one at a time.

**The site**
- What an admin publishes must show where users look. Each group's list below says where.

**Rules**
- CLAUDE.md applies in full: no invented numbers; rows keyed by identity, never position; no `any`; no non-null `!`.
- Commits: one logical change each.

## How it was built

| Group | Branch, worktree | Migration | Pages | The site |
|---|---|---|---|---|
| People and System | `web/cms-admin`, `costume-ai-cms` | 0165, 0166, 0170+ | Dashboard, Usage analytics, Login geography, Users, Approval queue, Production houses, Freelancers and gigs, Tailor network, Projects, Notepad, Storage, AI usage, Activity log, Admin audit log, Settings | Settings: place, phone, KYC |
| Our content | `web/cms-content`, `costume-ai-cms-content` | 0167 | Design Studio library, Movie Merchandise, Components, Size Universe, Measurements library, his card editor (`cms_card_styles`) | users see the published designs, merchandise, components, standard size charts and the measuring guide |
| Commerce and Growth | `web/cms-commerce`, `costume-ai-cms-commerce` | 0168 | Shop, Marketplace, Orders and payments, Leads, Consult us requests, Proposals | Shop shows platform products and places orders; a listing says rent or sell, its city and its views, and waits for review when that switch is on; Consult us shows the customer the progress steps |
| Site | `web/cms-site`, `costume-ai-cms-site` | 0169 | Menus and pages (top, utility, side, pages, banners, announcements), the page editor, Messaging | the site's menus, pages, Consult us banners and announcements come from what the admin set |
