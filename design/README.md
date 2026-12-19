# design/ — the approved prototype, as approved

This is the HTML prototype. It is committed **unchanged**:
same filenames, same directory shape, same 1,557 inline `style=""` attributes.
Nothing here has been tidied, split, reformatted or "improved". If it looks odd,
that is what the approved artefact looks like, and knowing that is the point.

**Do not edit these files.** They are a reference, not a source tree. The design
is the input to `apps/web`, and `apps/web` is where changes happen. If the
prototype is wrong about something, the fix is a note in this README and a
different decision in `apps/web` — see *Where the built app already departs from
this*, below.

---

## READ THIS FIRST: the design's central claim about how this works is wrong

The prototype's Scene Generator says the AI *"builds the scene-by-scene breakdown
automatically."* Its sidebar panel says *"Scene → characters → emotions →
garments → budget → tailors. Six steps, fully automated."*

**It does not, and it must not.**

A deterministic parser finds the scenes. It finds scene boundaries, scene
numbers, page ranges, eighths, and the speaking-character roster — with margin
rules, format profiling and a test corpus behind it. **No model is consulted for
any of that, ever.** The LLM is asked for two things only: a mood tag and a
costume brief, on a scene the parser has already found and bounded.

This is the governing rule of the whole project, stated in `CLAUDE.md` as *"the
parser is the product, the LLM is a garnish."* The reason is not architectural
taste:

> A costume director who finds one missing scene stops trusting the tool
> permanently.

A parser that misses a scene is a bug you fix once. A model that misses a scene
is a tool nobody can ever rely on, because there is no version of "the AI reads
your script" that comes with a guarantee. The deterministic pipeline is the
product's entire claim to being trustworthy, and the prototype gives that credit
away in a sentence.

**Why this is a trap and not just an inaccuracy.** Everything else on this page
is ordinary drift — a fabricated count, a stock photo, a missing error state.
You see those and fix them. This one is different: it does not look like a bug,
it looks like a product description. Build a screen that presents the breakdown
as AI-generated and you have not merely mislabelled it — you have established
that the AI is what finds scenes, and the next feature that needs scene-level
data will reasonably be pointed at the model too. The claim licences the
architecture. That is how a garnish becomes the product.

So: **never label deterministic parser output as AI-generated, on any screen.**
Where a page shows both, say which is which. `apps/web/components/ScenePanel.tsx`
already does this — model-written text carries a provenance line naming the
provider, model and date, and parser output does not, because it does not need
one.

### The same claim, twice more

The rule above is the first of three, and they are the same rule. Each was
learned separately, at cost, and each one licences an architecture — so each is
written down before the screen that would give it away.

**2. THE AI DOES NOT COST THE WARDROBE.** The budget is the parser's cast
structure times the production's own rates: how many costumes, for which
characters, worn in how many scenes, and which characters are principal. The
model's itemisation was measured and covers about **half an outfit** — 4.2
garments of the ~8 in one — so costing from it understated the wardrobe by
roughly half, always, in one direction. A systematic error does not average out
across a production and nothing on screen announces it. The total is now
identical to the rupee across three consecutive derivations; the model's garment
list is shown as DESCRIPTION beside it, with how many draws agreed on each item.
See `docs/parser-design.md` §9.

**3. THE AI DOES NOT COUNT THE SCRIPT.** Scenes, characters, locations, pages,
eighths, INT/EXT, DAY/NIGHT — every one of these is counting, and the parser
counts them exactly. There is no version of these numbers that a model produces
better, and a summary page that says "the AI generated this" hands away the one
property that makes it worth reading: **every line is checkable.**

This is the same trap as the first, one step further out. A production summary
looks like the natural place for a model — it is a page of prose-shaped facts —
and the moment it is labelled AI-generated, the next feature needing a count
gets pointed at the model too. It is arithmetic over a parse. Nothing on that
page comes from a model unless it is asked for by name and rendered as visibly
model-written.

The other six departures below are the ordinary kind.

---

## What each file is

| File | Size | What it is |
|---|---|---|
| `uploads/costume-cms-7dec.html` | 190 KB | **Sir's admin panel, 7 December 2026 ("Costume CMS 7th dec").** Twenty-six pages in eight groups, plus Login geography, a page editor and a Measurements library. Every number in it comes from a random generator. Built for real at `/admin`; `docs/cms.md` tracks it page by page. |
| `uploads/costume-cms-7dec.styles.html` | 19 KB | Not a design: the four `<style>` blocks the file above has once its script has run, captured in cascade order. `app/cms.css` is copied from it by `scripts/studio-css.mts --prefix cms --fence-elements --wrappers 'root\|app\|rt\|mn'`. |
| `uploads/fashion-law-library-16-dec.html` | 460 KB | **Sir's Fashion Law Library, 16 December 2026.** A whole app of its own: eleven plain-language books (202 chapters) on Indian design, copyright, trade mark and GI law, an index and reader, questions answered from tagged chapters, a seven-step design filing dossier, Protect and enforce (rights compared, which fits, roadmaps, a notice letter), a glossary and Saved. Built at `/fashion-law` and Students ▸ Fashion Laws; `scripts/fashion-law-extract.mts` generates the app's books and fixed words from it. |
| `uploads/preview36.html` | 1.6 MB | **The design, since 16 November 2026.** preview25 plus eleven layers: a regrouped menu and six themes, a full-page Project Setup, a fuller Billing, the knowledge base, Shop, Discussion room, Freelance gigs, an assistant and a research panel, Image workspace, Video transcription, Library, and Plans & pricing. Open it in a browser directly and pick a role. See "preview36" below. |
| `uploads/preview25.html` | 1.2 MB | The design from 14 to 16 November 2026. Kept because Update 3 and the section below cite its line numbers. Everything in it is also in preview36, at the same line numbers up to 6049, with its colours moved onto theme variables. |
| `uploads/preview22.html` | 1.1 MB | The design from 12 to 14 November 2026. Kept because Update 2 and the README section below cite its line numbers. Everything in it is also in preview25, at the same line numbers up to 5946. |
| `uploads/preview17.html` | 798 KB | The design before that. Kept because earlier documents cite its line numbers. Where the files disagree, the newest is the design. |
| `CostumeAI Studio.dc.html` | 615 KB | The design tool's own wrapper. A thin `<x-dc>` host element that loads `support.js`. Same design, wrapped in editor scaffolding. |
| `support.js` | 68 KB | The wrapper's runtime. Belongs to the design tool, not to us. |
| `.thumbnail` | 25 KB | WebP preview image the design tool generated. An export artefact; nothing references it. |

To see the design: open `uploads/preview36.html` and click a role card
("Costume Designer" shows the most; "Tailor" shows the workshop side). Ignore
the wrapper, the runtime and the thumbnail unless you are curious about the
tool; they belong to preview17.

### One file was deliberately NOT committed

`uploads/pasted-1786523862327-0.png` — 950 KB, 1200×1869. It is a screenshot of
an unrelated film-review site ("REWIND", a Dune title page), pasted into the
design tool as reference and never used. **It is referenced zero times by either
HTML file** (verified by grep on both), so excluding it changes nothing about how
the design renders. It stayed out to keep a 950 KB binary out of the history;
whether it comes back under Git LFS is Ritik's call and is open.

---

## preview22 — the current design (12 November 2026)

The teacher gave us this revision of preview17 on 12 November 2026 as the new
reference. It is one file of 15,884 lines (md5
`d97ac700662c34dd4986f6010e9c768a`), committed unchanged like the rest of this
folder.

It opens on a sign-in screen. Click a role card to enter as that role. The
file's own script keeps the role in `localStorage` (`cai_session`), so use
**Sign out** at the foot of the sidebar to switch roles.

### What changed

The file is preview17 with five layers added after it. Each layer is marked
`PREVIEW 18` … `PREVIEW 22` in both the CSS and the JS.

| Layer | CSS line | JS line | What it adds |
|---|---|---|---|
| 18 | 5233 | 14233 | The look: Prussian blue and ochre on cream, solid buttons, no gradients. Sign-in with eight roles, each with its own menu. Designer House, the production-house portal, the cast portal, look review with markers |
| 19 | 5545 | 14661 | The project workspace with tabs, the formatted script, budget analytics, project chat, send-to-team, the Tailor Desk, the glossary, in-app Back, and the shared `.u-*` building blocks |
| 20 | 5705 | 15155 | The top **Menu** bar: three dropdowns (People, My Library, Create), then Movie Merchandise, Freelancers and Costume Marketplace. Also menu-access grants, the Production House Directory with profiles, and the Proposal tab |
| 21 | 5800 | 15321 | Tailor Desk v2 (request cards, gallery, services, clients, vendors) and the cast space v2 (projects, size chart, co-stars, gallery, measurements, moodboards) |
| 22 | 5895 | 15608 | Students: sign-up with a college ID card, the student top menu and sidebar, the assignment split-screen, Scene Studio for students, closet, prints and styling. The ochre **Students Workspace** corner button, shown to designers only |

**The look, as values.** The base `:root` is at line 11. The layer-18 `:root`
at 5235 overrides it, and so does `:root{--shadow-3d:none;--shadow:none}` at
5950.

- **Colours:**
  - page `#efe8d8`, panel `#faf5e8`, raised `#fffdf5`
  - rules `#d9c9a3` and `#c9b78e`
  - Prussian ink `#1b3a5c`, then `#254a75`, hover `#2d5179`, pressed `#0f2743`
  - ochre `#c48a2c` and `#9c6c1f`, soft `#f3e6cc`
  - muted text `#8a6e3a`, `#a68b56` and `#7b7461`
  - good `#3f6b4a`, bad `#9b3b22`
- **Type:** Fraunces for titles and large figures, Inter for everything else,
  JetBrains Mono only for small machine values.
- **Corners and shadows:** 10–11px corners on controls, 14–20px on panels and
  cards. No shadows.
- **Shared building blocks:** `.u-head`, `.u-panel`, `.u-kicker`, `.u-badge`,
  `.u-stats`/`.u-stat`, `.u-cards`/`.u-card`, `.u-empty`, `.u-split`,
  `.u-crumbs`, `.u-table` and `.u-select`, at lines 5356–5393.

**The navigation, by role.** `ROLE_NAV` decides which sidebar items each role
sees. It is defined at 14296 and rewritten at 14801, 15331 and 15642.

The designer sees four sidebar groups:

- **MY SPACE:** Designer House, Designer Home, Tailor Requests
- **WORKSPACE:** Dashboard, Projects, Scene Studio, Content Studio, Characters,
  Sizes & Measurements
- **PRODUCTION:** Production House Directory, Content Types, Budgeting, Tailor
  Network
- **INSPIRATION:** Moodboards, Reports, Settings

The designer also gets the Menu bar across the top. A cast member sees four
items and Settings. preview17's flat "Workspaces" row is gone, and what it
reached now sits in the Menu bar.

### New sections

Each new section is an empty container (lines 11298–11334) that a render
function fills.

| Section | Label | Drawn by |
|---|---|---|
| sign-in | role cards and the five sign-up questions | `#authGate` 11493, `renderAuthRoles` 14382 |
| `sec-designer-house` | Designer House | `renderDH` 14825; the project workspace `renderPW` 15280 |
| `sec-ph-portal` | Productions (the production-house role) | `renderPH` 15038 |
| `sec-cast-portal` | My Projects (cast) / Look Reviews (director, crew) | `renderCast` 15514 |
| `sec-cast-gallery`, `sec-cast-measure`, `sec-cast-mood` | My Gallery, My Measurements, My Moodboards | `renderCastGallery` 15569, `renderCastMeasure` 15558, `renderCastMood` 15587 |
| `sec-tailor-desk` | Tailor Desk (tailor) / Tailor Requests (designer) | `renderTD` 15403 |
| `sec-budget-analytics` | Budgeting — analytics across projects | `renderBA` 15073 |
| `sec-glossary` | Glossary | `renderGlossary` 15139 |
| `sec-role-home` | Home (crew, freelancer) | `renderRoleHome` 14650 |
| `sec-st-*` | Students: Assignments, Scene Studio, Closet, Prints, Styling, Patterns | 15723–15866 |

Projects (`renderProjects` 14489), Production Houses (`renderHouses` 15213)
and Reports (`renderReports` 15060) are redrawn by script as well. For those
three, what shows on screen is the render function's output, not the static
markup.

### The departures still apply

Everything under *Where the built app already departs from this*, below,
holds for preview22. preview22 repeats most of what those rules refuse:

- invented counts in the sidebar (Projects 12, Sizes & Measurements 18,
  Tailor Network 24)
- 362 photographs loaded from images.unsplash.com
- "Scene Studio · AI Costume Breakdown" and "Run AI Analysis"
- "Verified" on tailors (21 occurrences)
- actors' phone numbers, Instagram handles and follower counts
- "Live sync", "Pinterest Moodboard" and "Six steps, fully automated"

Take its layout, order, labels and look, but never its data or its claims.

---

## preview25 — the current design (14 November 2026)

The teacher gave us this revision on 14 November 2026. It is preview22 with
three layers added after it: 16,545 lines (md5
`503bb4b5476abd594da63ec8e3fa69f8`), committed unchanged. Lines 1–5946 are
identical to preview22, so every line number in the preview22 section above
still holds for the CSS; the JS of layers 18–22 moved down by about 165 lines.
The look (colours, type, corners, shadows) is unchanged from preview22.

### What changed

| Layer | CSS line | JS line | What it adds |
|---|---|---|---|
| 23 | 5947 | 16011 | **Designer House = Designer Home merged.** A projects strip, then the tabs Overview · Projects · Team hierarchy · AI Research, with "Prepare a proposal". A project profile with the tabs Team members, Cast, Locations, Songs, Scenes, Budget, Proposal, Vendors, Tailors, Brand deals, Merchandise, Glossary, Production house (`projectProfile` 16094). The Operations group (Billing, Courier Partners, Inventory, Patterns) moves into the designer's sidebar (markup 6161). The floating Students button is removed; "Students Workspace" is a sidebar item instead (6144) |
| 24 | 5977 | 16141 | **The designer's tailor profile, rebuilt.** The tabs become Catalogue · Measurement Guide · Measurement Glossary · Moodboard · Patterns Library · Raw Material · Inventory · Budgeting · Shipping (`TP_TABS` 16357). A "Working on" project bar above the tabs (`openTailorProfile` 16160). Everything a tab sends becomes a request in the tailor's inbox (`tpRequest` 16155). Tailor Desk gains **Cost breakup** (`COST_HEADS` 16287, `costHTML` 16292). The students' assignment draft becomes a paged, Word-like editor (16303–16347). Students Workspace leaves the designer's sidebar (16147) |
| 25 | 6050 | 16351 | **No Clientele tab on the designer side** (the tailor owns it). The Measurement Guide is per character, per garment type (`GARMENT_MEAS` 16360, `tpGuide` 16365). Raw Material gets a Vendor column and two lists, "We are sending" and "Tailor to arrange" (`tpRaw` 16389). **The tailor's admin desk:** Clientele split into "From CostumeAI" and "Private" (`clienteleHTML` 16456), Vendors as buy-from / sell-to (`vendorsHTML` 16467), Team of karigars (`teamHTML` 16474), a Notepad with project/scene/character/assignee tags, voice typing and lock-to-PDF (`notesHTML` 16481, `notePDF` 16503), and Proposals with a live preview and PDF (`tProposalHTML` 16510). The tailor's sidebar gains a **Workshop** group (markup 6155) and a top bar of Articles · Glossary · Notepad (6253–6255) |

### The two sides of the Tailor Network

**The designer's side** is `sec-vendors-page` (markup 10710): the library of
workshops, then `#tailorProfileView` (10729) with the hero, the nine tabs and
the "Working on" bar. Each tab is drawn by a function:

| Tab | Drawn by | What it does |
|---|---|---|
| Catalogue | `tpCatalogue` 16177 | The workshop's products with category chips and a PDF |
| Measurement Guide | `tpGuide` 16365 | Project · scene · shot, then one card per chosen character with garment-type tabs (Trouser, Jeans, Jacket, Shirt, T-shirt, Hoodie, Blazer, Casual blazer, Tuxedo, + your own) and that garment's measurement points; values prefilled from the cast's size chart; an image per character; "Send N measurement guides" |
| Measurement Glossary | `tpMGlossary` 16187, figure `mgFigure` 16185 | Numbered rows (measurement · how we measure) beside a numbered figure, or an uploaded chart; "Log & send" |
| Moodboard | `tpMood` 16198 | Pick pins from the moodboard and project looks, lock them, caption each with project · scene · character · note, send |
| Patterns Library | `tpPatterns` 16217 | Project · character · garment · sizes · file; each pattern gets a reference code `PT-…`; Download and Message per row |
| Raw Material | `tpRaw` 16389 | Two lists, "We are sending" and "Tailor to arrange": image · material · qty · unit · vendor · notes; share with the tailor, with admin, or with the team |
| Inventory | `tpInv` 16237 | "Inventory we have" and "Inventory we're sending"; move an item across; send |
| Budgeting | `tpBudget` 16252 | Rows of project · scene · character · looks in scene · garments · budget per garment · total; send |
| Shipping | `tpShip` 16274 | Pickup from the tailor's address, deliver-to, box size and weight, courier choice, pickup date and slot, a label preview; shipments list |

The designer also sees **Tailor Requests** (`sec-tailor-desk` as a designer,
`renderTD` 16429): every request sent, with the tailor's replies, in Requests ·
Gallery · Orders board.

**The tailor's side** is the same `sec-tailor-desk`, signed in as a tailor
(`renderTD` 16429, tabs `TD_TABS_T` 16428): Inbox · My Gallery · Orders board ·
Clientele · Vendors · Team · Notepad · Proposals · Cost breakup · Services &
categories. The request card is `tdCard` 15542 and the open request is
`tdRequestView` 15550 (conversation, attachments, status, the looks in the
request). Manual jobs come from `openJobForm` 15568; the gallery's product
form is `openProductForm` 15593 and its PDF `printGallery` 15606; services and
categories are `profileEditor` 15619. The tailor's sidebar items alias into
these tabs through `SEC_ALIAS` (16412) and `ROLE_NAV.tailor` (16415).

### The departures still apply, and two more

Everything in the preview22 list above holds here too (the file still loads
its photographs from images.unsplash.com, still says "Verified", and still
invents counts). Two things specific to these layers:

- The shipping tab's courier prices are arithmetic on made-up constants
  (`COURIERS` 16273) and its AWB is the clock (`tpCreateShipment` 16283). A
  built shipping screen shows a price only when someone entered one, and a
  tracking reference only when the courier issued one.
- The seeded tailor data (`seedTailorAdmin` 16403) carries phone numbers and
  people's names. They are the prototype's inventions; nothing of them is
  copied.

---

## preview36 — the current design (16 November 2026)

The teacher sent this revision on 16 November 2026 as the complete design. It
is one file of 18,327 lines (md5 `3f31cae919c6221ad6dd135ac4c743ba`),
committed unchanged: preview25 with eleven layers added after it, marked
`PREVIEW 26` … `PREVIEW 36` in the JS.

What it changes in preview25's own lines is small:

- 1,091 lines move a colour onto a theme variable whose fallback is the colour
  the line had, so the default look keeps its colours.
- The research panel is renamed "Costume AI Research".
- A Google Fonts link loads the faces the new themes use.

Line numbers up to 6049 are preview25's. Layers 26–28 have no CSS marker of
their own: their 158 lines were added at the end of the layer-25 block, which
now ends at 6259. Layers 29–36 are marked in the CSS.

### The look

The default colours and fonts are preview25's. There are six themes, picked
from swatches in the sidebar: Prussian & Ochre (the default, no attribute),
Studio, Mist, Atelier, Noir and Pastel, defined in `html[data-theme="…"]`
blocks at 6294–6299 and 6360. Their fonts (Manrope, DM Sans, Jost with
Playfair Display, Inter, Nunito) apply only inside a theme.

Layers 30–35 also restyle shared parts in every theme:

- an icon on every sidebar item, a collapsible sidebar and collapsible groups
- tab bars that stay in view while scrolling
- a banner with a short guide at the top of each section
- flat buttons tinted with the theme colour, and dark pill buttons with a
  round icon (layer 33, CSS 6456–6625)
- a top menu with a centre button and a colour for each level

### What changed

| Layer | CSS line | JS line | What it adds |
|---|---|---|---|
| 26 | in the layer-25 block | 17165 | The sidebar regrouped into My Space · Resources · Operations · Inspiration; Dashboard leaves the designer's menu. **Billing** with Purchase bills, Sales bills, Purchase orders, Vouchers, Expenses and Bank statements: upload a bill as an image or PDF and tag it, or fill a template (`renderBilling` 17184). **Freelancer portfolios** with About, Messages and Hire (`renderFreelancers` 17239) |
| 27 | in the layer-25 block | 17268 | **A full-page Project Setup**: details, script PDF, team with a timeline, cast, locations with a Google Maps link, songs, scenes, merchandise, brand deals and budget; a project banner with a cast carousel; team cards with call, WhatsApp and message; the hierarchy (`renderDH` 17301) |
| 28 | in the layer-25 block | 17388 | KYC documents for the team (Aadhaar, GST certificate, PAN), the script viewer in a side pane, songs with a YouTube reference and audio, the map box, the merchandise planner, brand deals with the line of dialogue that carries the brand, and fees with GST and a PDF on letterhead |
| 29 | 6260 | 17524 | **Articles & knowledge**: articles, links, e-commerce sites, glossary, videos and reference images (`renderKnowledge` 17575). **Shop**, with saved items and a cart sent as a purchase order (`renderShop` 17665). **Discussion room**, with groups and image approvals (`renderRoom` 17694). The themes (`setTheme` 17527) |
| 30 | 6316 | 17734 | Sidebar icons (`decorateNav` 17741), the sticky sub-menu, section banners with a guide (`renderBanner` 17784), the **Ask Costume AI** assistant with voice and "book a call" (`aiToggle` 17797), a Scripts tab, the Pastel theme |
| 31 | 6369 | 17860 | Theme swatches in the sidebar; **Costume AI Research** in the top menu, with web sources, citations and export to PDF, HTML, DOC and PPT (`crToggle` 17873); "Prepare a proposal"; Size Universe; the merchandise studio's planner (`renderMerch` 17945) |
| 32 | 6421 | 17964 | **The merchandise editor**: print library, versions, garment and print colour, placement, embroidery, print type, pieces per size, cost per piece and mockup notes (`renderEditor` 17997) |
| 33 | 6456 | 18014 | Top-menu changes (a Proposal button, Freelancers under People), dropdown arrows, the collapsible sidebar, and the button restyle (33b–33e) |
| 34 | 6626 | 18046 | **Customer care** with training videos, **Leads** (`renderLeads` 18073), freelancer cards, production-house cards with a profile (`openHouseProfile` 18052), sidebar groups that collapse |
| 35 | 6694 | 18133 | A slimmer top menu: People removed, Community and Freelance gigs added; the care strip under the menu |
| 36 | 6705 | 18152, 18225 | **The Inspiration board** (Content types; `renderInsp` 18165), **Video transcription** (`renderVT` 18181), **Library** (`renderLib` 18200), **Plans & pricing** (`renderPricing` 18209), **Image workspace** (`renderIW` 18238), the gig detail page and the shop's product view |

### The navigation, by role

The designer, as the page draws it once every layer has run:

- **Sidebar.** *My Space:* Designer House, Tailor Requests, Video
  transcription, Projects, Scene Studio, Characters, Sizes & Measurements, Size
  Universe, Discussion room, Budgeting. *Design Studio / Create:* My Canvas
  (Content Studio), Movie Merchandise, Mood board, Pinterest board, Made to
  measure, 3D design & styling, Tech pack creator, Measurements library.
  *Operations:* Billing, Courier Partners, Inventory, Patterns, Reports.
  *Resources:* Production House Directory, Tailor Network, Articles &
  knowledge, Clients, Vendors, Image workspace. *Inspiration:* Content Types,
  Settings.
- **Top menu.** My Library (Closet, Brands, E-Commerce, Articles, Glossary) ·
  Design Studio (Pinterest Moodboard, Made to Measure, Measurements Library, 3D
  Design & Styling, Tech Pack Creator) · Merchandise · Community · Costume AI
  Research · Marketplace · Shop · Freelance gigs · Proposal.
- **Under the menu.** Customer care · Post a lead · Library.

Every role's `ROLE_NAV` now ends with the same eight sections: Articles &
knowledge, Discussion room, Size Universe, Freelance gigs, Video
transcription, Library, Plans & pricing and Image workspace.

### New sections

| Section | Label | Drawn by |
|---|---|---|
| `sec-knowledge` | Articles & knowledge | `renderKnowledge` |
| `sec-shop` | Shop | `renderShop` |
| `sec-discuss` | Discussion room | `renderRoom` |
| `sec-size-universe` | Size Universe | nothing yet: the page says it "is reserved and will be built next", under three headings (Size guides, Body types, Conversions) |
| `sec-leads` | Freelance gigs | `renderLeads` |
| `sec-vtrans` | Video transcription | `renderVT` |
| `sec-library` | Library | `renderLib` |
| `sec-pricing` | Plans & pricing | `renderPricing` |
| `sec-imgws` | Image workspace | `renderIW` |

`sec-content` keeps its id and becomes the Inspiration board (`renderInsp`).

To open one with Playwright: load the file from `file://`, block every request
that is not `file:`, then `page.evaluate(() => enterDemo('designer'))` and
`page.evaluate(() => showSection('<id>'))`.

### The departures still apply, and these are new

Everything listed for preview22 and preview25 holds. New in these layers:

- More invented counts: Designer House 4, Projects 4, Scene Studio 8,
  Characters 8, Sizes & Measurements 8, Billing 6, Production House Directory
  6, Tailor Network 24, Closet 28, Brands 12, Assignments 4.
- The Tailor Network is still labelled "Verified workshops" (`SECTION_META`).
- Simulated work shown as done. A transcript is made up from the video's title
  (`vtRun`); a generated image is a drawing made from the prompt's words
  (`iwGen`); the assistant answers from keyword matches (`aiReply`); the image
  library shows sample pictures for Freepik and Envato, as its own toast says.
- Placeholders shaped like business facts: plan prices of ₹999, ₹2,999 and
  ₹5,999 with storage and image limits (`PLANS`), a customer-care number
  +91 98200 00000 and two email addresses (`CARE`), and the training videos'
  running times (`TRAIN`).
- KYC uploads (Aadhaar, PAN) sit in page state. A built screen treats them as
  sensitive personal data.

---

## The pages that exist in the design

This section maps **preview17**. Its sections are all still in preview22,
which adds the ones listed above.

The prototype is a single file with 18 top-level sections, switched by
`goSection(name)` which shows `#sec-<name>`. The sidebar's 13 items reach 12 of
them — Settings has no section at all — and a second "Workspaces" switcher lower
down reaches the remaining 6.

### Where this stands — updated by the prototype parity build (2026-11)

**Every section of preview17 is now built, Content Studio included, and nothing in the
sidebar or the Workspaces bar is disabled.** That build was planned against preview17 and
finished the day preview22 arrived; preview22's five added layers (roles and sign-in, the
project workspace, the top Menu bar, Tailor Desk v2 and cast space v2, the student layer) are
not built by it, and its theme gives buttons raised shadows where preview22 says none. The build reversed two earlier refusals (D1, D2):
Content Studio exists as a **script library and reader** — every script in the organisation,
the parser's scenes and pages, a logline a person types, the book reader — and it **writes
nothing with a model**; AI controls elsewhere (Research notes, Hair & Makeup) are disabled and
say "not connected yet". New routes: `/designer/*` (seventeen screens), `/students/*` (every tab),
`/graphic-designers`, `/marketplace`, `/characters/[id]/*` (six profile tabs), `/content-studio`,
`/reports`, `/budget/overview`. What each still refuses: no "verified" anywhere, no checkout or
cart, no invented counts, no 3D render (styling says "2D preview"), no summary of a law that
nobody wrote. The full record is `docs/prototype-parity-build-log.md`.

The paragraphs below are kept as they were written before that build.

### Where this stood, in one paragraph (before the parity build)

**Every section of the prototype is built except Content Studio.** The tables
below used to say the opposite and were simply stale — nine screens were marked
unbuilt while all nine existed. They were corrected by checking each route file
on disk rather than by memory, which is why each row now names its path.

**Four screens exist that the prototype never had**: Breakdown Export (the
printed master sheet and per-character plots), Costume Workspace, Embroidery
Studio and Revision History. The prototype has no printable output at all,
which is the single largest gap between it and the product — a breakdown that
cannot leave the building on paper is not much use to a costume department.

**Content Studio is the one deliberate refusal, and it is not pending anybody's
time.** The prototype's "✨ Content Studio" generates marketing copy with a
model. The one rule this product is built around is that the parser is the
product and the LLM is a garnish — scene boundaries, numbers, page ranges and
cast are deterministic, and a screen that presents generated prose as the
product's output makes exactly the claim the parser exists to refuse. There
will be no commit that enables it. See `CLAUDE.md`.

### Sidebar — WORKSPACE

| Design section | Sidebar label | Built? |
|---|---|---|
| `sec-dashboard` | Dashboard | **✓** `apps/web/app/dashboard/page.tsx` |
| `sec-projects` | Projects | **✓** `apps/web/app/projects/page.tsx` |
| `sec-scene` | Scene Studio | **✓** `apps/web/app/scene/page.tsx` |
| `sec-content-studio` | Content Studio | **✗ AND IT STAYS THAT WAY** — see below |
| `sec-characters` | Characters | **✓** `apps/web/app/characters/page.tsx` |
| `sec-sizes` | Sizes & Measurements | **✓** `apps/web/app/measurements/page.tsx` — with the prototype's three tabs (Characters, Families, Analytics) plus Garment specifications, on real data. See `docs/sizes-and-budget.md` |

### Sidebar — PRODUCTION

| Design section | Sidebar label | Built? |
|---|---|---|
| `sec-houses` | Production Houses | **✓** `apps/web/app/houses/page.tsx` |
| `sec-content` | Content Types | **✓** `apps/web/app/content/page.tsx` |
| `sec-budget-page` | Budgeting | **✓** `apps/web/app/budget/page.tsx` — the budget plan (the prototype's Budget Calculator, per costume), with the actuals at `/budget/actuals` and payment vouchers. See `docs/sizes-and-budget.md` |
| `sec-vendors-page` | Tailor Network | **✓** `apps/web/app/vendors/page.tsx` |

### Sidebar — INSPIRATION

| Design section | Sidebar label | Built? |
|---|---|---|
| `sec-moodboard` | Moodboards | **✓** `apps/web/app/moodboards/page.tsx` |
| `sec-report-page` | Reports | **✓** `apps/web/app/summary/page.tsx` |
| — | Breakdown Export | **✓ BUILT** — `apps/web/app/breakdown/print/` (master sheet) and `.../print/character/` (costume plots). **NO DESIGN SECTION**: the prototype has no printable breakdown, so this was laid out from measured fill rates rather than from a mockup — `scripts/breakdown-fields.mts` |
| — | Settings | **✓** `apps/web/app/settings/page.tsx`. **NO DESIGN SECTION**: the prototype's link only fires `notify('Settings opened')`, so this was built from what is actually configurable rather than from a mockup |

### The "Workspaces" switcher — six more sections, not in the sidebar

`sec-designer-workspace` (Designer Home), `sec-students`, `sec-budget-calc` (its calculator is now built as the Budgeting page — see above),
`sec-graphic-designers`, `sec-merchandise` (Movie Merch), `sec-marketplace`.
**None built.** These were cut from `apps/web/components/Sidebar.tsx` on purpose
— see that file's header comment for why.

### Inside Scene Studio — eight tabs

`showScreen()` swaps `.screen` elements by id.

**MOST OF THESE ARE BUILT, BUT NOT AS TABS**, and the distinction matters when
reading this table. The prototype nests budget, vendors, sizes and moodboards
*inside* Scene Studio, scoped to one scene. The build made each a top-level
route scoped to the PRODUCTION, because none of them is a per-scene question: a
tailor works on a costume across its whole span, a size chart belongs to a
person, and a budget is a production's. So "✗ as a tab" and "exists" are both
true, and the second is what a reader usually wants to know.

| Tab id | What it shows | Built? |
|---|---|---|
| `cards` | The scene contact sheet | **✓** as the Scene Studio contact sheet (rebuilt — see below) |
| `table` | Character × garment × vendor × cost grid | **✓ as a route**, `/breakdown/print/scene` — one scene's characters, costumes, garments, assigned vendors and each costume's whole estimate. NO design/fabric/tailoring split (the rate card prices a costume by tier) and no RFQ/Compare (there is no quote workflow) |
| `budget` | Per-scene budget breakdown | **✓ as a route**, `/budget`, per production |
| `vendors` | Verified tailors for the scene | **✓ as a route**, `/vendors` — and NOT "verified": nothing in this product checks, rates or vouches for a workshop, which the page says on its face |
| `sizes-tab` | Cast & sizes for the scene | **✓ as a route**, `/measurements`, per character |
| `moodboard-tab` | Pinterest-synced references | **✓ as a route**, `/moodboards` — and NOT Pinterest-synced: there is no integration, no API key and no account. Images are human uploads |
| `timeline` | Shot-by-shot costume flow | **✓ as `/scene/flow`, by SCENE, not by shot.** A script has no shots and no timecodes, so the five photographed shots and their `00:24` stamps are not what was built. What is: one row per speaking character, one column per scene, each cell the costume they wear there (our numbering, the costume plot's own), with where and why each one changes |
| `report` | Exportable scene costume report | **✓ as the same route**, printable. NO scene total — a costume is made once and worn across scenes, so the server's per-scene allocation is printed and named as one; the brief appears only where an analysis wrote it, marked as model-written |

### Other surfaces worth knowing exist

Drawers (`openDrawer`): `analysis`, `recommendation`, `shot1`–`shot5`.
Designer-workspace drawers (`showDwTab`): overview, research, moodboard, closet,
brands, patterns, techpack, 3d, m2m, inventory, ecom, courier, billing, clients,
vendors, articles, mlib.
Character profile tabs (`showCpTab`): identity, measure, palette, moodboard,
hair, costars.
Billing tabs (`showBillTab`): expense, po, purchase, sales, voucher.
Modals (`openModal`): newProject, newHouse, newClient, newFamily,
newCharProfile, addCharSizes, addCostar, editMeasure, compare, fabric, product,
quote, share, upload.

---

## What is actually built

**This section said "Scene Studio (`/scene`) and nothing else" until
2026-09-06, when it went to ten routes; it was corrected again 2026-09-30 on
`chore/repo-truth` (`b53f4df`) — sixteen routes render**
(`find apps/web/app -name 'page.tsx' | wc -l`, verified). The ✗ marks in the
tables above are the status of a *design section*, not of a route, and several
things now exist that the prototype never drew — the printable breakdown most of
all, and the two newest routes below have no design section either. A doc that
under-claims is safer than one that over-claims, and it is still a doc nobody
can plan from.

`apps/web/app/page.tsx` is a redirect to `/scene`. Routes under
`apps/web/app/api/` are proxies the pages need.

| route | |
|---|---|
| `/scene` | Scene Studio — the contact sheet (the `cards` tab), the sheet narrowed to one character, and tabs to its two other views below |
| `/scene/character` | Character scripts — one character's scenes with their lines marked, or only their lines with the line that cues each; printable as their sides. **No design section**: the nearest thing drawn is the scene hover pop-up, which colours the cues in a script excerpt. Every line is the parser's, and the page says it cannot list scenes where the character is present but silent |
| `/scene/flow` | Costume flow — every speaking character across every scene, a numbered costume in each cell, the story days over the columns, and the changes in script order. **No design section** beyond the `timeline` tab above; reached, with the two views before it, from the tabs at the top of Scene Studio. An empty cell means no cue there, and the page says so |
| `/summary` | Production Summary — counts, with a fenced model-derived block |
| `/costume` | Costume Workspace — palette, spans, wardrobe estimate, §5 questions |
| `/characters`, `/characters/[id]` | cast roster |
| `/cast` | Cast & Mood — the parser's speaking roster and the cues behind it |
| `/measurements`, `/measurements/families`, `/measurements/analytics`, `/measurements/specs`, `/measurements/specs/[id]` | sizes — Characters, Families, Analytics tabs — and garment specifications |
| `/budget`, `/budget/actuals`, `/budget/voucher/[id]` | the budget plan, the estimate against invoices, and a printable payment voucher |
| `/measurements/specs/[id]/print` | printable measurement spec sheet. **No design section**, same shape as the breakdown print routes below |
| `/embroidery` | Embroidery — added since the 2026-09-06 count. **No design section**: `embroidery` appears in the prototype's markup but not as one of its 18 top-level `sec-*` sections (verified by grep), so this was not laid out from a mockup either |
| `/history` | Revision History — the replayed edit log |
| `/projects` | Productions — read-only |
| `/breakdown/print`, `/breakdown/print/character` | the printable master breakdown and per-character plots. **No design section** — laid out from measured fill rates |
| `/breakdown/approvals/[id]`, `/breakdown/approvals/link/[token]` | one version of the breakdown sent to the director for approval (0233), signed in or by the director's link. **No design section**: sir asked for it on the 18 December call; it prints like the master breakdown above |

**`docs/what-is-built.md` is the current map** — what is deliberately disabled,
which screens refuse on purpose, which quantities would print a falsehood on a
dashboard, and what carries a timestamp. Read it before adding a page; this file
describes the prototype, not the product.

Everything marked ✗ above is still unbuilt and available. Start with
`apps/web/README.md` — it covers the tokens, the reusable components, and how to
run the stack without Ritik's API key.

---

## Where the built app already departs from this

The prototype was approved as a *direction*, not as a spec. Six further
departures are already in `apps/web`, each for a stated reason. Read these before
assuming the design is the contract — the reasons generalise to the pages you
build. (The seventh, and the only one that is a trap rather than drift, is at the
top of this file.)

1. **The sidebar counts are gone.** The design shows `Projects 12`,
   `Production Houses 7`, `Tailor Network 24`, `Moodboards 3`,
   `Sizes & Measurements 18`, `Content Studio 3`. Every one of those numbers was
   invented for the mockup. A count is a claim; an invented count is a false one.
   The built sidebar shows a mono `SOON` tag in that slot instead.

2. **Four of the six extra workspaces are gone**, for the same reason plus
   scope. **PARTIALLY REVERSED 2026-10-05**: techcodie asked for Movie Merch
   and Marketplace as their own sidebar items, and both are back — visible,
   disabled, SOON, in a fourth group called COMMERCE, because a storefront
   belongs neither in the breakdown pipeline nor under inspiration. The
   original reasoning was "seven disabled items read as a roadmap; thirteen
   read as vapourware", which is a judgement about tolerance rather than a
   finding about those two screens. Students, Graphic Designers, Budget Calc
   and Designer Home stay cut: two disabled items is a direction, six again is
   what that sentence was written against. Neither new item has a route — see
   departure 9.

3. **The "AI Pipeline" panel is gone.** It read: *"Scene → characters →
   emotions → garments → budget → tailors. Six steps, fully automated."* One of
   those six exists. (This is the same over-claim as the one at the top of this
   file; it was cut for that reason, not merely for the count.)

4. **The scene card lost its photograph.** 134 of the design's 178px card was a
   stock photo. It carried no information and looked like it did. See
   `apps/web/components/SceneCard.tsx`.

5. **The design has no error, warning or empty state.** Zero occurrences of
   "error", "failed", "retry", "warning" or "confidence" across 612 KB. The
   built app has `ParseErrorPanel`, `ProfileStrip` and `StaleBanner` because
   refusing to guess is a feature the customer pays for, and it does not look
   like one unless it says so. **Any page you build needs these three states.**

6. **Mood is a closed set of seven and can be declined.** The design shows free
   adjectives (*"Focused · authoritative · leading discussion"*). Real mood is
   one of seven tags, or explicitly declined — on real scripts the model declines
   about a quarter of scenes, and that is displayed as a visible hole, not as a
   grey pill that looks like an answer.

7. **"Verified" appears nowhere in the built app.** The design says *"Tailor
   Network 6 — 6 verified workshops"*, *"✓ Verified Workshop"*, *"Mandatory
   verification"* and *"Hire verified graphic designers"*, alongside ratings
   (★4.8), review counts (142), on-time percentages (96%) and turnaround days.
   There is no verification mechanism, no credential, no rating and nobody to
   do the verifying. `/vendors` records `standing` — none, preferred or
   do_not_use — which carries WHO asserted it and WHEN, and a test asserts the
   word "Verified" appears nowhere.

8. **The moodboard is not Pinterest-synced.** The design labels that tab
   *"Pinterest-synced references"*. There is no integration, no API key and no
   account. `/moodboards` holds images a person uploaded, and there is no
   disabled "Sync" control either — a control that cannot work is a promise
   the page does not make.

9. **Movie Merch and Marketplace are in the rail and have no routes**
   (2026-10-05). Both are drawn with prices — ₹349 to ₹799 on merch, ₹24,500
   and ₹18,000 on the marketplace — and neither has a product table, an order
   path, listings, sellers or payments. The preview half of merch, artwork on
   a garment, already exists as the Embroidery Studio. So both items are
   visible, disabled and labelled SOON rather than opening a screen that looks
   like it takes orders.

10. **The Reports section was not built as drawn** (2026-10-05). It is the
    largest in the design at 147 KB, but measured by content it is an image
    customizer rather than a reports page: `pin` 190, `drag` 61, `embroider`
    54, `annot` 33, `canvas` 33, `tool` 28, `stitch` 17, with undo/redo and
    draggable annotation pins. That needs an `annotations` table that does not
    exist, and its embroidery half duplicates a feature the app already has.
    The reporting surfaces the design implies — a summary, a printed master
    sheet, per-character sheets and a revision history — all exist as their own
    routes and are reachable from the rail.

Two more the design assumes and nothing produces: **timecodes** (`00:00–00:24`
in the timeline tab) and **non-speaking character presence**. There is no video,
so no timecodes exist. Detecting who is present but silent is *parked* with
evidence — best measured recall was ~16% — see `docs/parser-design.md` §7.
Do not build a UI that requires either.
