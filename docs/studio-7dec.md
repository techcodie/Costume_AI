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

## Who builds what

| Group | Branch | Migration |
|---|---|---|
| Frame, Website fonts, Resources, Demo Studio, joining | `web/studio-7-dec` | 0175 |
| About us | `web/s7-about` | none |
| Operations: Billing, Inventory | `web/s7-operations` | 0176 |
| People: Discussion room, Tailor Requests, Freelance gigs | `web/s7-people` | 0177 |
| Commerce: Marketplace, Shop, My Library, Plan a collection, Pinterest | `web/s7-commerce` | 0178 |

The rules are the ones `docs/cms.md` sets under "Adding to the CMS": his look exactly, every figure read from the database, rows keyed by identity, a refusal test for every CHECK, and a browser spec per group.

## Questions for sir (asked once, at the end)

Collected as the groups find them.
