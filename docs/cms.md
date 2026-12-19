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
| Profile cards | `cms_page_card_designs` (0216): one card design per site page (Shop, Movie Merchandise, Design Studio, Marketplace, Freelance gigs), with his Sections (0218), and those five pages draw their cards in it: see "Profile cards (0216), Sections (0218) and parts (0219)" below | built |
| Page designer | `cms_pages` (0169) with 0217's `kind`, `theme` and `description`; his fourteen block kinds the site can draw, checked by `apps/api/src/cms/blocks.ts` and `app.cms_blocks_check`: see "Page designer, Content pages and Live editing (0217)" below | built |
| Content pages | `cms_pages` whose `kind` is `article`, `lookbook` or `guide` (0217); published ones are on the site at `/p/<address>` | built |
| Live editing | the same `cms_pages`, saved through 0217's `app.cms_page_design_save`; an "Edit this page" button on every CMS page of the site for an admin whose role has Content. Every page of his sitemap that the app draws (19 of the 25, from 16 December) opens as itself, its words in `site_words` (0228) | built (words only) |
| Messaging | `cms_message_templates`, `cms_messages` (0166). Email goes through the existing outbox. WhatsApp and SMS wait for a provider (question 2) | built |
| Storage and images | every file table, the MinIO orphan scan and clean, per-studio extra quota (`subscriptions.extra_storage_gb`, 0173) | built |
| AI usage | `usage_events` (0173: user, latency, ok) | built |
| Activity log | `user_events` (0165) | built |
| Admin audit log | `admin_audit` (0164: ip) | built |
| Settings | roles and permissions (`cms_role_permissions`, 0164), feature switches, plans and limits, integrations by env-var NAME, backups, admin team (`cms_admin_invites`); the old console's studios, health, AI budgets and care settings sit inside his cards | built |
| Marketing → Overview | `app.cms_mk_overview()` (0215): subscribed contacts, mails taken by the mail server and still waiting, campaigns sent, welcomes on, the recent campaigns | built |
| Marketing → Email marketing | `marketing_campaigns` (0215), sent through the existing mail outbox, one mail per person with their own unsubscribe link, each with its line in Messaging → History (`cms_messages.campaign_id`); a scheduled one waits in the outbox until its time | built |
| Marketing → WhatsApp campaigns | `marketing_campaigns` with channel `whatsapp`: written and kept as drafts only. No WhatsApp provider is connected (question 2), and the screen says so | built (sending waits for a provider) |
| Marketing → Audiences and lists | `marketing_audiences` (saved filters over real users), `marketing_lists` + `marketing_contacts` (imported CSV), `marketing_tags` | built |
| Marketing → Email designer | his fourteen blocks (`components/cms/marketing/email-blocks.ts`); what it builds is saved as a template with its blocks (`marketing_templates.design`) | built |
| Marketing → Email templates | `marketing_templates`: his Plain letter is seeded; the rest are pasted or designed | built |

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

## Marketing (0215)

Sir's 14 December Marketing group, after Growth. Every page is refused by the API unless the admin's role has **Messaging** (`app.require_cms('Messaging')`), as his Messaging page is.

**Who a campaign reaches.** His audience filter over real people: users (by kind, city, when they joined, membership, subscription, activity, KYC), production houses, tailor workshops and freelancer profiles, tags, and imported CSV lists. An address that unsubscribed is never counted and never mailed. "Subscribed" is a person who switched the newsletter on (Settings → Privacy) or subscribed again from a link; an imported address is not subscribed until it does.

**Unsubscribe.** Every newsletter, offer and welcome carries a link to `/unsubscribe?t=<token>` (one token per address). Opening the page changes nothing (mail programs open links to check them); its button unsubscribes, and "Subscribe again" undoes it. Where an email has no `{unsubscribe}`, a footer line with the link is added, so no campaign can go out without one. The same state is the switch in Settings → Privacy.

**Welcome emails** go out by themselves at three moments, each while its welcome is switched On (one at a time per moment): **joining** (sign-up, through the sign-up route; not when the account is held for approval), **subscribing** (the Settings switch, or subscribing again from a link), and **becoming a paid member** (the Razorpay checkout or webhook that moves the studio into a paid plan). His fourth, "people not subscribing", is sent by hand like a newsletter. A failed welcome is logged and never fails the sign-up or the payment.

**Where this departs from his file**
- Brands and Instagram brands are not offered as audiences: no email address is kept for them. "Registered by" is not offered: who registered an account is not recorded.
- `{uid}` is not offered: nobody has such an ID here. `{name}`, `{city}` and `{unsubscribe}` are.
- Opened and Clicked are not tracked (no tracking picture, no rewritten links). The table shows what is known: mails taken by the mail server, and failed. His average open rate on the Overview is replaced by mails still waiting.
- From is the mail server's address; the outbox has no other.
- His Email marketing sub-menu (Newsletters, Promotional offers, Welcome emails) is the page's tabs. A fourth welcome card was added for paid members.
- Only his Plain letter template is seeded: the other seven promise a Pro plan, a discount code and gigs that do not exist. The designer's blocks start without his sample products, prices, quote and pictures, which would go out as facts.
- Email HTML is stored for templates and campaigns: it is the email itself. (The site's pages still never store HTML.)
- Without headings, a CSV is read name-first or email-first, whichever the first row shows; his reader took email first while his dialog asked for name first.
- WhatsApp: his Offer template (a Pro plan, a code) is left out, and a picture is JPG, PNG or WebP (the CMS image store takes no GIF).

## Profile cards (0216), Sections (0218) and parts (0219)

Sir's 14 December Site page, after Menus and pages. Refused by the API unless the admin's role has **Content** (`app.require_cms('Content')`).

**What is real.** One tab per page: Shop, Movie Merchandise, Design Studio, Marketplace and Freelance gigs. The stage draws that page's own card component (`ProductCard`, `MarketCard`, `JobCard`, the merchandise and design-library cards) from the page's own records, read with the admin's session; "Card shown here" picks which record. His tools are the accent, background, button and title colours, roundness, title size and font, card size, photo fit, and which parts show. **Save design** stores the design, and the five site pages wrap their cards in it (`components/site/PageCards.tsx`, read with no session through `GET /v1/site/page-cards`). **Reset design** deletes it, and the page draws its own look again. With nothing saved, or a failed read, each page renders exactly as before. Save and Reset are in the admin audit log (`page_card.save`, `page_card.reset`).

**Sections (0218).** "Without sections | Sections" above the card. In Sections every band of the real card is outlined in its colour with his chip (name, ▲ ▼, Hide or Show, and a ⋮⋮ grip to drag it), a hidden band shows as "Hidden section", and "+ Add a section here" follows each band. The Sections list in the tools has the same rows with "(yours)" and "hidden", and "+ Add a section". Clicking a band, on the card or in the list, opens its panel: Section name, Background (with None), Roundness 0–30, Space above and Space below 0–40, Show this section, Move up, Move down, and Reset section (a card band: its own name, look and place in view again) or Delete section (one of yours). His "Add a section" asks for a name, where it goes and the first thing inside. A section of the admin's own holds up to twelve things (his text line, tags, button, picture, divider and space, each with his settings), and its text fills in `{title}` and `{price}` on every page, and `{city}` and `{seller}` on Shop, Marketplace and Freelance gigs, from each card's own record. Saved with the design (`design.sec`), the five pages draw their cards' bands in that order and look, a hidden band not at all, and the admin's sections among them (`components/site/CardSections.tsx`); a design that moves, hides, styles and adds nothing draws each card exactly as before. `app.page_card_sections_check` refuses anything the card could not draw: a band the page's card does not have, a band twice, an id that is not minted (`x` and 4–16 lowercase letters or digits), more than eight sections of one's own or twelve things in one, text past 200 characters (a button's past 60), a value past his sliders, and a picture that is not one the CMS stored (`/api/cms-image/<sha256>`).

The bands are each page's real card's, named in his words where his band and ours are the same thing:

| Page | Bands, top to bottom |
|---|---|
| Shop | Photo, Title, Made to measure, Seller and location, Price bar |
| Marketplace | Photo, Title, Seller and location, Condition, size and pieces, Price bar |
| Freelance gigs | Photo, role and pay; Gig title; Gig details; Tags and duration; Posted by; Buttons |
| Movie Merchandise, Design Studio | Photo, Tag, Name, Description, Price and meta line, Main button |

**Parts (0219).** His "Click any part of the card". With no part chosen the tools say so, and list every part of the card as a button (the keyboard's way in, and the only way to the rating, which no card draws). Clicking a part on the stage's card chooses it and outlines it; double-clicking also puts the cursor in its words. "Editing: <part>" then has, by part: **Text (all cards)** for the card's own fixed words, or **Text (this card only)** for words a card may have of its own, kept by the id of the real record the card draws; or one sentence saying where the words are changed instead. Then, for a part drawn as text, Font, Text colour, Size (9–40), Bold, Italic and Capitals; for a decoration, Fill colour, Corner roundness (0–40) and No fill. A part with an icon has **Icon or image**: one of his 32 icons or an uploaded picture, a size (10–48), Use default, and on a button "Picture fills the whole button". The rating has **Place the rating** (his places for that card), Show stars, Show number, Show review count, Star size and Star colour. Every part has **Show this part** (the same list as Show or hide parts, which now lists every part) and **Reset this part**. Saved with the design (`el`, `tx`, `ico`, `pos`, `rt`, `card`), the five pages draw it: each part's look and switch as CSS for that card only (`partsCss`), its words and icon through `components/site/CardParts.tsx`, which gives the card its own words and icons wherever the design says nothing. `app.page_card_parts_check` refuses a part the card does not have, a setting that part cannot take, words for a part that is the record's own fact, a rating on a card with none, an icon that is both one of his and a picture, a picture the CMS did not store, a value past his sliders, and more than 60 cards' own words.

| Page | Words for every card | One card's own words | The record's own (look only) | Decorations | Icons |
|---|---|---|---|---|---|
| Shop | Instagram seller tag, Brand tag, New tag, Made to measure | Title | Seller name, Seller type, City, Instagram handle, Price | Save button, Share button, Price bar, Cart button | both tags, Save, City, Handle, Share, Cart |
| Marketplace | none | none | Rent or sale badge, Title, Seller name, Seller type, City, Instagram handle, Condition, size and pieces, Price, Price unit | Save button, Share button, Price bar, Cart button | Save, City, Handle, Share, Cart |
| Freelance gigs | Pay, City and Availability labels, Portfolio button, WhatsApp button, Dashboard button | Gig title, Description | Role tab, Pay, City, Availability, Production house, Tags, Duration, Poster name, Poster type | Save button | Portfolio, Duration, Save, WhatsApp, Dashboard |
| Movie Merchandise, Design Studio | none | Name | Price, Meta line (and Badge, Tag, Sub-line, Description and Main button, whose words the item's own Edit card keeps) | none | Main button |

**Where this departs from his file**
- **Bands are the real cards'.** His sample cards are not the site's cards, so his band lists (for example Shop's separate Seller and Location and details) are not used where our card has one band for both. On Freelance gigs the role label and the pay, city and availability pills sit on the photo in our card, so they move with it.
- **"Space above" and "Space below" start at 0**, not his 6: they add space to what our card already draws, and the slider shows what is applied.
- **A picture inside a section is JPG, PNG or WebP**, not his GIF: the CMS image store takes those three. On the site, a picture not chosen yet draws nothing (the CMS shows where it will go).
- **A section's Button has nowhere of its own to go**, as in his file: a press is a press on the card, so on Shop and Marketplace it opens the item and elsewhere it does nothing. Where it should go is a question for sir.
- **Sections are not grouped by date.** Nothing in his Profile cards file groups sections by date, and "clearing" is his Reset section, Delete section and Reset design, which are built.
- A band this card has nothing in (a gig with no details) is not drawn on the site; the CMS shows it as "Nothing here on this card".
- **No card draws a rating.** None of the Shop, Movie merchandise or the Design Studio library keeps reviews (his sample cards' 4.4 and 86 reviews are not real). The rating's tools are built and saved, and the panel says in one sentence why nothing is drawn; there is nothing on the card to drag, so his "drag the rating" is not offered. The Marketplace and Freelance gigs cards have no rating in his file either.
- **A part that is the record's own fact takes no words here** (a price, a seller, a city, a gig's pay): the panel says it is changed on the record itself. His file lets any card's words be typed over; a price typed on a card would be a price nobody charges.
- **Marketplace cards take no words here.** A listing's words are its seller's, and a listing is named differently for each visitor (`own.` or `pub.`), so words kept for one card could not be matched to it on the page.
- **Movie merchandise and Design Studio**: the Badge, Tag, Sub-line, Description and Main button words are already each item's own (its Edit card, `cms_card_styles`), so the panel sends the admin there rather than keeping them twice. Only the Name takes this card's own words here.
- **Words are typed in the panel**, live on the card, rather than on the card itself: the card is the page's own component, and a double-click puts the cursor in the panel's box.
- **His icons** are his 32, from his file's paths. An uploaded picture is JPG, PNG or WebP (the CMS image store takes no GIF or SVG).
- **Starting values are read from the card as drawn** (its colour, size, fill and roundness), not his #111111, 14, #ffffff and 17, so a slider shows what is applied. Fonts are the card fonts above.
- **Reset this part also clears this card's own words**; his kept them.
- **One card's own words** are kept for at most 60 cards a page. Words kept for a record that is later deleted are drawn nowhere.
- `{title}` in a section of your own is the card's own words on Shop and Freelance gigs, and the item's name on Movie merchandise and the Design Studio library.
- His **Customise options** tiles are not built: no real card here has them.
- His Tailors and Components tabs are not offered: a workshop is never shown as a card on the site, and a component's card look is the existing Edit card on Components.
- Title fonts are the faces the site already loads (Inter, Instrument Serif, Antonio, JetBrains Mono) plus Georgia and the system face, so a saved font is one a visitor's browser has.
- On Design Studio and Movie Merchandise, a page design's colours win over a single card's Edit card colours (`cms_card_styles`). His file does not say which should win.
- Shop's home view draws its own rows rather than `ProductCard`, so the design shows on the store views (All, Instagram, Brands).
- A design is a closed set of keys checked by `app.page_card_design_check`: colours are `#rrggbb`, sizes are his ranges, and no CSS is stored.

## Page designer, Content pages and Live editing (0217)

Sir's 14 December Page designer (`/admin/pdesign?page=<id>`, opened from Menus and pages → Design page, and from Content pages), Content pages (Our content, after Movie Merchandise) and Live editing (Site, after Profile cards). All three are refused by the API unless the admin's role has **Content**. Every write is one row in the admin audit log (`page.create`, `page.publish`, `page.draft`, `page.unpublish`, `page.delete`).

**What is real.**
- **Page designer.** His three columns: Blocks, Layers and Page on the left; the page as the site draws it in the middle, at Desktop (full width), Tablet (768 px) or Mobile (375 px); the selected block's fields on the right, with move up and down, Duplicate and Delete, and repeated items with their own up, down and remove. The page is a size container (`app/site-blocks.css`), so the tablet and phone frames lay the page out exactly as a tablet and a phone do. Undo and Redo, Preview at each screen size, Save draft (takes a published page off the site) and Publish. His Page tab keeps the title, address, search title and search description, and his Look and feel: accent, background and font (Inter, Antonio, Serif). The blocks are his heading (hero), text, image, button, image and text side by side, cards, features, quotes, gallery, questions, call to action, spacer and divider, and a grid of real records ("Cards from the site": chosen Design Studio designs or Movie Merchandise products, drawn with those pages' own cards in the Profile cards design). Pictures are uploaded to the CMS image store.
- **Content pages.** His four figures counted from the pages (Content pages, Published, Drafts, Views as the site counted them), his table with each page's kind, and Design, Preview, Publish or Unpublish, Duplicate (a draft, `-copy` address) and Delete after "Are you sure?". "Add content page" is his wizard: a title, an address made from it when left blank, his starting layouts (Article, Lookbook, Guide, Landing, Blank), then the designer.
- **Live editing.** `/admin/live` is his sitemap (pages grouped by the menu that opens them, then other pages, then content pages, with "Find a page") beside the page as visitors see it, at Desktop, Tablet (820 px) or Mobile (390 px), with every word on it a place to type; his bar has the unsaved changes or the status, Undo, Discard, Save draft, Publish and Form editor. On the site, every CMS page (`/p/<address>`, and the policies when a CMS page stands for them) shows an admin whose role has Content an **Edit this page** button: the page's words become places to type, a bar says how many changes are unsaved, with Undo, Discard, Save and Done. Save keeps the page published, so visitors read the new words at once. Who may edit is the API's answer (`GET /v1/admin/cms/live/pages/:id` with the reader's session); everybody else is served the page exactly as before.
- **Sir's designed pages (0228).** The Home page (`/about`), About us (`/about/us`) and Innovations (`/about/innovations`) are drawn by the app in sir's own design. Until 0228 their sitemap entries were block pages with default sections, so Live editing showed a template that looked nothing like them, and publishing one replaced the designed page with it. Now Live editing opens the page itself in a frame (`<path>?words=edit`), at the same three sizes, and every text on it is a place to type; the bar is the same (unsaved changes, Draft or Published, Undo, Discard, Save draft, Publish) with "Open the page" in place of Form editor. Only words change: the design, pictures, counts and contact details are the page's own. The words are kept in `site_words` by page (`home`, `about-us`, `innovations`), one entry per text that differs from the design, keyed by the text's section and a hash of the design's own words (`apps/web/lib/site-words.ts`), so reordering a list moves nothing and a text whose design words change later stops matching instead of landing elsewhere. A saved text the frame does not draw is kept as saved, and Live editing says only that it is "not shown in this view of the page (for example inside a dialog, another tab or a later step)": it cannot tell a closed dialog from a changed design, so it does not claim either. Save draft keeps them from visitors; Publish shows them. The frame becomes an editor only when the API answers `GET /v1/admin/cms/live/words/:page` for the person signed in; anybody else asking for `?words=edit` gets the published page. Visitors read the words through `GET /v1/site/words/:page`. Writes are audited as `page.words_draft` and `page.words_publish`. Their old block addresses (`/p/home`, `/p/about-us`, `/p/innovations`) go to the designed pages.
- **Every page the app draws (16 December).** Sir: "live editing is working in 2 pages only". The other entries of his sitemap were still block pages whose starter words stood in for pages the app draws, so Live editing showed a template instead of the Shop, Plans and pricing and the rest. Now every CMS page the app draws opens as itself, the same way: Plans and pricing (`/plans`), Shop (`/shop`), Movie Merchandise (`/merchandise`), Marketplace (`/marketplace`), Freelance gigs (`/gigs`), Tailor network (`/vendors`), Size Universe (`/size-universe`), Measurements library (`/designer/measurements`), Made to measure (`/designer/made-to-measure`), Components (`/components`), Costume AI Research (`/research`), Community (`/graphic-designers`), Consult us (`/consult`) and Design Studio (`/studio/design-studio`). FAQ and Contact us are sections of About us: they open it at `#faq` and `#contact`, and their words are About us's. The list is `DESIGNED_PAGES` in `apps/web/lib/site-words.ts`; the API's own list in `apps/api/src/routes/cms-live.ts` must name the same pages, which a unit test checks. Only a page's own words are texts: listings, people, prices and counts are the app's records and change where they are kept, and Design Studio's group and card names are renamed in Menus and pages, so a name has one place to change it. Old block addresses (`/p/shop`, `/p/faq` …) go to the page the app draws. The pages the app does not draw stay block pages, and Live editing says where each shows: the policies at `/legal/*`; Help centre, Security and Consent forms at `/p/<address>` once published, found by visitors when a menu links to them.
- **About us in Live editing.** The About pages are fixed over the frame while being edited, so they scroll themselves and their nav sticks at the top of the frame. Before 16 December the nav sat over the page, measured under the studio bars the page covers, and only the first screen could be reached (sir's screenshot).
- **Nothing on the page acts while it is edited (18 December).** The frame is the real page signed in as the admin, so before 18 December a button in it still pressed: an order, a listing, a booking could be made from Live editing, and a link opened another page and left edit mode. Now one guard in `apps/web/components/site/Words.tsx` (the rules are `guardEvent` in `apps/web/lib/site-words.ts`) decides every click, key, submit and change before the page hears it: links are not followed, buttons, forms and the page's own fields do nothing, and only the texts take typing (a text inside a button types without pressing it; Enter finishes it). A control that only changes what is shown (a tab, a step, a dialog's opener or Close) carries `data-w-view` and still works, so the words behind it can be reached; `apps/web/unit/words-guard.test.ts` refuses a `data-w-view` on a handler that sends, saves, orders or navigates.
- **When the frame stops answering.** If the frame reloads or opens another page, Live editing says the page left edit mode, how many unsaved changes went with it, and offers **Reopen the page in edit mode**; Save and Publish are off until it is reopened. If a Save or Publish gets no answer in 5 seconds, the bar stops waiting and says nothing was saved.
- **Header titles and shared parts.** The page title and line in the header (`components/PageTitles.tsx`) are texts of section `head.title`, so they are typed over in Live editing and follow the page's words. Parts drawn on another page too follow that page's published words there: the Community heading on `/discussion`, the Merchandise tabs on `/merchandise/shop`, `/selected` and `/designs`, the Research panel on `/designer/research` and the onboarding dialog on `/designer/vendors` (`components/site/PublishedWords.tsx`). A dialog's title and the button that opens it are one text (Marketplace's My listings and Rental terms, Freelance gigs' Offer your services and Post a requirement), so renaming one renames both, and the dialog's spoken name follows.

**Where this departs from his file**
- His Pricing, Video, Contact form, Animated globe, Timeline, Numbers strip, Scrolling strip and Custom HTML blocks are in the palette as Coming soon and cannot be added: there are no plans to sell, no video host, nowhere for a form to send, and no figures the site keeps; and a page never stores HTML.
- His HTML export is not offered, for the same reason. "Show in the top menu" stays in Menus and pages, which owns the menus.
- His Testimonials are called Quotes and start empty; an empty quote, an empty heading and a picture nobody chose are not drawn on the site.
- A grid of records asks a visitor who is not signed in to sign in, because the Design Studio library and the merchandise catalogue are read with the visitor's own account.
- His four sample content pages, with their made-up view counts, are not added. His Landing layout has no Numbers strip. His wizard asks for a kind (article, lookbook, guide), because a content page here is one of the three.
- A site page (kind `page`) is taken off the site by unpublishing it, never deleted; only content pages can be deleted.
- Live editing changes words only. His in-place picture replacing, hover controls to move, copy or delete a block, his formatting bar and his "+ Page" are the Page designer's, the Form editor's and Menus and pages' jobs. A formatted text is drawn as it is and changed in the Form editor. A live save is refused when the page's sections changed since it was opened, so a stale tab cannot put an old design back. His sitemap's list of a page's sections is not drawn.

## The site's menus, pages, banners and announcements (0169)

**Menus**
- The menus stay the app's code (`apps/web/lib/studio.ts`). The CMS stores what an admin changed over them, keyed by the code key each item stands for: order, label, shown or hidden, deleted. Every link, address and test id (`menu-<k>`, `nav-<key>`, `studio-…`) stays the code's.
- Opening Menus and pages stores any code item not yet stored (`POST …/menus/sync`, keys only). Nothing stored, or a failed read, draws the code exactly.
- A code item the admin deletes is kept as removed, so it does not come back as new. An item the code gains later is drawn at the end of its list until the Menus page stores it.
- An item the admin adds has no code behind it: "Edit page" makes (or finds) its CMS page, and the item shows on the site only while that page is published.
- `lib/site-menus.ts` lays the arrangement over the code; `PageShell` reads it with no session and hands it to `StudioShell`.
- **The roles' own lists.** His menus are a costume designer's, which is also what a production house, a freelancer, cast, crew, directors and anyone without a role draw. A tailor's, a student's and an invited guest's lists are their own (preview36's): on those, the admin's hides and renames apply wherever the same key appears, and his order and added items do not.

**Pages**
- His page list is seeded as drafts with his default sections. A published page is at `/p/<address>` for anybody. Where the app has a coded page for the address (the policies → `/legal/<doc>`), the published CMS page is shown there instead, and the coded page is the fallback. The Home page, About us and Innovations are never replaced: their words are changed on the pages themselves (0228, above).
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
23. **Ratings on cards.** His Profile cards place a star rating on the Shop, merchandise and Design Studio cards, but nothing here collects reviews, so no card draws one (his 4.4 and 86 reviews are sample figures). The rating's tools are built and wait. Should buyers be able to leave reviews?
24. **A section's Button** (Profile cards ▸ Sections) has nowhere of its own to go, as in his file: a press opens the item on Shop and Marketplace and does nothing elsewhere. Where should it go?
25. **Email opens and clicks** are not tracked: that needs a tracking picture in every mail and rewritten links. Should campaigns track them?
26. **The Page designer's Coming soon blocks** (Pricing, Video, Contact form, Animated globe, Timeline, Numbers strip, Scrolling strip, Custom HTML) each need something we do not have yet: plans to sell, a video host, somewhere for a form to send, real figures. Which should come first?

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
