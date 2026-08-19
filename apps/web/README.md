# apps/web — the frontend

Next.js (App Router) + React. No CSS framework, no component library, no state
library. If you are new here, read this file top to bottom once; it is the whole
briefing.

---

## What exists today

**One page: Scene Studio, at `/scene`.** `app/page.tsx` redirects `/` to it.
Everything else in the product is designed and unbuilt — see `design/README.md`
at the repo root for the full page inventory and which departures from the
prototype are already decided.

```
app/
  page.tsx                  redirect → /scene
  scene/page.tsx            the one real page (server component; fetches, then renders SceneStudio)
  globals.css               ALL styling. One file, on purpose.
  api/                      thin proxies to the Fastify API — they attach the session cookie
    dev-login/route.ts      the development login shim (see below)
    drafts/route.ts
    scripts/route.ts
    scripts/[id]/route.ts
    scripts/[id]/scenes/route.ts
    scripts/[id]/reparse/route.ts
    uploads/route.ts
components/                 see the inventory below
lib/
  tokens.ts                 THE design tokens. Start here.
  api.ts                    types + fetch helpers for the API, and SESSION_COOKIE
  format.ts                 eighths, page ranges, durations — display formatting
  proxy.ts                  shared logic for the api/ route handlers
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
| **SceneCard** | `SceneCard.tsx` (269 ln) | One scene in the contact sheet: slug, scene number, page range, eighths, cast count, mood, scene kind. No photograph — see below. | Any card-shaped summary of a parsed thing. |
| **SceneStrip** | `SceneStrip.tsx` (108 ln) | The contact sheet. Horizontally **virtualised** by hand (fixed-width window = offset + slice), overscan 4. 134 cards per feature, 1,500+ per series. | Any long horizontal row of fixed-width cards. Do not add a virtualisation dependency. |
| **ScenePanel** | `ScenePanel.tsx` (360 ln) | The detail panel — where the script is actually *read*. Scene body, cast, metadata, mood, costume brief, and a provenance line. | The pattern for any "click a card, read the thing" surface. |
| **ParseErrorPanel** | `ParseErrorPanel.tsx` (167 ln) | The full-panel error state, keyed by error **code**, each with its own remedy and its own action button. | Every page. See *Three states* below. |
| **ProfileStrip** | `ProfileStrip.tsx` (239 ln) | The parse-profile strip **and** the warning display. Warnings are grouped **by code with a count** — ten identical warnings render as one entry saying ×10. | Any page that surfaces parser or model warnings. |
| **StaleBanner** | `StaleBanner.tsx` (66 ln) | "This breakdown predates the current parser" + an offer to redo it. | Anything derived from a versioned artefact. |
| **DevBanner** | `DevBanner.tsx` (64 ln) | Announces the dev login shim, permanently, in the UI. Asks the *server* whether the shim is live. | Already global. Do not remove it. |
| **DraftPicker** | `DraftPicker.tsx` (79 ln) | Which draft is on screen and how to reach the others. Multiple scripts per project is the normal case — a revision **is** a new script and the old draft stays. | Any page scoped to one draft of many. |
| **Sidebar** | `Sidebar.tsx` (137 ln) | Global nav. Unbuilt items stay **visible but disabled**: reduced opacity, `cursor: not-allowed`, `aria-disabled`, a mono `SOON` tag, **no `href`**. | **You will edit this** — it is how your page becomes reachable. See *Shared surfaces*. |
| **SceneStudio** | `SceneStudio.tsx` (450 ln) | The page shell: upload, drafts, strip, panel, metadata strip. Also the reference implementation of the upload sequence (browser sha256, idempotency key minted when the file is chosen, `data-hydrated` marker). | Read it before building an upload anywhere. |

There is **no `MoodBadge` component**. Mood is rendered inline as coloured
monospace text in `SceneCard` and `ScenePanel` (`.scene-card__mood`,
`.panel-scene__mood`). That is deliberate and explained under *Mood*.

### WHAT IS ACTUALLY SHARED — measured, before the workspace split

The table above reads as an inventory of reusable parts. **It is not one, and
the numbers say so.** Every component, with its consumers:

```
Sidebar            <- app/history  app/scene  app/summary
DevBanner          <- app/history  app/scene  app/summary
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

**Two components are shared across pages. Eleven have exactly one consumer and
that consumer is `SceneStudio.tsx`.** `components/` is a flat directory that
looks like a shared inventory and is, in fact, one page's internals sitting
beside two genuinely shared shell pieces.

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
| `BudgetPanel`, `RateCardForm` | **these are already the costume workspace**, living inside Scene Studio. The split is not "build a new page", it is "these move out" |
| `TagBar` | looks costume-ish because `Costumes` is one of the categories. It is breakdown tagging — a person highlighting a span of script. Stays with the breakdown |
| the operations log | both sides append to it (`merge`, `add` on one; `costume_split`, `costume_join` on the other), which makes the transport look shared. The MEANING is not: one changes which scenes exist, the other changes how they group |

#### The real coupling, and it is not routing

`SceneStudio.tsx` is **1,463 lines** holding both workspaces' state in one
component: `merging` / `adding` / `scenes` sit in the same hook soup as
`budget` / `lookQuote` / `ratesOpen`. The split is difficult exactly there and
nowhere else.

**Both pages need `script` and `scenes`. They each load their own, and that is
correct rather than wasteful.** A breakdown is `parse + operations` computed on
read — a shared client cache would be a second source of truth for a thing
whose entire design is that there is only one, computed fresh. Two reads are
cheap and always current; a cache is neither.

#### And the argument for splitting that has nothing to do with size

design/README.md claims the parser finds the scenes and the AI does not cost the
wardrobe. Today ONE page renders deterministic parser output and model-derived
costume briefs side by side, so the provenance labelling has to be re-made per
panel and re-checked every time a panel is added. Split, each page states its
provenance once: Scene Studio is parser output and says so; the costume
workspace is where a model and a rate card are involved and says that.

**This is why the split goes before images.** An image attaches to a costume or
a look — never to a scene — so image work belongs on the costume side. Doing it
in the other order means building it into `SceneStudio.tsx` and extracting it
afterwards.

### Do NOT extract a shared component library yet

One page is built. A design system abstracted from a single example encodes that
one example's accidents as rules. Copy a pattern into your page and let the real
second and third use cases show where the seam is; the extraction is cheap later
and wrong now. This is a standing instruction from Ritik, not a preference.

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

`pnpm --filter @costume/web test` is **Playwright end-to-end against the real
stack** — a real Postgres, a real MinIO, the real Fastify API and a real Next
build. No mocks, no route interception. Intercepting the API here would test the
components against a fixture, which is exactly what let the prototype look
finished while backing nothing.

It runs happily *while* `pnpm dev` is running: own ports (3100/3101), own
`.next-e2e` build dir, own database, own bucket, `reuseExistingServer: false`.
See `tests/ports.ts` for why — a suite you have to stop working to run is a suite
that quietly stops being run.

There is no unit/component test layer in `apps/web` yet. If your page needs one,
that is a reasonable thing to add — say so first, since it means a new dependency
and a second test command.
- **No `skip`, `skipIf` or `runIf` on a missing key, service or file.** A test
  that stands down when a dependency is absent reports success while verifying
  nothing, and the report is what people act on. Fail loudly, naming what is
  missing and how to start it.
