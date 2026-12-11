# Sir's 7 December Studio file, built

**His file:** `CostumeAI Studio 7th dec.html`, 6,788,601 bytes, md5 `016f46092934177951cc757509cd0def`. It is not committed: 3.9 MB of it is 161 embedded pictures, and pictures do not go in the repo. The 4 December file it follows is md5 `f38c05bf…`.

## What changed since 4 December

Measured, not remembered: both files opened in a browser, every menu item clicked, and each page's text compared; the code compared function by function.

- **Nothing was removed.** Every function of 4 December is still there; 232 are new.
- His two embedded apps, **Scene Research** and **Projects & Characters**, are byte-identical to 4 December.
- **Three new embedded apps:** Billing & Expenses, Inventory, and a "16 Ideas" hero banner.
- **His stylesheet** gained 2,174 rules and 90 overrides (the top bar is slimmer). The 22 rules he dropped were his old Plan a collection layout. Copied as `app/studio.css`.

## His menu

| Where | 4 December | 7 December |
|---|---|---|
| About us | Services | **Demo Studio** ("Watch the whole studio work, demo by demo") |
| Shop | Fabrics, Trims & laces, Embroidery & zari, Accessories, Footwear, Jewellery, Costume rentals | **Instagram sellers**, **Brands** |
| Freelance gigs | Leads last | Leads second |
| Side menu | Size Universe under My Space | Size Universe under **Resources** |
| Side menu, Resources | — | **Website fonts** ("Fonts used on every page") |

## Pages

Status key: **built** (works on real data, tested), **next** (being built), **todo**.

| His page | What is new in 7 December | Group | Status |
|---|---|---|---|
| The frame | the new stylesheet, the menu above | Frame | built |
| About us | the "today / organised / growing" model redrawn with icons; reworded copy; the "16 Ideas" banner | About | built (every About claim checked against the app; his role-credited quotes shown as problems, not quotations) |
| Demo Studio | 44 animated demos in 11 modules (41 named, 3 from his Components helper; his menu says 39). Each demo's words checked against the app at HEAD on 8 December and reworded to what it does: 41 drawn with a stage of sample content labelled "Demo · sample project" and an Open to the real page, 3 Coming soon with one honest line (Leads pipeline, Wish list, MOU). Send proposal and Proposal templates were redrawn once his proposal editor was built (0182) | Frame | built (`/about/demo`, `lib/demo-studio.ts`, `components/about/demo/`) |
| Website fonts | every font on the site, area by area, with a replacement to try across the site | Frame | built |
| Resources | his card grid gains Size Universe and Website fonts | Frame | built (from his side menu) |
| Billing | his new Billing & Expenses app: sales (tax invoice, quotation, credit note), purchases (purchase invoice, debit note), expenses, products, cash and bank, reports, HSN codes | Operations | built (0176; GST is the rate typed on each line; nothing is emailed) |
| Inventory | his new Inventory app: a catalogue sheet (category, product, brand, SKU, HSN, quantity, sizes), stock by admin, supplier, brand and category; lock the sheet; import and export | Operations | built (0176; the lock is the server's; Excel export is a real .xlsx) |
| Discussion room | chat rooms: a global forum and the team's own rooms, threads, unread counts | People | built (0177; "active now" is a session seen in the last 5 minutes) |
| Tailor Requests | a tailor directory with cards, catalogues, sending requests, tracking orders | People | built (ratings from reviews, orders from purchase orders) |
| Freelance gigs | photo cards for crew and for requirements; profiles with references | People | built (0177 crew requirements; WhatsApp only to a stored number) |
| Marketplace | "CostumeAI Market": rent or buy, a booking with dates, a refundable deposit and damage cover; list an item; my listings; rental terms | Commerce | built (0178 `listing_bookings`; the studio view at `?tab=studio`) |
| Shop | Instagram sellers and Brands | Commerce | built (`?tab=instagram`, `?tab=brands`; 0178 `cms_brands.channel`; workshop catalogues at `?tab=workshops`) |
| My Library | folders of everything uploaded, saved or made, with storage used | Commerce | built (0178 `library_saves`; the preview36 folders at `?tab=saved`) |
| Plan a collection | redrawn: looks in the collection from Scene Studio; share to the team or WhatsApp; save to My Library | Commerce | built (0178 `collection_plan_versions`) |
| Pinterest mood board | open a board: every pin, enlarged, with a remark, pushed to the plan | Commerce | built (0178 pin `remark`, `plan_slot`; the 26 November boards at `?tab=reference`) |
| Design customizations and styling | a shop of garments to customise (photo, Customize with, price per piece, sizes, Make for), his design studio (garment, fabric, colours, prints, artwork, upload, text, embroidery, edit; front and back), Saved by folder, My designs | Customize | built (`/designer/styling`; 0180 shop fields on `cms_designs`, `design_customizations`, the `design_product` save; the try-on workspace at `?tab=workspace`) |
| Settings | his left list of eight sections: General (with what the studio calls you), Account, Plan & billing, Usage, Team, Privacy, Notifications, Integrations | Settings | built (0181 `call_name`; a connection the app does not have yet says "Not connected yet") |
| Send proposal | a paged A4 proposal editor (his toolbar, his paging), Compliance overview with a score ring, a contract checklist, a template library; tabs Prepare a proposal · Templates · Send · Drafts | Proposal | built (0182 the edited document on `proposals`; `/designer/proposal?tab=&project=`; the house's printed link is the saved document) |

## Compared with his design, page by page (8 December)

Every one of his 69 menu pages was screenshotted beside the app's at 1440x900, the app with the demo seed loaded. What that found and what changed:

- **His prototype opens a group's hub for many items it has not drawn** (Designer House, Sizes & Measurements, Schedules, Call sheets, Inventory under My Space; Measurements library, Made to measure, Tech pack, My Canvas, Mood board under Design Studio; most of Content Studio, Operations and Resources). The app has a working page for each; there is nothing of his to match.
- **The frame.** Pages built before his studio frame drew an older big title and a strip of notices above the page. They now draw his head line (icon tile, serif title, "group · descriptor", ✕ Close); the side menu stays folded to three items as his does; "Sample data" and a trial's days sit in his top bar; a stray "Saved" toast on every page load is gone.
- **Pictures.** His pages are full of photographs. Pictures are never committed, so the demo seed now loads his own from his file at seed time (tier T: the poster, the cast's faces, freelancers' faces and workroom photos, a few garments with no brand mark), and fills his 7 December pages with sample rows (tier U).
- **Menu.** Budgeting opens one production's budget, his page; it links to every production's and the plan.
- **Rebuilt to his design:** Design customizations and styling (his shop of customisable garments, 0180), Settings (his left list of eight sections, 0181), Send proposal (his document editor with the compliance checklist, 0182).
- **Second pass (8 December):**
  - his top bar is 46px in his 7 December stylesheet; the frame's sticky menu row and side menu still sat at the old 66px, so the row covered the first 20px of every page (an announcement's Dismiss could not be clicked) and left a gap above it. Every sticky offset is now written from one value (`--sv-bar-h`);
  - Send proposal opens on the current production's proposal, as his page opens in the editor; `?pick=1` lists every production;
  - Demo Studio: the Send proposal demo shows the editor as built, and Proposal templates is a demo with steps (41 drawn, 3 Coming soon);
  - the demo's Tailor Requests directory has six workshops (tier U adds five, rated only by stored reviews);
  - Scene Research's story arc printed every scene's slug under the chart, and on a spec script they collided; labels now print where they fit, always for the chosen scene, and each column names its scene on hover.
- **Third pass (8 December, sir: "the upper part of some pages takes half the screen"):** measured on all 69 pages, where a page's own work starts at 1440x900:
  - his two many-page files are separate pages: Made to measure, Moodboards (Pinterest mood board), Community and Measurement library no longer carry a strip linking the other three, and Production houses, Budgeting and Size Universe no longer carry his three-module bar; each is reached from his menu like any other page;
  - a page's guide band is closed until the head line's **Guide** opens it (remembered per page); the research tagged to a page shows in the head line; preview36's second heading under the head is a small label, not a second serif title;
  - Scene Studio's head is tighter in his frame (title 30px, not 46; the ask box and figures with less padding), and a new mood board's name, character and Create are one row;
  - a folded side-menu card keeps the open page's item in view;
  - the effect, measured before and after the guide and strip changes: on 16 older pages the work starts at 277px, not 341px.
- **Still different, and why:**
  - the crumbs row (Back · production · page) stays: it carries the production switcher his pages put inside themselves; seven specs and every production-scoped page read it;
  - the guide band under the head on older pages stays: it is his earlier design and each person can hide it;
  - Scene Studio keeps the upload control and the note on what the parser counts (and what a model does not) above the scene cards, where his cards come first;
  - Size Universe's chart builder and Movie Merchandise's Shop designs show what sir's CMS has published: nothing until an admin publishes his size charts and designs.

## Showing it on the live site

The designer demo sign-in is the development studio, which `pnpm demo:login` fills with the demo seed. After deploying, run it again on the server; for tier T, upload his file and set `DEMO_PICTURES_FROM` to its path (without it the tier says so and skips).

## Who builds what

| Group | Branch | Migration |
|---|---|---|
| Frame, Website fonts, Resources, Demo Studio, joining | `web/studio-7-dec` | 0179 |
| About us | `web/s7-about` | none |
| Operations: Billing, Inventory | `web/s7-operations` | 0176 |
| People: Discussion room, Tailor Requests, Freelance gigs | `web/s7-people` | 0177 |
| Commerce: Marketplace, Shop, My Library, Plan a collection, Pinterest | `web/s7-commerce` | 0178 |
| Customize: Design customizations and styling | `web/s7-customize` | 0180 |
| Settings | `web/s7-settings` | 0181 |
| Proposal: Send proposal | `web/s7-proposal` | 0182 |

The rules are the ones `docs/cms.md` sets under "Adding to the CMS": his look exactly, every figure read from the database, rows keyed by identity, a refusal test for every CHECK, and a browser spec per group.

## Questions for sir (asked once, at the end)

Collected as the groups found them.

### People
- Should a room be "Open to community" (shared with other studios), or is the Global forum enough?
- Should mood boards be shared across studios, so "Shared mood boards" has something to show?
- Who moderates the Global forum: should the CMS be able to hide posts and replies?
- Can "Busy" and "Away" come from a status a person sets? The app only knows "active in the last 5 minutes".
- May Post a requirement keep Starts and Skills (the card shows them, his form lacks them)?
- Should Track orders link to a page per purchase order, rather than the workshop's page?
### Frame
- Website fonts: a replacement changes the site for the person who picks it, in their browser (as in his file). Should an admin also be able to set the site's fonts for everyone?
- About and the 16 Ideas banner: quotes credited to job titles read as real testimonials; shown as what the studio is built to change until there are real quotes with permission.
### Commerce
- Payments: which gateway takes money for rentals and Marketplace purchases? Nothing is paid on the platform today.
- Damage cover (6%): who provides it — the platform, an insurer, or the owner?
- Refundable deposits: does the platform hold them, or the owner?
- "We review every listing before it goes live": should the CMS review switch be on by default?
- Should Marketplace owners be verified before "Verified ✓" shows on them?
- Shop: does CostumeAI take a commission, and should buyers pay Instagram sellers through CostumeAI?
- Should brands mark themselves as Instagram sellers, or only the admin team (the CMS form now has Sells on and the handle)?
- Should the WhatsApp number in his design be printed on the Marketplace and Shop pages?
- Should Shop products carry fabric, colour and embroidery options with prices, ratings and reviews, and a multi-item cart?
- Plan a collection: build his look workspace (story days, palette, lookbook document) and stored look numbers next?
- Pinterest: apply for a real Pinterest connection so pins can be imported?
### Operations
- Should an invoice or quotation be emailed from the editor? Today it is only marked sent.
- Should a payment be recordable by hand, or only by matching a bank statement line, as his app does?
- Low stock: his Billing app used stock ≤ reorder level, his Inventory app quantity < MOQ; the app uses quantity < MOQ on both. Which?
- Should the workshop stock (the old Master Inventory) join the new sheet, or stay separate?
- Should imported statement lines belong to one of the added bank accounts?
- Should a credit or debit note name the invoice it corrects?
- Document numbers restart each calendar year (INV-2026-0001). Follow the financial year (April) instead?
- The seller's name, address and GSTIN come from Account › Billing. Is that the right place?
### Customize (Design customizations and styling)
- His studio charges ₹120 a print, ₹250 an embroidery, ₹300 an all-over print and a surcharge per fabric. Should each product in the CMS carry its own charges, so the studio can total a price? Today it shows the product's price "from" and says the workshop quotes the rest.
- Should "Ship to merchandise" turn a saved design into a Movie Merchandise product of the production it is made for? Merchandise draws its own garments (T-shirt, hoodie, cap…), not a photographed blazer, so it is drawn and disabled.
- Should the shop's products also appear in the Design Studio library (they do today, as every published design does), or only here?
- Should saved designs be the studio's (as now: everyone in the studio sees them) or each person's own?
- His product pictures are cut-outs, so a colour tints only the cloth. Should the CMS ask for a transparent PNG for these products (it says so; it does not refuse a JPG)?
### About
- Will real interviews (names and permission) replace the problem and change cards, so they can be shown as quotes?
- Will a pilot production measure hours saved, so the banner's Impact view can show real figures?
- Should "Find designers in {city}" filter the directory by city?
- Does he want a look book feature? His model and cast panel name one; the app reviews looks one by one.
- Is "Transcripts for YouTube links" acceptable in place of "Scripts from YouTube links"? YouTube's terms forbid downloading the video.
### Demo Studio
- His Components demos showed hours, cost and era per type. Should types carry those fields, or is "pictures your studio adds" enough?
- Leads: should the admin CMS's New → Won pipeline become a designer's own board?
- Wish list: one list across shop, marketplace and freelancers with a running total? Today saves are separate.
- Should an MOU draft be built? Proposal templates now exist (Send proposal → Templates); an MOU does not.
### Settings
- Should a person be able to change their own role, as his "Change role" link suggests?
- Hindi and Marathi interface: wanted? Today the app is English only.
- WhatsApp, Google Drive and Google Calendar: which should be connected first?
- Should the team have seat limits per plan ("5 of 5 seats")?
- Two-step verification, Google sign-in, changing e-mail, deleting one's own account: needed?
- His privacy switches (training on projects, history, retention, marketing consent, public profile): which should be stored?
- Credit wallet and top-up packs, and yearly prices: are these planned?
### Send proposal
- His AI chips are filled from the production's records here (introduction, budget table, dates), and no model writes. Does he want a model to draft proposal text, with the cost shown before it runs?
- The clause starter texts are plain starting words with blanks where his figures were (advance %, kill fee, arbitration city). Should a lawyer write the studio's standard clauses?
- Should a proposal go to people other than the production house (directors, team, community, as his Send tab lists)? Today it goes only to the house's contact.
- His Send attaches a PDF or Word file; the app mails a link to the printed proposal. Attach the file as well?
- Should downloads be counted ("9 downloaded")? Nothing records them today.
- Should per-person access (edit, comment, view) be built for a proposal, as his Access panel shows?
- His Approvals named people who sign off inside the studio; the app shows the real steps (saved, sent, opened, decided). Does he want an internal sign-off before sending?
- Upload a proposal: should an uploaded PDF or Word file be sendable to the house too?

## The questions, decided (12 December)

Every question above now has an answer, so nothing waits on a reply before the app is used. **Built** means it works on real data and is tested. **Decided** means the app already does the answer, or the answer is "not now" and the app says nothing false meanwhile. **Needs sir** means only he can supply it: a business account, a number, a person's permission.

### People
| Question | Answer | State |
|---|---|---|
| Rooms "Open to community"? | No. The Global forum is the shared space; a room stays private to its studio. | Decided |
| Shared mood boards across studios? | Not now. The tab opens the studio's own boards and says so. | Decided |
| Who moderates the Global forum? | The CMS. Approvals › Forum lists the newest posts and replies; Hide and Show again each take a reason, kept in the audit log (0197). | **Built** |
| Busy and Away from a status a person sets? | Yes. "My status" in the Community head sets Available, Busy or Unavailable; people marked so show it, never "Active now" (0199). | **Built** |
| Post a requirement: Starts and Skills? | Kept: the form has Starts and the card shows Skills. | Decided |
| Track orders to a page per purchase order? | Yes: each order links to its own printed purchase order. | **Built** |

### Frame
| Question | Answer | State |
|---|---|---|
| Website fonts set by an admin for everyone? | No. A font change stays the person's own, in their browser; one admin choice would move every screen at once. | Decided |
| Quotes credited to job titles? | Not shown as testimonials until there are real quotes with permission. | Decided |

### Commerce
| Question | Answer | State |
|---|---|---|
| Payment gateway, damage cover, deposits, commission, paying Instagram sellers through CostumeAI | Business decisions, and a gateway needs a business account. Nothing is charged on the platform today, and no page says otherwise. | Needs sir |
| Listing review switch on by default? | Off by default. No page promises a review, so nothing false is shown while it is off; the CMS can turn it on. | Decided |
| "Verified ✓" on Marketplace owners? | Not until a seller is verified one by one. The Marketplace prints no badge. (The Shop's badge is true: a product shows only once its brand is Verified.) | Decided |
| Who marks a brand as an Instagram seller? | The admin team, in the CMS form. | Decided |
| The WhatsApp number in his design | Not printed until he gives the studio's real number. | Needs sir |
| Shop options, ratings, multi-item cart; Plan a collection workspace | Later. | Decided |
| A real Pinterest connection | Needs Pinterest to approve an app. Pins are added by link today. | Needs sir |

### Operations
| Question | Answer | State |
|---|---|---|
| E-mail an invoice or quotation from the editor? | Yes: "Save & e-mail" sends it to the party's e-mail with every line and the totals, and marks it sent. | **Built** |
| Record a payment by hand? | Yes: the editor's Payments card records cash, a cheque or a transfer, never more than is owed, and removes one made by hand. | **Built** |
| Low stock rule | Quantity below MOQ, on both sheets. | Decided |
| Workshop stock joins the new sheet? | No, they stay separate. | Decided |
| Statement lines belong to a bank account? | Later. | Decided |
| A credit or debit note names the invoice it corrects? | Yes: picked in the editor, printed on the note and in its e-mail; the invoice cannot be deleted while a note names it (0198). | **Built** |
| Numbers per calendar year or financial year? | Calendar year in the number (INV-2026-0001); every number stays unique. | Decided |
| Seller details from Account › Billing? | Yes. | Decided |

### Customize, About, Demo Studio
| Question | Answer | State |
|---|---|---|
| Per-product charges; "Ship to merchandise"; look book; MOU draft; leads board; one wish list; hours, cost and era per component type | Later. Each page says what it does today and nothing more. | Decided |
| Shop products in the Design Studio library; saved designs belong to the studio; ask (not force) a transparent PNG | As built. | Decided |
| "Find designers in {city}" filters by city? | Yes: the city link opens the directory already searching that city. | **Built** |
| Transcripts in place of scripts from YouTube links | Yes; YouTube's terms forbid downloading the video. | Decided |
| Real interviews as quotes; hours saved from a pilot | Need real people's permission and a pilot production. | Needs sir |

### Settings and Send proposal
| Question | Answer | State |
|---|---|---|
| Change one's own role? | No. A role is given by the studio's owner or an admin; raising one's own would bypass them. | Decided |
| Seat limits per plan ("5 of 5 seats")? | Yes: each plan has its seats, and inviting past them is refused with the plan's sentence. | Decided (built earlier) |
| Hindi and Marathi; 2-step verification, Google sign-in, changing e-mail, deleting one's own account; credit wallet | Later. | Decided |
| WhatsApp, Google Drive, Google Calendar | Each needs an approved app with that company; none is connected yet. | Needs sir |
| Privacy switches | Only what is stored is drawn. | Decided |
| A model drafting proposal text | Not until its cost is shown before it runs; the chips fill from the production's records. | Decided |
| Clause wording | Plain starting words; a lawyer should write the studio's standard clauses. | Needs sir |
| Should downloads be counted ("9 downloaded")? | Yes: the house pressing "Print or save as PDF" on the sent proposal is counted, and Sent says how many times; the studio's own prints are not counted (0200). | **Built** |
| Can the house open the proposal it was sent? | Yes: the mail's "Open the proposal" link, and the same link in the house's workspace, open the proposal as it was sent. Before this the house was refused there. | **Built** |
| Other recipients, attachments, per-person access, internal sign-off, sending an uploaded file | Later. The proposal goes to the house's contact as a link to the printed proposal. | Decided |
