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
| About us | the "today / organised / growing" model redrawn with icons; reworded copy; the "16 Ideas" banner | About | todo |
| Demo Studio | 44 animated demos in 11 modules (41 named, 3 from his Components helper; his menu says 39). Each demo's words checked against the app at HEAD on 8 December and reworded to what it does: 40 drawn with a stage of sample content labelled "Demo · sample project" and an Open to the real page, 4 Coming soon with one honest line (Leads pipeline, Wish list, Proposal templates, MOU) | Frame | built (`/about/demo`, `lib/demo-studio.ts`, `components/about/demo/`) |
| Website fonts | every font on the site, area by area, with a replacement to try across the site | Frame | built |
| Resources | his card grid gains Size Universe and Website fonts | Frame | todo |
| Billing | his new Billing & Expenses app: sales (tax invoice, quotation, credit note), purchases (purchase invoice, debit note), expenses, products, cash and bank, reports, HSN codes | Operations | todo |
| Inventory | his new Inventory app: a catalogue sheet (category, product, brand, SKU, HSN, quantity, sizes), stock by admin, supplier, brand and category; lock the sheet; import and export | Operations | todo |
| Discussion room | chat rooms: a global forum and the team's own rooms, threads, unread counts | People | todo |
| Tailor Requests | a tailor directory with cards, catalogues, sending requests, tracking orders | People | todo |
| Freelance gigs | photo cards for crew and for requirements; profiles with references | People | todo |
| Marketplace | "CostumeAI Market": rent or buy, a booking with dates, a refundable deposit and damage cover; list an item; my listings; rental terms | Commerce | built (0178 `listing_bookings`; the studio view at `?tab=studio`) |
| Shop | Instagram sellers and Brands | Commerce | built (`?tab=instagram`, `?tab=brands`; 0178 `cms_brands.channel`; workshop catalogues at `?tab=workshops`) |
| My Library | folders of everything uploaded, saved or made, with storage used | Commerce | built (0178 `library_saves`; the preview36 folders at `?tab=saved`) |
| Plan a collection | redrawn: looks in the collection from Scene Studio; share to the team or WhatsApp; save to My Library | Commerce | built (0178 `collection_plan_versions`) |
| Pinterest mood board | open a board: every pin, enlarged, with a remark, pushed to the plan | Commerce | built (0178 pin `remark`, `plan_slot`; the 26 November boards at `?tab=reference`) |
| Send proposal | a paged A4 proposal editor (his toolbar, his paging), Compliance overview with a score ring, a contract checklist, a template library; tabs Prepare a proposal · Templates · Send · Drafts | Proposal | built (0182 the edited document on `proposals`; `/designer/proposal?tab=&project=`; the house's printed link is the saved document) |

## Who builds what

| Group | Branch | Migration |
|---|---|---|
| Frame, Website fonts, Resources, Demo Studio, joining | `web/studio-7-dec` | 0175 |
| About us | `web/s7-about` | none |
| Operations: Billing, Inventory | `web/s7-operations` | 0176 |
| People: Discussion room, Tailor Requests, Freelance gigs | `web/s7-people` | 0177 |
| Commerce: Marketplace, Shop, My Library, Plan a collection, Pinterest | `web/s7-commerce` | 0178 |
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
- Should his WhatsApp number +91-9730093536 be printed on the Marketplace and Shop pages?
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
### About
- Will real interviews (names and permission) replace the problem and change cards, so they can be shown as quotes?
- Will a pilot production measure hours saved, so the banner's Impact view can show real figures?
- Should "Find designers in {city}" filter the directory by city?
- Does he want a look book feature? His model and cast panel name one; the app reviews looks one by one.
- Is "Transcripts for YouTube links" acceptable in place of "Scripts from YouTube links"? YouTube's terms forbid downloading the video.
### Send proposal
- His AI chips are filled from the production's records here (introduction, budget table, dates), and no model writes. Does he want a model to draft proposal text, with the cost shown before it runs?
- The clause starter texts are plain starting words with blanks where his figures were (advance %, kill fee, arbitration city). Should a lawyer write the studio's standard clauses?
- Should a proposal go to people other than the production house (directors, team, community, as his Send tab lists)? Today it goes only to the house's contact.
- His Send attaches a PDF or Word file; the app mails a link to the printed proposal. Attach the file as well?
- Should downloads be counted ("9 downloaded")? Nothing records them today.
- Should per-person access (edit, comment, view) be built for a proposal, as his Access panel shows?
- His Approvals named people who sign off inside the studio; the app shows the real steps (saved, sent, opened, decided). Does he want an internal sign-off before sending?
- Upload a proposal: should an uploaded PDF or Word file be sendable to the house too?
