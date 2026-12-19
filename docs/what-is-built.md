# What is built, what is refused, and what a number here means

Measured on 2026-09-06 against `fc2756b`, on the two real scripts. This is the
map somebody needs before adding a screen — particularly a dashboard, because
three of the quantities it would obviously show would print a falsehood today.

Labels used throughout, because real titles do not go in this repo
(`CLAUDE.md`, and `docs/parser-design.md` §11):

| | scenes | pages | numbering |
|---|---|---|---|
| **SCRIPT-A** | 84 | 124 | none — spec |
| **SCRIPT-B** | 112 | 85 | printed on all 112 — shooting |

Every figure below came from a command run against those two. Where a number is
derived at read time rather than stored, it says so.

**Route count corrected 2026-09-30 on `chore/repo-truth` (`b53f4df`), and
RE-COUNTED the same day on `integration/all` after nine branches merged.**
`apps/web/app` now has **21** page routes
(`find apps/web/app -name 'page.tsx' | wc -l`), and
`no-model-claims.spec.ts` scans **14** of them (§7). The gap is five: the root
redirect at `/`, `/characters/[id]`, `/measurements/specs/[id]`,
`/measurements/specs/[id]/print`, and the costume sheet at
`/characters/[id]/costumes/[costumeId]/sheet`. `apps/web/components` holds
**56** files (`ls apps/web/components/*.tsx | wc -l`).

Four branches added pages between those two counts — Dashboard, Budgeting, the
Tailor Network and Moodboards — which is why a figure written on one branch was
already wrong on the merged tree. It is recorded here rather than left to be
rediscovered.

**2026-11-06, `web/sizes-and-budget`:** four page routes added —
`/measurements/families` and `/measurements/analytics` (the prototype's
Families and Analytics tabs), `/budget/actuals` (the estimate-vs-invoiced page,
moved from `/budget`, which is now the budget plan), and
`/budget/voucher/[id]`. What each does and why: `docs/sizes-and-budget.md`. The
route and component counts above were not re-measured for it.

**Every figure in this document measured against the two real scripts — §1
through §6, §7's account of what happened, and §8 — is unchanged since
2026-09-06 against `fc2756b` and was NOT re-measured, either by
`chore/repo-truth` or by this integration pass.** Those figures come from
SCRIPT-A and SCRIPT-B in `~/costume-scripts/`, outside the repo, which neither
pass accessed. Read them as "true as of `fc2756b`, not re-verified", not as
current.

---

## 0 · As of the prototype parity build (2026-11): nothing is disabled

Content Studio, the Budgeting overview and Reports were the last disabled sidebar items; the
Workspaces bar's Graphic Designers and Marketplace were the last disabled workspaces. All five
are built (`reachability.spec.ts` and `chrome.spec.ts` now assert that no item is dark). The
convention below still holds for any item added unbuilt in future. What the new screens refuse
is listed in `design/README.md` and, per screen, in `docs/prototype-parity-build-log.md`.

## 0a · Off the screen, kept here (Update 2's Prompt 2b, November 2026)

A calm page carries no sentences about what the app lacks or how it is built
(Prompt 2b, C.5). Those sentences are recorded here instead, where they stay
true and findable:

| Was on | The sentence | Why it is still true |
|---|---|---|
| `/students` | "a student switcher between productions needs a session model that does not exist yet" | One production per session, in both workspaces; the page still says that much. |
| `/costume`, the Wardrobe header | "read-only — corrections are not built yet" | The wardrobe estimate is still read-only except for splitting and joining a costume's scene range (recorded in the edit log); the header now says "read-only". |

Longer explanations that were not about the app's internals were not removed:
they sit behind a "Why?" fold in the same place (`components/Why.tsx`).

## 0b · The Tailor Network as preview25 (Update 3's Prompt 3b, November 2026)

Every send from a workshop's nine tabs is one row in `tailor_requests`, with
its items and its first message written in the same transaction, and every one
of them is listed at `/tailor-requests`. Where preview25 showed a figure that
nothing records, this build shows what is recorded and says so:

| preview25 showed | This build shows | Why |
|---|---|---|
| A price on every courier card, worked out from constants | The courier's usual cost only when your team entered one; otherwise "no rate on file" | A price nobody quoted is an invented number |
| An AWB number and a barcode on every shipping label | "AWB to be assigned by <courier>" until the courier issues one, and no barcode | A barcode drawn from digits that are not a real AWB is a picture of a claim |
| Measurements filled in on every garment | Values only from the performer linked to that character, in the performer's own unit, marked "from the size chart" in the field's accessible name; points with no stored measurement stay empty | Nothing is estimated |
| A description on every glossary row | "No description recorded" where nobody wrote one, and the same words in what is sent | A plausible sentence nobody wrote would be sent to a workshop as fact |
| "Lead designer" on every request | The sender's role in this organisation | There is no lead-designer field |
| Scene numbers on every budget line | The script's printed number, or `#N` — our count — where the script prints none | A spec script has no scene numbers, and the parser does not invent them |

On the Budgeting and Measurement Glossary tabs, "Saved" means the last edit is
saved. Leaving a field sends a save straight away, and the next field is often
typed into before it comes back, so "Saved" waits for the save that read the
last edit (`lib/use-edit-autosave.ts`).

Clientele is no longer on the designer's side of a workshop's profile;
preview25 moves it to the workshop's own desk. The old `/vendors/[id]/clientele`
and `/vendors/[id]/requests` addresses redirect to the Catalogue and Raw
Material tabs.

## 0c · The workshop's own desk (Update 3's Prompt 4b, November 2026)

A workshop opens its desk, `/tailor`, from a link a member issues on its
profile (Workshop access). The link is the credential: only its hash is stored,
so it is shown once; opening it gives that browser a two-hour workshop session
in its own cookie; revoking it ends the desk on its next page, not when the two
hours are up. The way in is throttled, and a link that does not open a desk —
unknown, malformed, revoked — always gets the same refusal. A workshop's token
is admitted to `/v1/tailor/*` and nothing else, and every table the workshop
owns refuses a row for another workshop at the database (0115–0117).

Where preview25 says something nothing here makes true, the desk says what is:

| preview25 said | The desk says or shows | Why |
|---|---|---|
| "Measurements sync from the costume team" over the clientele | nothing about measurements | The desk shows no measurements |
| Private clients are "never shared unless you tag it" | "They are on your desk only — no production can see them." | There is no tagging; a private client is behind a policy no member can pass |
| Voice typing, with nothing said about where speech goes | "Voice typing is your browser's: in Chrome, speech is recognised by Google, and this app receives only the text." Where the browser has no speech recognition, no button | In Chrome the audio goes to Google |
| An "AI Pipeline … fully automated" box in the sidebar | not shown | Nothing here is fully automated |
| A new proposal's delivery already filled in | empty until the workshop types it | A figure nobody typed |
| A cost row, with figures, for every garment of every job | a row per described garment, else per budget line, else "Style 1"; every cost cell starts empty; a style added by hand is saved only once it is named | Nothing on the sheet is a figure or a name the workshop did not enter |

A piece the workshop adds to its gallery says "Added by the workshop" on both
sides and on the printed catalogue; one a member added names them. The desk's
counts are rows, and none is shown before it has been read; a list that could
not be read says so rather than showing itself empty.

## 0d · The breakdown sent to the director for approval (0233, December 2026)

Sir asked, on the call of 18 December, for the script's analysis to come out as
a saved document that goes to the director for approval. From Scene Studio's
**Director approval** card the costume team freezes the breakdown on screen
into a numbered version of the production and sends it: to the production's
director, if they have an account, or as a link to a director who has none.
The director opens it (`/breakdown/approvals/<id>` signed in, or the link
signed out), prints it, and approves it or asks for changes with a comment. The
card, the production's Scenes tab and Needs you say where each version stands.

What each word on those screens means, because each is easy to make untrue:

| The screen says | It means | And not |
|---|---|---|
| Version 2 | the server's count when it was saved, under a lock | a number the page predicted |
| what changed since version 1 | scenes compared by derived key between the two frozen documents | a comparison with the breakdown as it is now |
| (opened) beside a person | they read it signed in | — |
| (opened) beside a link | a browser ran the page, or a decision was made through it | a chat app previewing the pasted link, a mail scanner, or the team checking the link while signed in to the studio — even clicked in webmail or a chat site, which withholds the session from the page: the page's own report carries it, and the report's route records nothing for the studio's browser |
| Approved | the newest decision on that version is an approval | that the breakdown on screen still matches it — a later edit needs a new version |
| reads as version 2 did (on the card) | the breakdown on screen, compared with version 2 by scene key when the card opened or last checked, with that time | a live guarantee: it is re-checked by pressing Check again, not on every edit |
| Reminded Mira | the bell and a mail went to Mira again | a reminder within a day of the last time she was told, counting the send itself, which is refused |

A version is frozen: the database refuses to change or delete a version or a
decision, and refuses a document whose scenes are not named by derived key. A
link names one version; only its secret's hash is stored, it ends within thirty
days (fourteen by default), it can be withdrawn and never revived, and its
secret is kept out of the request log and the usage analytics. A link can be
forwarded, so its page is told no account id and no address (a person with no
display name is named by their part, such as "the costume team"), nobody else
the version went to, and of the version's links only its own. A newer version,
an archived production or a read-only studio refuses a decision, and the page
says so before anyone presses.

## 1 · Disabled is a state, not a gap

**Four** sidebar items carry no `href` (`apps/web/components/Sidebar.tsx`,
counted from `GROUPS` on `integration/all`, 2026-09-30). They render greyed,
`aria-disabled`, with a mono `SOON` tag in the slot the prototype filled with
an invented count:

Content Studio, Production Houses, Content Types, Settings.

**This paragraph said "Seven" above a list of EIGHT names**, and had done since
before any of the 2026-09-30 branches — the sentence and its own list
disagreed, which is what a hand-maintained count does. Four of those eight have
since been built and enabled, each in the commit that made its route real:
Dashboard, Budgeting, Tailor Network and Moodboards.

The nav totals are **18 items, 14 built**. Do not copy those two numbers
anywhere: `Sidebar.tsx` exports `NAV_ITEM_COUNT` and `BUILT_ITEM_KEYS`, derived
from `GROUPS` on every render, and that file's header no longer carries a prose
count for exactly this reason — three branches each corrected it to a figure
true only for themselves and they disagreed at merge time.

`apps/web/README.md` records why the prototype's `Projects 12` and
`Moodboards 3` were removed: a count is a claim, and an invented count is a
false one.

**Budgeting joined this list on 2026-09-06.** It previously carried
`href: '/costume'` — the same route as Costume Workspace directly below it — so
clicking "Budgeting" landed on a page headed *Costume Workspace*. Two names for
one place is a promise that there are two places. The wardrobe estimate does
live on `/costume`; a budgeting surface does not exist.

All thirteen tag categories are enabled (`element_categories`, seeded in
`0020_element_tags.sql` with only `music` on; `0195_element_categories_enabled.sql`
turned on the other twelve). Music came first because it is a separately
scheduled and costed unit. The mechanism was never music-shaped — a `tag`
operation naming a scene, a category key and the highlighted text — so the
other twelve needed the flag, Scene Studio's grouped list and the master
breakdown's columns, and nothing else. A category added later still arrives
disabled and renders with `SOON` until the commit that builds it.

## 2 · The refusal screens, and why the refusal is the honest form

These routes exist and render a real screen whose content is "this is not
built". None of them is a stub, and none should be "finished" by making it look
capable:

| route | what it says |
|---|---|
| `/projects` | read-only. *"Creating and switching need a session model that does not exist yet"* |
| `/cast` | *"Nothing on this page can be corrected yet. It is here to be READ"* |
| `/characters` | `COSTUMES 0 · not measured` on all 55 rows |
| `/measurements` | `0 of 55 measured`; every measurement cell `—`. `character_measurements` has 0 rows |
| `/costume` | wardrobe estimate marked `read-only — corrections are not built yet`, rates marked `EXAMPLE RATES — not this production's` |
| `/measurement-specs` | `measurement_specifications` has 0 rows |
| `/scene` prompt box | `readOnly`, and the placeholder says prompt-to-scenes is not built. Shown only until a script is attached: above a breakdown it was the first thing read and the least useful, and the sentence saying who counts what stays |

The pattern is the product's oldest rule: *a stub that looks like the real thing
is what quietly becomes the real thing.* A screen that accepted corrections and
dropped them would be worse than one that says it cannot.

## 3 · Three quantities that would print a falsehood on a dashboard

This is the section to read before building tiles. Each of these is a **real
number, correctly computed, that means the opposite of what it looks like** —
and **SCRIPT-A hides all three**, because on a well-timed spec script they all
come out right.

| tile | SCRIPT-A | SCRIPT-B | what SCRIPT-B's value actually means |
|---|---|---|---|
| Story days | 7 | **1** | *cannot determine.* 18 headings print a time and 7 resolve, across 112 scenes, so the derivation has nothing to cut on. Provenance is `assumed` on **112 of 112** |
| Characters across >1 story day | 11 | **0** | *there is only one day.* Not "no continuity risk" |
| Open continuity questions | 11 | **0** | *not assessed.* The endpoint returns `{"questions":[],"costumesTotal":36,"asserts":"nothing"}` — it says `asserts: "nothing"` in the payload |

A tile reading **"Story days 1"** tells a supervisor that a 112-scene feature
happens in a single day. A tile reading **"Open questions 0"** reads as a clean
bill of health on a script nobody has assessed. Both are the `background_count`
shape from `CLAUDE.md`: 97-99% filled, every value zero, and a supervisor
staffing against it.

**The rule that follows:** any tile derived from story days must render its
provenance beside it, or refuse. `storyDayCount` alone is not publishable;
`storyDayCount` with `provenance: assumed on 112 of 112` is. `/summary` already
does the equivalent for shooting days — it prints `CANNOT ESTIMATE` rather than
a number, because no pace has been set and a guessed pace is the one figure a
crew would be planned around.

## 4 · Structural constants versus genuine zeros

A constant field has 100% fill and zero information. Both columns below are
currently zero; only the left-hand one is *permanently* zero, and the difference
decides whether it may be rendered.

**Structural constants — refuse whatever the fill:**

| quantity | value | why it cannot vary |
|---|---|---|
| non-speaking cast present | 0 | detection is parked (`docs/parser-design.md` §7). `scene_characters` has **no** row with `speaking = false` |
| garment states | 0 | `garment_states` is empty on both scripts; nothing writes it |
| contingent garments | 0 | 0 of 1,841 and 0 of 1,803 garment rows |
| omitted scenes | 0 | 0 on both, including the shooting script |
| tag categories / enabled | 13 / 1 | vocabulary, not data |

**Genuine zeros, with a denominator — honest to render:**

`0 of 55 measured`. `0 costumes described`. `nothing spent yet`.

The difference is the denominator and the fact that the number moves when
somebody works. `Extras: 0` was a falsehood because nobody had ever asked;
`0 of 55 measured` is a true sentence about a job not yet done, and it goes to 1
the moment anybody does it. Keep the denominator and these stay honest; drop it
and they become the first column again.

**One near-miss worth knowing.** `speaking` and `physically_present` agree at
the character level — 27 = 27 on SCRIPT-A, 30 = 30 on SCRIPT-B — so a
"characters present" tile is a constant. They do **not** agree at the row level:
292 rows are `t/t` and **12 are `t/f`**, which are the `(V.O.)` and `(O.S.)`
appearances. "Voice-only appearances: 12" is real; "characters present" is not.

## 5 · The clock: what can say "since yesterday"

Every work table carries a timestamp, and progress — not merely status — is
answerable for four of the five things a costume director does:

| the work | can it say "since yesterday"? | how |
|---|---|---|
| scenes approved | yes | `breakdown_operations`, kind `approve`, dated and attributed |
| questions answered | yes | answering is a `costume_split` / `costume_join` / `approve` operation |
| costumes described | yes | `costume_looks` is append-only with `is_current` — full history |
| images generated | yes | `costume_images.created_at`; spend via `usage_events.ts` |
| garments chosen | **partly** | see below |

`breakdown_operations` carries `created_at` *and* `created_by` across seven
kinds, and `/history` already renders them as a dated feed.

**What `garment_choices` loses.** It is unique on
`(script_id, costume_key, aggregation_key)` — **one row per garment, updated in
place**. A cumulative curve is reconstructable from `created_at`, because that
is when the garment was first chosen. What is gone is the *previous* value of a
re-decided garment: 6 of 140 rows have `updated_at > created_at`, and nothing
records what they used to say. "44 chosen, 6 later changed" is answerable;
"what was chosen as of last Tuesday" is not.

**Two traps.**

1. **`scenes.created_at` is not progress — it is the last re-parse.** Scene rows
   are deleted and re-inserted on every re-parse, so "scenes added this week"
   would report re-parses. The row timestamps here are *later* than the analyses
   that describe those scenes.
2. **`usage_events` has no `script_id` and no `project_id`** — only `org_id`,
   `kind`, tokens, `cost_usd`, `ts`. Spend over time is answerable; spend *per
   production* is not.

## 6 · Known scope mismatches, not yet fixed

**`SPENT TO DATE` is org-wide.** `GET /v1/spend` is `orgRoute(spendFor(tx))`,
and it renders inside `/costume`, which is script-scoped. On the development org
it showed `15 images` for a script that has 10 — the other 5 belong to the
second draft in the same project. As of 2026-09-06 the label says
`SPENT TO DATE · ALL SCRIPTS IN THIS ORGANISATION` rather than filtering,
because filtering needs `script_id` on `usage_events`: a migration, plus a
backfill of existing rows whose script can now only be guessed at.

**Two counters for the word "costume", settled 2026-09-06.** `/stages` reported
`count(costume_looks where is_current)` while `/continuity` reported
`deriveCostumes(...).length`. They read 56 and 56 on SCRIPT-A and **35 and 36**
on SCRIPT-B.

The disagreement was not off-by-one. Set difference on the costume keys: **two
derived spans had no stored look, and one stored look matched no derived span**
— three keys wrong, netting one. The orphan carried `u:`-prefixed scene keys,
the marker for a reference that stopped resolving across a re-parse, and all
three keys belong to the same character: one span was re-cut into two, and the
look describing the old shape outlived it.

`deriveCostumes` is now the source in both places. A stored row is not evidence
that a costume exists — the spans are what exist, a look is a *description* of
one, and a description can outlive its subject. `/stages` now reads
`34 of 36 costumes described · 1 described a span that no longer exists`.

## 7 · What the model actually did, and one place that lied about it

`CLAUDE.md`: the parser is the product. Scene boundaries, scene numbers, page
ranges and speaking cast are deterministic; a model contributes mood tags and
costume briefs and nothing else.

`/summary` states this correctly and has since it was built, fencing its one
model-derived block under **What a model contributed** with *"Nothing above this
line. Scenes, cast, locations, pages, length, INT/EXT and time of day are
counted by the parser."*

`/scene` contradicted it. `lib/tokens.ts` carried, verbatim from the prototype,
*"Tell us about the project — or paste a script. AI builds the scene-by-scene
breakdown automatically."* It rendered as the subtitle of the first panel on the
page every user starts from, under a ✨, beside a panel titled *Scene
Generator* — for the whole life of the repo. Nothing caught it, because copy
typechecks and renders and no test read it.

Fixed 2026-09-06, and `apps/web/tests/no-model-claims.spec.ts` now scans the
rendered text of all **14** reachable routes *(re-counted 2026-09-30 on
`integration/all`, against 21 page routes that exist today — see the
route-count note at the top of this document)*. Two notes for whoever edits it:

- It pairs a model word with a build verb *and* a parser noun. "A model
  contributed" must keep passing; "AI builds the breakdown" must not.
- **Its gaps refuse to cross a negation.** The first version failed on
  *"nothing written by a model"* — a denial, matched as a claim. A product
  careful to say what a model did *not* do writes that sentence often, and a
  scan that cannot tell a claim from its denial fires on the most honest copy in
  the repo.

## 8 · Reference: the quantities, both scripts

Values as measured. `varies` means the two scripts disagree, which is the
minimum bar for a tile.

| quantity | SCRIPT-A | SCRIPT-B | |
|---|---|---|---|
| scenes | 84 | 112 | varies |
| speaking cast | 27 | 30 | varies |
| scene-character rows | 150 | 154 | varies |
| costume spans (derived) | 56 | 36 | varies |
| spans with a stored look | 56 | 34 | varies |
| garments with a choice row | 109 | 31 | varies |
| garments chosen | 106 | 31 | varies |
| images | 10 | 5 | varies |
| analyses, current / all | 84 / 90 | 112 / 224 | varies |
| mood declined | 27 | 29 | varies |
| scenes with no costume | 22 (26%) | 44 (39%) | varies |
| scenes with no cast | 27 (32%) | 47 (42%) | varies |
| headings printing a time | 83 of 84 | 18 of 112 | varies |
| — resolving to a time | 83 | 7 | varies |
| story days | 7 | 1 | **see §3** |
| garment rows (scene × garment) | 1,841 | 1,803 | nearly equal by coincidence |
| — script-specified | 215 | 95 | varies |
| — chosen | 110 | 354 | inverted between the two |
| budget subtotal (paise, INR) | 189,600,000 | 92,300,000 | example rates |
| unspecified garments | 369 | 232 | varies |
| distinct locations | 40 | 40 | equal by coincidence |
| `intExt` cardinality | 3 | 3 | narrow, legitimately |

**Header facts, not columns and not tiles** — one value per script, so they
belong above a document rather than inside it: `identifierFrom`
(`position` on A, `printed` on B), `pageFrom` (`physical` ×84 on A;
109 `printed` / 3 `physical` on B), `eighthsSource`, and the rate card
(version 1, `source: "seed"`, `totalBudget` 400,000,000 paise) which is
project-scoped and identical for both.

`analysed` is `true` on 196 of 196 rows today. That is **not** a constant — it is
a progress quantity that happens to be saturated, and it returns to varying the
moment a script is uploaded.
