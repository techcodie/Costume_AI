# apps/web — the frontend

Next.js (App Router) + React. No CSS framework, no component library, no state
library. If you are new here, read this file top to bottom once; it is the whole
briefing.

---

## What exists today

**Sixteen routes render** (`find apps/web/app -name 'page.tsx' | wc -l`,
verified 2026-09-30). This section used to open "One page: Scene Studio" — true
when it was written, wrong for a long time since. Scene Studio, at `/scene`, is
still the page this file is written *around*: every convention below (tokens,
the three states, provenance labelling, the shared-vs-single-consumer split)
was learned there first. The other fourteen routes are real, running pages now,
each owned end-to-end by whoever built it — see `CLAUDE.md`'s ownership table.
`design/README.md` is the maintained page inventory and `docs/what-is-built.md`
is the maintained map of what each route does and refuses to do; this file
stays the architecture briefing rather than a second copy of either list, since
a second copy is a second place for the truth to drift out from under it —
which is exactly what happened to this section.

```
app/
  page.tsx                  redirect → /scene
  scene/page.tsx            Scene Studio — the page this file is written around
  scene/character/page.tsx  one character's scenes and lines, printable as sides
  scene/flow/page.tsx       every character across every scene, a costume per cell
  summary/, costume/, characters/, characters/[id]/, cast/,
  measurements/, measurements/specs/, measurements/specs/[id]/,
  measurements/specs/[id]/print/, history/, projects/, embroidery/,
  breakdown/print/, breakdown/print/character/
                             the other fourteen routes — design/README.md and
                             docs/what-is-built.md describe what each one does
  globals.css               ALL styling. One file, on purpose.
  api/                      55 route.ts files, thin proxies to the Fastify API
                             that attach the session cookie — not enumerated
                             here; dev-login/route.ts is the one discussed below
components/                 48 files — see the reuse table below (a curated
                             shortlist, not the full inventory)
lib/
  tokens.ts                 THE design tokens. Start here.
  api.ts                    types + fetch helpers for the API, and SESSION_COOKIE
  format.ts                 eighths, page ranges, durations — display formatting
  proxy.ts                  shared logic for the api/ route handlers
  scene-listing.ts,         EVERY scene of a script. The API caps a page at 200;
  scenes.ts                  read a script's scenes through these, never with
                             one `?limit=` request, or a long script is cut short
  character-script.ts       who is in which scene and whose line is whose, by
                             the parser's own rule (`@costume/screenplay-parser/speech`)
  costume-flow.ts           the costume flow's grid: built from character-script
                             and the breakdown export, nothing derived anew
  costume-rules.ts          why a costume starts where it does, in words — one
                             map for the costume page and the costume flow
  dev-login.ts              DEV_LOGIN_ENABLED and the production guard
  dev-token.ts              mints the dev JWT
```

Nothing is fetched client-side on first paint: `scene/page.tsx` is a server
component that loads the draft and its scenes, then hands them to a client
component. Keep that shape.

---

## Running it

```bash
pnpm install
pnpm dev
```

`pnpm dev` (`scripts/dev.mts`) is the whole chain from a cold machine: preflight
→ docker compose (Postgres, MinIO, Redis) → migrate → seed → create the bucket →
both servers. It prints `READY` with the URL when everything answers. Docker must
be running; every failure names itself and what to run, so read the message
rather than the stack trace.

- Web: <http://localhost:3000> · API: <http://localhost:3001>
- **Port overrides**, if something on your machine already owns the default:
  `POSTGRES_PORT`, `MINIO_PORT`, `MINIO_CONSOLE_PORT`, `REDIS_PORT`, `API_PORT`,
  `WEB_PORT`. Ritik runs `POSTGRES_PORT=5433 pnpm dev` because he has another
  project's Postgres on 5432 — that is his machine, not a project requirement.
  If 5432 is free for you, plain `pnpm dev` is correct.
- The whole chain honours the override, including the migration and the seed. Do
  not set `POSTGRES_PORT` for compose and forget it elsewhere; that produces a
  connection refused against a server that is running perfectly.
- **`pnpm dev --no-compose`** skips `docker compose up -d` and instead checks that
  Postgres, MinIO, Redis and the mail server already answer on those ports,
  failing with what to start if one does not. Use it beside a stack another
  checkout started: compose would recreate any of its containers whose settings
  differ from this checkout's. See the root README.
- Playwright has its **own** ports (3100/3101), its own `.next-e2e` build dir and
  its own database, and `reuseExistingServer: false`. Running the e2e suite will
  not attach to or disturb your dev servers.

### Signing in

There is no auth service yet. The API verifies a JWT nobody issues, so a
development shim mints one for the seeded user: `POST /api/dev-login`. `pnpm dev`
sets `DEV_LOGIN=1` and the four variables the route needs (`DEV_USER_ID`,
`DEV_ORG_ID`, `DEV_PROJECT_ID`, `JWT_SECRET`). Running `next dev` on its own does
not, and the route will tell you exactly that.

Four things guard it, and none of them are optional:

1. Opt-in via `DEV_LOGIN=1`. Absent → the route **404s** (not 403 — a 403
   confirms the route exists).
2. `DEV_LOGIN=1` **with** `NODE_ENV=production` **throws at boot**. The server
   refuses to start. See `instrumentation.ts` and `lib/dev-login.ts`.
3. A test asserts the route is absent from a production build.
4. `components/DevBanner.tsx` puts a permanent orange bar across the top of the
   UI whenever the shim is live. That bar is the point — nobody demos a screen
   with it and calls the product finished.

If you build a page that needs a signed-in user, use the same cookies
(`SESSION_COOKIE` in `lib/api.ts`); do not invent a second auth path.

---

## Design tokens — the one styling rule

**Every colour, type size, and spacing value comes from `lib/tokens.ts`.
Nothing is hardcoded in a component. Not once, not temporarily.**

`app/globals.css` declares each token as a CSS custom property on `:root`,
mirroring `tokens.ts`, and components use `var(--accent)` / `var(--space-md)` /
`var(--size-meta)` and a class name. TypeScript that needs a value (a mood colour
on an inline `style`, say) imports it from `tokens.ts` — `MOOD`, `COLOR`, `FONT`.

The reason is measured, not stylistic. The prototype in `design/` put `style=""`
on 1,557 elements: `font-size:12.5px` 595 times, `border-radius:2px` 543 times.
Changing the accent colour there was a 220-edit operation. Here it is one line.

Practical notes:

- The half-pixel sizes (`--size-meta: 12.5px`, `--size-body-lg: 13.5px`) are
  deliberate and inherited from the approved design. Do not round them.
- Geometry is a 4px scale: `--space-xs` 2, `--space-sm` 4, `--space-md` 8,
  `--space-lg` 12, `--space-xl` 16, `--space-2xl` 20, `--space-3xl` 28.
  `--radius` is 2px. This UI is sharp-cornered; it is not a rounded SaaS look.
- **Three type families, each with one job.** `--font-serif` (Bodoni Moda) for
  scene titles, dialogue and editorial voice. `--font-sans` (IBM Plex Sans) for
  headings and chrome. `--font-mono` (JetBrains Mono) for **every
  machine-generated value** — scene numbers, page ranges, eighths, counts,
  statuses, moods. That mono/serif split is a real distinction in this product:
  it tells a reader at a glance which text is a measurement and which is prose.
  Honour it on your pages.
- If you need a token that does not exist, add it to `tokens.ts` **and**
  `globals.css` in the same change, and say so — see *Shared surfaces* below.

---

## Components you should reuse

All in `components/`. Each file's header comment explains what it is and, more
usefully, which specific failure produced it. Read the header before you
reimplement something.

| Component | File | What it does | Reuse it when |
|---|---|---|---|
| **SceneCard** | `SceneCard.tsx` (364 ln) | One scene in the contact sheet: slug, scene number, page range, eighths, cast count, mood, scene kind. No photograph — see below. | Any card-shaped summary of a parsed thing. |
| **SceneStrip** | `SceneStrip.tsx` (138 ln) | The contact sheet. Horizontally **virtualised** by hand (fixed-width window = offset + slice), overscan 4. 134 cards per feature, 1,500+ per series. | Any long horizontal row of fixed-width cards. Do not add a virtualisation dependency. |
| **ScenePanel** | `ScenePanel.tsx` (396 ln) | The detail panel — where the script is actually *read*. Scene body, cast, metadata, mood, costume brief, and a provenance line. | The pattern for any "click a card, read the thing" surface. |
| **ParseErrorPanel** | `ParseErrorPanel.tsx` (176 ln) | The full-panel error state, keyed by error **code**, each with its own remedy and its own action button. | Every page. See *Three states* below. |
| **ProfileStrip** | `ProfileStrip.tsx` (252 ln) | The parse-profile strip **and** the warning display. Warnings are grouped **by code with a count** — ten identical warnings render as one entry saying ×10. | Any page that surfaces parser or model warnings. |
| **StaleBanner** | `StaleBanner.tsx` (165 ln) | "This breakdown predates the current parser" + an offer to redo it. | Anything derived from a versioned artefact. |
| **DevBanner** | `DevBanner.tsx` (123 ln) | Announces the dev login shim, permanently, in the UI. Asks the *server* whether the shim is live. | Already global. Do not remove it. |
| **DraftPicker** | `DraftPicker.tsx` (122 ln) | Which draft is on screen and how to reach the others. Multiple scripts per project is the normal case — a revision **is** a new script and the old draft stays. | Any page scoped to one draft of many. |
| **Sidebar** | `Sidebar.tsx` (227 ln) | Global nav. Unbuilt items stay **visible but disabled**: reduced opacity, `cursor: not-allowed`, `aria-disabled`, a mono `SOON` tag, **no `href`**. | **You will edit this** — it is how your page becomes reachable. See *Shared surfaces*. |
| **SceneStudio** | `SceneStudio.tsx` (1,658 ln) | The page shell: upload, drafts, strip, panel, metadata strip. Also the reference implementation of the upload sequence (browser sha256, idempotency key minted when the file is chosen, `data-hydrated` marker). | Read it before building an upload anywhere. |

There is **no `MoodBadge` component**. Mood is rendered inline as coloured
monospace text in `SceneCard` and `ScenePanel` (`.scene-card__mood`,
`.panel-scene__mood`). That is deliberate and explained under *Mood*.

### Added by the prototype parity build (2026-11)

- **`LibraryGrid`** (`components/LibraryGrid.tsx`) — the one list-of-records screen: a list URL
  and item base, declared fields, optional image, search, a filter chip row with real counts,
  tags, links, CSV export, Monogram fallbacks, who/when on every item, and an optional
  `itemAction`. Every library on Designer Home, the tailor profile and the Students tabs is one
  of these; reach for it before writing a new list.
- **`Monogram`** — initials on a token colour, the fallback wherever a photo is absent. Never a
  stock photo.
- **`LineArt`** — a small set of drawn line illustrations for empty states and missing images.
- **`WorkspacesBar`** — the design's six workspaces above the header, from `WORKSPACES` in
  `lib/nav.ts`; a workspace route lights its bar item and no sidebar item.
- New CSS goes in **`app/parity.css`**, with its family registered on an `@prefix` line at the
  top (`unit/class-prefixes-are-registered.test.ts` reads it). The Prototype theme (D3, the default)
  lives there too, mirrored by name from `PROTOTYPE` in `lib/tokens.ts`.

### WHAT IS ACTUALLY SHARED — measured, before the workspace split

The table above reads as an inventory of reusable parts. **It is not one, and
the numbers say so.** This graph is the 15 files that made up Scene Studio's own
subtree when it was measured. `components/` holds **48 files today**
(`ls apps/web/components/*.tsx | wc -l`, verified 2026-09-30) — the other 33
belong to the fourteen pages built since, each following its own conventions
under its own owner (`CLAUDE.md`), not this graph. Scene Studio's own subtree,
with its consumers:

```
Sidebar            <- 12 of 16 routes — every page except the three print
                       routes and the root redirect (verified: grep -rl
                       "Sidebar" apps/web/app --include="*.tsx")
DevBanner          <- the same 12
SummaryPage        <- app/summary
HistoryPage/View   <- app/history
BudgetPanel        <- components/SceneStudio.tsx
DraftPicker        <- components/SceneStudio.tsx
ParseErrorPanel    <- components/SceneStudio.tsx
ProfileStrip       <- components/SceneStudio.tsx
RateCardForm       <- components/SceneStudio.tsx
ScenePanel         <- components/SceneStudio.tsx
SceneStrip         <- components/SceneStudio.tsx
StaleBanner        <- components/SceneStudio.tsx
TagBar             <- components/SceneStudio.tsx
SceneCard          <- components/SceneStrip.tsx
SceneQuickLook     <- components/SceneCard.tsx
```

**Two components are shared, and far more widely than "across pages" now reads —
Sidebar and DevBanner are in 12 of the 16 routes, not the 3 this graph was
measured against. Eleven more have exactly one consumer, all within Scene
Studio's own subtree.** `components/` was a flat directory that looked like a
shared inventory and was, in fact, one page's internals sitting beside two
genuinely shared shell pieces; it is still flat now that fourteen more pages
sit in it, each contributing its own single-consumer files beside everyone
else's.

#### SCENE IDENTITY MUST NEVER FORK — read this before you name a scene

**A scene has ONE identity across the whole product, and it is not a row id.**

```
p:<fingerprint>   a parsed scene      hash of its content
m:<hash>          a merged scene      hash of its constituents' fingerprints
a:<seq>           an added scene      the log entry that created it
```

All three are DERIVED, and all three survive a re-parse. That is the property
they exist for. Tags, scene analyses, costume spans and the operation log all
key on them, which is what makes an edit made this morning still apply to the
right scene after the parser is upgraded this afternoon.

**If any page mints its own notion of which scene is which — a row uuid, an
array index, a slug, a scene number — tags, analyses and costume spans stop
lining up, and NOTHING ON SCREEN WILL SAY SO.** They will simply attach to the
wrong scenes, or to none, and look exactly like a scene nobody has tagged.

This is not hypothetical. The parsed key WAS the `scenes` row uuid until
migration 0021, and a row uuid does not survive a re-parse: one re-parse
deleted ~500 scene analyses — 196 scenes of paid model output — and the
operation that did it reported `conflicts: 0`, correctly, because conflicts
are about operations and nothing was about the analyses.

So: **take the key you were given and pass it back unchanged.** If you find
yourself constructing one, stop — the thing you want already exists on the
scene you are holding.

#### Genuinely shared — these must not fork

| | why |
|---|---|
| `lib/tokens.ts` + the `:root` block | the design system. Fork it and the product becomes two products that happen to be adjacent |
| `Sidebar` | it is how a page becomes reachable. Shared by definition |
| `DevBanner` / `DevSignIn` | the auth shim announces itself on every page or it is a lie on the ones it does not |
| `lib/proxy.ts` — `readSession`, `apiFetch` | one session, one way to reach the API. Two would eventually disagree about which org is loaded |
| **scene identity** — the `p:` / `m:` / `a:` keys and `SceneDto` | **the one domain thing that must never fork.** Both workspaces name the same scenes. If the costume side invents its own notion of which scene is which, tags, analyses and costume spans stop lining up, and nothing on screen would say so |
| the error-surface convention | a failed read must look like a failed read on every page, not just the one where somebody remembered |

#### Only LOOKS shared

| | why not |
|---|---|
| `components/` **as a directory** | see above. Moving files into a second page shares nothing that is not already single-consumer |
| `SceneCard` / `SceneStrip` / `ScenePanel` | they read as scene primitives. They are breakdown-REVIEW UI: merge checkboxes, approve buttons, diagnostics, cue/dialogue/action typography. The costume side wants a scene *reference* — number, slug, who is in it — and reusing these would drag merge-mode props into a page that cannot merge |
| `BudgetPanel`, `RateCardForm` | **moved.** They live in `CostumeWorkspace.tsx` behind `/costume` now — verified 2026-09-30, `grep -rl BudgetPanel apps/web/components apps/web/app` no longer finds `SceneStudio.tsx`. This row used to describe a pending split; see below, it is a finished one |
| `TagBar` | looks costume-ish because `Costumes` is one of the categories. It is breakdown tagging — a person highlighting a span of script. Stays with the breakdown |
| the operations log | both sides append to it (`merge`, `add` on one; `costume_split`, `costume_join` on the other), which makes the transport look shared. The MEANING is not: one changes which scenes exist, the other changes how they group |

#### The real coupling, and it is not routing — RESOLVED 2026-09-30

This section described `SceneStudio.tsx` at 1,463 lines holding both
workspaces' state in one component — `merging` / `adding` / `scenes` in the same
hook soup as `budget` / `lookQuote` / `ratesOpen` — as the reason the split was
difficult. **The split has since happened.** `/costume/page.tsx` is real,
`CostumeWorkspace.tsx` owns the budget and the rate card, and `SceneStudio.tsx`
(1,658 lines today) keeps only its own breakdown-editing state (`merging`,
`adding`). Its own source says so, right above the link that replaced the panel:

> THE WARDROBE MOVED. It is /costume now — see CostumeWorkspace.tsx for the
> line between the two pages and why it is also a provenance line. A link
> rather than a duplicate panel: two renderings of one budget would eventually
> disagree.

**Both pages still need `script` and `scenes`. They each load their own, and
that is still correct rather than wasteful** — this reasoning never depended on
the split being unfinished. A breakdown is `parse + operations` computed on
read — a shared client cache would be a second source of truth for a thing
whose entire design is that there is only one, computed fresh. Two reads are
cheap and always current; a cache is neither.

#### And the argument for splitting that has nothing to do with size

design/README.md claims the parser finds the scenes and the AI does not cost the
wardrobe. Before the split, one page rendered deterministic parser output and
model-derived costume briefs side by side, so the provenance labelling had to be
re-made per panel and re-checked every time a panel was added. Split, each page
states its provenance once: Scene Studio is parser output and says so; the
costume workspace is where a model and a rate card are involved and says that.

**This is why the split went before images.** An image attaches to a costume or
a look — never to a scene — so image work belonged on the costume side. Doing it
in the other order would have meant building it into `SceneStudio.tsx` and
extracting it afterwards. It landed there: `GarmentImages.tsx` is reachable
through `CostumeDetail.tsx` and `GarmentGrid.tsx` (both part of the costume
workspace), and neither `SceneStudio.tsx` nor any other file outside that tree
references it — verified 2026-09-30.

### Do NOT extract a shared component library yet

Scene Studio was the only page built when this rule was written. A design
system abstracted from a single example encodes that one example's accidents as
rules; copy a pattern into your page and let the real second and third use cases
show where the seam is — extraction is cheap later and wrong too early.

**Sixteen routes exist today**, several with their own substantial component
trees (Costume Workspace, the measurement/body-simulation surface, embroidery)
— arguably the second-and-third-use-case signal this rule was waiting for.
Whether that changes the calculus is Ritik's call, not a default for a docs
pass to revisit. This is a standing instruction from Ritik, not a preference —
treat "wrong now" as still in force until he says otherwise.

---

## Mood — seven values, and the eighth answer

The set is **closed** and defined in `packages/llm/src/eval-types.ts`
(`MOOD_TAGS`). The colours live in `lib/tokens.ts` (`MOOD`), keyed by the same
seven names.

| Tag | Colour | What it means |
|---|---|---|
| `intense` | `#b93c26` red | the real thing has been said out loud |
| `tense` | `#a06a12` amber | the real thing is still under the table |
| `action` | `#ab3f26` rust | physical urgency |
| `romantic` | `#63558a` violet | intimacy, attraction, longing |
| `melancholic` | `#2b5c86` blue | grief, loss, resignation, aftermath |
| `peaceful` | `#4a6670` slate | genuinely settled — **not** merely uneventful |
| `laughter` | `#8a6b1f` ochre | comedy, warmth, levity |

`peaceful` is a blue-grey slate rather than a green **on purpose**: a green mood
sitting beside a green "Approved" status pill reads as one signal. `laughter` is
the only warm ochre in the set, well clear of `tense`'s darker amber. Every value
clears 4.5:1 against the paper ground (`#efe9dd`) at 12px mono.

**Rendering rule: coloured monospace text, never a filled chip.** A scene nobody
has analysed leaves a visible *hole*, where a grey pill would look like an
answer. This is the prototype's best idea and it is kept deliberately.

**There are three states, not two:**

1. **assigned** — one of the seven.
2. **declined** — the model looked and said none apply. Stored as
   `scene_analyses.mood_declined = true`, distinct from a null tag, with a
   database CHECK forbidding both at once (migration `0008`). On the two real
   scripts the model declines **25–27% of scenes**. Declined is an *answer*, not
   an absence, and it must not render like one.
3. **not analysed** — no `scene_analyses` row at all. Nothing has run.

Collapsing 2 and 3 into one null has already been a bug. Do not re-collapse it.
`pnpm moods` lists scenes by which state they are in.

---

## Working without Ritik's API key

You do not need one, and you should not ask for one.

```bash
LLM_PROVIDER=fake pnpm dev
```

`fake` is also the **default** whenever `NODE_ENV !== 'production'`, so an unset
`LLM_PROVIDER` costs nothing. That default is a money decision: the total budget
for this work is single-digit dollars, and an unset variable that quietly picks a
paid vendor is an unbounded default. Fail closed on money.

**What the fake provider does** (`packages/llm/src/providers/fake.ts`): no
network, no key, deterministic. It goes through the *same* batch runner as the
real adapters, so batching, scene-ref integrity, the per-scene repair path and
provider-failure accounting are all genuinely exercised. Its default response per
scene is:

```
setting_type   "Unknown"
costume_brief  "No brief."
mood_tag       "none"      → stored as DECLINED
mood_label     ""
mood_confidence 0
present_characters []   background_count 0   continuity_notes []
```

So with `fake`, every scene shows a declined mood and the brief `No brief.` That
is enough to build and test layout, the declined state, and the empty states. It
is not enough to judge whether a brief reads well — for that you need Ritik.

**Fake output is labelled unmissably, in four places**, and none of them are
decoration:

1. `MetadataStrip` in `SceneStudio.tsx` renders
   `⚠ FAKE PROVIDER — none of this was written by a model` and sets
   `data-state="fake"` on the strip.
2. `ScenePanel` prefixes the per-scene provenance line with
   `⚠ FAKE PROVIDER — this text was not written by a model.`
3. Every persisted row carries `provider: 'fake'` in `scene_analyses`.
4. The spend ledger refuses to record a fake run, and the eval report's quality
   metrics only print under a header stating that they measure nothing.

**If you build a page that displays model output, it must carry the same
labelling.** Provenance travels with the text: a brief with no model and no date
beside it is a sentence somebody will quote in a production meeting.

To generate metadata for a draft: `POST /v1/scripts/:id/analyse` on the API
(there is no button for it in the UI yet). Re-analysing an already-analysed
script returns **409** with the cost unless forced.

---

## Rules for any page you build

These are not style preferences. Each is a scar.

1. **Three states, always: loading, empty, error.** The approved prototype has
   *none* of them — zero occurrences of "error", "failed", "retry", "warning" or
   "confidence" across 612 KB. For this product that is exactly backwards.
   Refusing to guess is a feature the customer is paying for, and it does not
   look like one unless it says so. Copy `ParseErrorPanel`'s shape: one remedy
   and one action per error code, never a generic "something went wrong".

2. **Never render an invented number.** The prototype's sidebar shows
   `Projects 12`, `Tailor Network 24`, `Moodboards 3`. All fabricated for the
   mockup. A count is a claim. If you do not have the number, show `SOON`, the
   way `Sidebar.tsx` does.

3. **Never render a placeholder that looks like data.** The prototype's scene
   card was 178px wide of which 134px was a stock photograph — three quarters of
   it carrying nothing, while *looking* like it carried something. A photo of *a*
   war room above `INT. WAR ROOM - NIGHT` is a lie with a plausible face.

4. **Nothing on screen is inferred by the frontend.** If a value is not in the
   API response, the page does not show it. Two views computing "the same" number
   independently is how the header once said 1 scene while the contact sheet
   showed 85 — `MetadataStrip` derives from the already-loaded scenes for exactly
   this reason.

5. **A visible nav item must never be a dead link.** One click into a broken page
   and the working part stops being trusted. `Sidebar.tsx` already has the
   disabled treatment; flip your item to enabled in the same commit that makes
   the route real, not before.

6. **Do not build UI for data that does not exist.** Two live traps: the design's
   shot timeline assumes **timecodes** (there is no video), and several surfaces
   assume **non-speaking character presence**, which is *parked* with evidence
   (best measured recall ~16%, see `docs/parser-design.md` §7). `present_characters`
   is stored but deliberately **not displayed**.

7. **Guard hydration on anything that fires before React attaches.** A
   server-rendered file input that receives a `change` event pre-hydration loses
   it — the event is not queued, it is gone. `SceneStudio` sets a `data-hydrated`
   marker and the e2e helper waits for it. This cost a red CI and a day.

---

## Shared surfaces

Two things in here belong to everybody, and a change to either needs saying out
loud before you make it — not a heads-up in the PR description after the fact:

- **`lib/tokens.ts`** (and its mirror block in `app/globals.css`)
- **`apps/web/components/`**

Adding a token or a component is usually fine. Changing the meaning of an
existing one is not a solo decision. Everything else under `apps/web` for a page
you own is yours.

## Tests

`pnpm --filter @costume/web test` runs two layers, the unit layer first:

- **`unit/` — vitest, no browser and no services.** Pure logic imported from
  `lib/`, `components/`, `scripts/`, the browser suite's pure helpers in
  `tests/` and the API's pure modules (nothing there renders a component), and
  the guards that read source files rather than pages: colours, tokens, class
  families, help guides, route durations and operator words. All in
  `unit/*.test.ts`. On its own: `pnpm --filter @costume/web test:unit`. A check
  that needs no browser belongs here rather than in a Playwright spec, which
  needs a Next build and three servers before it can say anything.
- **`tests/` — Playwright end-to-end against the real stack:** a real Postgres,
  a real MinIO, the real Fastify API and a real Next build.

The end-to-end layer has no mocks and no route interception. Intercepting the
API there would test the components against a fixture, which is exactly what
let the prototype look finished while backing nothing.

It runs happily *while* `pnpm dev` is running: own ports (3100/3101), own
`.next-e2e` build dir, own database, own bucket, `reuseExistingServer: false`.
See `tests/ports.ts` for why — a suite you have to stop working to run is a suite
that quietly stops being run.

- **No `skip`, `skipIf` or `runIf` on a missing key, service or file.** A test
  that stands down when a dependency is absent reports success while verifying
  nothing, and the report is what people act on. Fail loudly, naming what is
  missing and how to start it.
