# Scene Generator — Production Architecture & Build Plan

**Scope of this document:** v1 of the Scene Generator only — *ingest a script → deterministic scene breakdown → AI scene metadata (characters, mood, costume brief) → interactive scene dashboard.* Style recommendations, the customizer canvas, and the taste engine are explicitly out of scope here, but every decision below is made so they drop in without a rewrite.

**Stack decision:** Node/TypeScript end-to-end. **LLM:** Claude (Anthropic API).

> **Which document is this?**
> **`architecture.md`** (this file) is what the system is and why — the product
> spec, the SLOs, the cost model, the LLM contract, the API surface, the schema.
> **`parser-design.md`** is what the parser build learned, especially what
> failed, and nothing about providers, schemas or deployment.
>
> A finding filed in the wrong one is how the next person reads the wrong one.
>
> **Where the two disagree, `parser-design.md` wins on parser mechanism.** This
> document was written before the parser existed; that one records what
> happened when it was built. Sections marked *(superseded)* below are kept
> because the DECISION still stands even though the mechanism named alongside it
> turned out to be wrong.

---

> **A STANDING BIAS TO CHECK FOR: we are better at recording than at showing.**
>
> Found by audit rather than by anyone noticing — `docs/reachability.md`, August
> 2026. Of the eight capabilities a user could not reach, **five were read-backs
> of things the system already records**: what has been spent, shoot time per
> scene, character aliases, the diff a re-parse would make. The data was there,
> correct, and unreachable.
>
> This is the predictable outcome of building data-first, and it is not a
> failure of any one feature — the shoot-time work of the same week returned a
> per-scene array the client type did not carry, so the feature was named
> per-scene and shipped as totals.
>
> **The check: a feature is not done when the API returns it.** When a capability
> lands, name the screen a user reaches it from, and if there isn't one, say so
> in the same breath.


## 0. The one thing to get right first

Everything in this product is downstream of the scene list. If the parser drops a scene, every costume brief, every budget line, and every continuity check inherits that error, and the user loses trust permanently — a costume director who finds one missing scene will go back to printing the PDF.

So the build order is not "MVP of everything." It is:

> **Ship "upload a script → get a perfect scene list" with zero AI first.** Then layer AI on top.

That ordering is also your commercial moat. Anyone can call an LLM. A parser that handles 300 real screenplays — Final Draft exports, scanned PDFs, Indian production formats with `SCENE 12` headers instead of `INT.` — is six months of accumulated edge cases that a competitor can't prompt their way past.

---

## 1. Two honest corrections to the current spec

Before the architecture, two claims in the project doc need adjusting, because designing to them will cause you to build the wrong thing.

### 1.1 "Full breakdown in under 10 seconds" — split this into two SLOs

Parsing a 120-page screenplay into scenes is pure CPU work and finishes in **under 2 seconds**. That promise is safe.

Running Claude over ~130 scenes is not a 10-second operation at any realistic concurrency, and chasing it will push you into one giant prompt containing the whole script — which is exactly the hallucination-and-cost failure mode your doc says you're avoiding.

**Set two separate targets:**

| Stage | Target | User-visible behaviour |
|---|---|---|
| Parse (deterministic) | p95 < 2s | Scene cards appear immediately, fully populated with slugline, location, time-of-day, page range, speaking characters |
| Analyze (Claude) | p95 < 45s for a feature; first scene enriched < 4s | Mood badges and costume briefs **stream in** onto cards that are already on screen |

This is *better* UX than a 10-second spinner, not worse. The user sees 130 real scene cards in under two seconds and watches them light up. Progressive enrichment is the design, not a compromise.

### 1.2 "100% boundary accuracy" — true only for structured formats

| Input | Realistic boundary accuracy | Why |
|---|---|---|
| `.fdx` (Final Draft) | **100%** | The XML literally tags `Type="Scene Heading"`. It is not a parsing problem. |
| `.fountain` | **100%** | Formally specified format. |
| `.pdf` with a text layer, standard US format | **≥ 99%** | Reliable with margin-aware parsing. Residual failures are genuinely malformed scripts. |
| `.pdf`, non-standard / regional formats | **~90–97%** | Needs the format-profiling pass in §3.3 |
| **`.pdf` with a text layer that decodes to the wrong characters** | **Reject, and name the cause** | See below. Not a scanning problem and not a layout problem. |
| Scanned `.pdf` (no text layer) | **Reject in v1** | OCR degrades sluglines badly; a confidently wrong breakdown is worse than an honest error. |

**The fourth row is the one that will surprise you, and it lands on a named target market.** A PDF embedding a system font through a CID encoding whose ToUnicode map does not survive export comes back with the layout **perfectly intact** — right line count, right positions, right margins, histogram converging at full confidence — and **89% of the characters wrong**. Nothing about it looks broken at any stage before the text is read, and every downstream check agrees with the fictional breakdown it produces. There is no partial-credit answer available; the layout is not the problem.

The observed case was macOS DevanagariMT. §3.3 names Indian production offices as a target market, and **the risk is not the script, it is the exporter** — so this is a product fact, not a footnote. Three consequences:

1. A readability assertion runs before any text is trusted, and refusal is the only correct output.
2. **The refusal must name the cause.** *"Re-export with fonts embedded, or send us the `.fdx`"* is actionable; *"could not parse"* gets an angry email.
3. The 89% threshold is a guess with one data point behind it. Revisit against real files before relying on it.

`parser-design.md` §8.

Two consequences for the product:

1. **Add `.fountain` support in v1.** It's ~80 lines of code, it's free accuracy, and screenwriters using Highland/Slugline will hand it to you.
2. **Push users toward `.fdx`.** In the upload UI: *"Have a Final Draft file? Upload that instead — we guarantee an exact breakdown."* This is a one-line UI change that removes your largest accuracy risk.

The merge / add-scene / re-analyze controls already in your mockup are the correct escape hatch for the residual. Keep them prominent.

---

## 2. System architecture

```
Browser
  │  presigned PUT (file never touches your API)
  ├──────────────────────────────► S3 / R2  ── object: orgs/{orgId}/scripts/{sha256}.pdf
  │
  │  POST /v1/scripts { storageKey, sha256, meta }   → 202 { scriptId }
  ▼
┌──────────────────────────────────────────────────────────────┐
│ API (Next.js route handlers or Fastify — stateless, N pods)  │
│  auth · RBAC · quotas · idempotency · enqueue · SSE fanout   │
└──────────────┬───────────────────────────────────┬───────────┘
               │ BullMQ (Redis)                    │ Redis pub/sub
               ▼                                   │
   ┌───────────────────────┐                       │
   │ ingest-worker         │  fetch → sniff type → extract text+geometry
   │ (IO + CPU, conc 4)    │  → detect scanned → store normalized text
   └──────────┬────────────┘                       │
              ▼                                    │
   ┌───────────────────────┐                       │
   │ parse-worker          │  format profiling → slugline detection →
   │ (pure CPU, conc 2,    │  scene blocks → deterministic character cues
   │  worker_threads)      │  → INSERT scenes (one transaction)
   └──────────┬────────────┘                       │
              │ FlowProducer: 1 parent + N children│
              ▼                                    │
   ┌───────────────────────┐                       │
   │ analyze-worker        │  batch 8 scenes/call → Claude tool-use →
   │ (IO bound, conc 40,   │  Zod validate → repair → persist analysis
   │  global token bucket) │  → publish scene.analyzed ────────────────┘
   └──────────┬────────────┘
              ▼
   ┌───────────────────────┐
   │ finalize-worker       │  character alias reconciliation → project
   │                       │  character roster → script.completed
   └───────────────────────┘

   Postgres (primary + replica, PgBouncer)  ·  S3  ·  Redis (noeviction)
```

### 2.1 Why this shape

**Separate worker deployments per queue.** `parse` is CPU-bound and needs ~2 concurrent jobs per core. `analyze` is pure network wait and wants 40+ concurrent jobs per pod. Running them in one process means you either starve the LLM calls or thrash the CPU. Separate Kubernetes deployments / Railway services, scaled on different signals (parse: CPU; analyze: queue depth).

**Presigned direct-to-S3 upload.** Never stream a 25 MB PDF through your API pods. It blocks the event loop, blows request timeouts on hotel wifi, and makes autoscaling meaningless.

**BullMQ FlowProducer**, not a manual counter. One parent job (`finalize`) with N children (`analyze:scene`). The parent only runs when all children settle. Do not hand-roll "increment a counter in Redis and check if it equals N" — it breaks on retries and you will spend a week debugging it.

**Extract the parser as a standalone package** — `@costume/screenplay-parser`, zero runtime dependencies on your app, with a CLI:

```bash
npx screenplay-parser ./corpus/*.fdx --json --stats
```

This is not architectural purity. It's so you can run the parser over 300 scripts in CI in under a minute without booting Postgres, which is the only way the golden corpus in §6 stays honest.

---

## 3. Ingestion & the deterministic parser

### 3.1 Text extraction — the part everyone gets wrong

A screenplay is not plain text. **Character cues, dialogue, action, and sluglines are distinguished by horizontal indentation, not by content.** Any library that gives you a flat string has already thrown away the signal you need.

Use `pdfjs-dist` in Node, read `page.getTextContent()`, and keep the transform matrix for each text item:

```ts
type PositionedLine = {
  page: number;
  y: number;           // baseline, for line clustering
  x: number;           // left edge in points — THE critical signal
  text: string;
  isAllCaps: boolean;
  fontSize: number;
};
```

Then:

1. **Cluster items into lines** by `y` within a tolerance (~2pt) — PDF text comes back as fragments, not lines.
2. **Segregate non-body text BEFORE the histogram** — watermarks, title-page blocks, multi-column dual-dialogue blocks, exporter-emitted wrap fragments. See below.
3. **Compute the left-margin histogram** for the whole document. A standard screenplay produces sharp peaks at roughly 1.5" (action + sluglines), 2.5" (parentheticals), 2.9" (dialogue), 3.7" (character cues). These are the document's own margins — derive them, don't hardcode inches, because A4 vs US Letter and every studio template shifts them.
4. **Assign an element type to each line** from `(margin bucket, all-caps, blank-line context)`.

The margin histogram is what gets you from ~85% to ~99%, and it is the right architectural choice. **Two things originally claimed for it here were wrong, and both are recorded in `parser-design.md` because each cost real content:**

- **It does not solve dual dialogue for free.** A dual block adds phantom peaks on top of the real ones and the left-hand cue then falls in no bucket at all. Multi-column lines are *excluded* from the histogram and classified positionally — the first line in the block is the cue. Per-column histograms were tried and failed: a six-line block has neither the volume for peak detection nor the columns for role ordering. `parser-design.md` §1, §6.
- **Headers and footers are not droppable by y-position.** "Isolated line at a page edge" deletes a real scene heading at the foot of a page; "below the one-inch bottom margin" deletes the last body line of every full page. A footer and a heading at a page foot are geometrically indistinguishable — **font size** is what separates them. And repetition must be keyed on `(text, slot)`, never text alone: keying on text deleted `INT. WAR ROOM - NIGHT` as a running header because it recurred near the top of two pages. `parser-design.md` §2, §6.

**Step 2 is the load-bearing one.** The histogram cannot recognise noise once it is in — every left edge it is given is evidence. Five separate bugs had that shape, including one that returned **a single scene for a 124-page script**. The general defence is not a longer noise list but a robust consumer: *a margin is defined by the text it carries, not by where it sits or how many lines land on it.* `parser-design.md` §1.

Format handlers:

| Format | Library | Notes |
|---|---|---|
| `.fdx` | `fast-xml-parser` | Read `<Paragraph Type="Scene Heading">`. Zero heuristics. Also gives you revision marks and Final Draft's own scene numbers — **preserve those**, production teams reference them by number. |
| `.fountain` | small hand-written lexer | Spec is short; `.` prefix forces a scene heading. |
| `.pdf` | `pdfjs-dist` | As above. Detect zero-text-layer → reject with a clear message. |
| `.txt` / paste | direct | No geometry — fall back to content-only rules with a confidence penalty flagged in the UI. |

### 3.2 Slugline detection

Content rules, applied only to lines already classified as sitting at the action/slugline margin:

```
^\s*(\d{1,3}[A-Z]?[\.\)]?\s+)?            # optional leading scene number
 (INT|EXT|INT\.?/EXT|EXT\.?/INT|I/E|EST)  # setting token
 [\.\s—-]+
 (?<location>.+?)
 (\s+[-–—]\s+(?<time>DAY|NIGHT|DUSK|DAWN|MORNING|EVENING|CONTINUOUS
              |LATER|MOMENTS LATER|SAME|MAGIC HOUR|PRE-DAWN|AFTERNOON))?
 (\s+\d{1,3}[A-Z]?)?$                      # optional trailing scene number
```

**Explicit non-splitters.** Some lines look like headings and must *not* create a scene, or you'll over-split badly — `BACK TO SCENE`, `INTERCUT`, `MONTAGE` (the beats inside it are one scene), a bare `LATER`, transitions, and others.

**The list lives in the code as a versioned rule table, and is deliberately not duplicated here** — a second copy in a document rots into a partial one. Two properties of it are worth stating because they are decisions rather than entries: non-splitters are checked **before any rule**, since `INTERCUT WITH: INT. SUBMARINE B-59 - CONTROL ROOM - NIGHT` contains a complete valid heading and the non-splitter must win; and the trailing heading is *captured* onto the scene rather than discarded.

Maintain these as a **versioned rule table**, not scattered `if`s. Every rule gets an ID, and every scene boundary records which rule fired. When a user reports a bad split, you query for the rule ID and fix it once for everyone. This is the single highest-leverage debuggability decision in the parser.

That decision held up, with one lesson attached: **a rule's stated justification is a claim about behaviour, and an unenforced claim is a comment, not a guarantee.** One rule shipped with a doc comment describing a constraint that no code anywhere checked; it produced twelve false boundaries and the comment read as protection through every review it survived. Every rule now carries a negative test derived from its own stated claim. `parser-design.md` §3.

### 3.3 Format profiling (two-pass) — the regional-script problem

Many scripts, including a large share of Indian production scripts, don't use `INT./EXT.` at all. They use `SCENE 12 — RAILWAY STATION — DAY`, or Devanagari headers, or a numbered list.

So parse in two passes:

**Pass 1 — profile.** Scan the whole document, score candidate header styles:
- `intext` — count of lines matching the INT/EXT pattern
- `numbered` — count of `^SCENE\s+\d+` / `^\d+\.` at the action margin, all-caps
- `custom` — repeated all-caps lines at the action margin with consistent spacing rhythm

**Pick by PRECEDENCE, not by count.** *(superseded — this section originally said "highest match count, sanity-checked against document length"; both halves were built and both failed.)*

- **Count selects the loosest rule.** A permissive candidate style matches more lines than a strict one almost by construction, so "highest count wins" reliably picks the worst rule available. Precedence between styles decides; count is only a tie-break.
- **A density gate needs a page count you do not have.** "80–200 scenes in 120 pages" requires knowing the page count, which is an *estimate* for most text input — and density cannot tell a genuinely compact document from an over-matching rule. A density-only gate rejected twelve of twenty-nine valid fixtures. Replaced by a relative gate and a structural gate that need no page count, with density kept only where a *measured* count of five pages or more is available.

`parser-design.md` §6.

**Pass 2 — parse** with the winning style. Persist `parse_profile` on the script row, expose it in the UI as *"Detected format: Standard US (INT./EXT.) — 134 scenes"* with a **"Wrong? pick another"** control. When the user corrects it, you get a labelled training example for free. Log every correction; they are your parser roadmap.

### 3.4 Characters come from the parser, not the LLM

In a properly formatted script, a **character cue** is an all-caps line at the character margin immediately followed by dialogue. That gives you every **speaking** character in every scene, deterministically, at 100% accuracy and zero token cost.

Strip the suffixes: `(CONT'D)`, `(V.O.)`, `(O.S.)`, `(O.C.)`, `(FILTERED)`, `(PRE-LAP)` — but **keep them as flags**: a `(V.O.)`-only appearance means the character isn't physically present, which is exactly the kind of thing a costume director needs and a naive breakdown gets wrong.

The LLM's job on characters is only the residual:
- **Non-speaking presence** — "VIKTORIA watches from the doorway" with no dialogue
- **Background counts** — the mockup's "18 detected" for the Palace Ball is mostly extras, and that's an LLM judgment
- **Alias resolution** — `VIKTORIA` / `CAPT. VIKTORIA` / `THE CAPTAIN` are one person

That split cuts your token spend meaningfully and removes an entire class of hallucination.

**As built, the model never sees the roster as a question.** It is handed the parser's speaking roster as given fact and asked only for the *delta* — see §4.3. That is a stronger form of the same split: the model cannot re-derive a roster it was told not to touch, so it cannot disagree with the parser about who speaks.

---

## 4. The Claude layer

### 4.1 Model choice and routing

Current API models and list pricing:

| Model | ID | Input / Output per MTok | Use |
|---|---|---|---|
| Claude Haiku 4.5 | `claude-haiku-4-5` | $1 / $5 | **Default** for scene metadata extraction |
| Claude Sonnet 5 | `claude-sonnet-5` | $3 / $15 | Escalation: validation failure, low confidence, unusually long or ambiguous scenes |
| Claude Opus 5 | `claude-opus-5` | $5 / $25 | Not needed for v1 extraction; reserve for the taste engine and creative costume generation later |

Route Haiku-first, escalate on failure. Persist `model` and `prompt_version` on every analysis row so you can answer "why did this scene get tagged ROMANTIC" three months later.

> **BUILD STATUS.** Haiku-first is built — `packages/llm/src/providers/anthropic.ts` defaults to `claude-haiku-4-5`, and §4.4's whole cost case depends on that default rather than on a routing decision made per request. **Escalation to Sonnet 5 on validation failure is NOT built.** A retry today re-runs the *same* model, and a second failure records the scene as failed. Stated here rather than left implied, because a document describing a path the code does not have is worse than one describing nothing: it gets implemented against, and the gap is invisible until a bill or an error rate says otherwise.
>
> The pricing table in that adapter is dated, and needs to be. It carried Opus 5 at Opus 4-era rates for a while and would have over-reported production cost by 3×. Nothing about the resulting figure would have looked wrong — **a price with no verification date is a number nobody knows whether to trust.**

### 4.2 Batching and prompt caching

**Batch 8 scenes per request.** The reasoning:

- Too few → you re-pay for the system prompt and project bible on every call
- Too many → one bad scene fails eight neighbours, output tokens balloon, and latency per unit of visible progress gets worse

Structure every request so the cacheable prefix is identical across all calls for a script:

```
[system, cache_control: ephemeral]   ← extraction instructions, mood taxonomy, output contract
[user block 1, cache_control: ephemeral] ← project bible: title, format, genre, cast list,
                                            production house, era/setting notes
[user block 2, NOT cached]              ← the 8 scenes for this call
```

Cached prefix reads bill at roughly a tenth of input rate. **Consequence for the scheduler:** all analyze jobs for one script must be enqueued together and run inside the cache window — do not interleave scripts on a worker in a way that lets the cache expire between calls. Give each script's children the same job priority and enqueue as a single Flow.

### 4.3 Strict output via forced tool use

Do not ask for JSON in prose and parse it. Define a tool and force it:

```ts
const emitSceneAnalysis = {
  name: "emit_scene_analysis",
  description: "Emit structured costume-relevant metadata for each scene provided.",
  input_schema: {
    type: "object",
    required: ["scenes"],
    properties: {
      scenes: {
        type: "array",
        items: {
          type: "object",
          required: ["scene_ref","mood_tag","mood_label","present_characters",
                     "setting_type","costume_brief","confidence"],
          properties: {
            scene_ref:  { type: "string" },
            mood_tag:   { type: "string",
                          enum: ["intense","action","romantic","tense",
                                 "peaceful","melancholic","laughter"] },
            mood_label: { type: "string", maxLength: 40 },   // "Tense / Strategic"
            present_characters: {
              type: "array",
              items: { type: "object", required: ["name","speaking","physically_present"],
                properties: { name:{type:"string"}, speaking:{type:"boolean"},
                              physically_present:{type:"boolean"},
                              prominence:{type:"string",enum:["lead","supporting","background"]} } }
            },
            background_count: { type: "integer", minimum: 0 },
            setting_type: { type: "string" },                 // "Indoor War Room"
            time_of_day:  { type: "string", enum: ["DAY","NIGHT","DUSK","DAWN","UNSPECIFIED"] },
            weather:      { type: "string" },
            costume_brief:{ type: "string", maxLength: 600 },
            continuity_notes: { type: "array", items: { type: "string" } },
            confidence:   { type: "number", minimum: 0, maximum: 1 }
          }
        }
      }
    }
  }
};

// tool_choice: { type: "tool", name: "emit_scene_analysis" }
// temperature: 0
```

`mood_tag` is a **closed enum matching your CSS classes** (`.mood-tag.intense`, `.action`, `.romantic`, `.tense`, `.peaceful`, `.melancholic`, `.laughter` in the mockup). Free-text moods would break the UI silently. `mood_label` carries the human-readable string the detail panel shows.

Validate with the same Zod schema the tool schema is generated from (single source of truth). On failure: **one** repair attempt that includes the validation error, escalated to Sonnet 5. On second failure, mark that scene `analysis_failed` and move on. **A failed scene must never fail the script.**

#### As built — and the direction every change went

The shape above is the design intent. The implemented schema (`packages/llm/src/schema.ts`) diverges from it in five places. **Every divergence moves work AWAY from the model, which is the direction the standing rule wants.** Anyone implementing against the original block above would move it back, so the differences are stated rather than left to be discovered:

| Above | As built | Why |
|---|---|---|
| `present_characters` = everyone present, each with `speaking` and `prominence` | **The DELTA only** — people physically present who are *not* in the parser's roster. No `speaking` field | The parser owns who speaks, at 100%. Asking the model to restate it invites disagreement with a deterministic fact, and costs tokens to do it |
| `time_of_day` enum in the model's output | **Absent** | The parser reads it off the slugline |
| `confidence` for the whole extraction | **`mood_confidence`** only | A single confidence over nine heterogeneous fields is uninterpretable. Mood is the one subjective field, so it is the one that gets a confidence |
| 7-value mood enum | 7 values **plus a `none` sentinel and a separate `mood_applicable` flag** | `none` must be a value the model can *return* — an OMITTED slot or an empty scene has no mood, and the hallucination check depends on being able to tell "declined" from "invented" |
| — | **`scene_ref` echo integrity**, checked exactly once per scene, plus a batch-degeneracy guard | Batching is what makes the cost model work; a batch that answers as one unit, or drops a scene, must be detectable rather than silently averaged in |

Two further code-side behaviours exist because a deterministic problem does not belong in a prompt: **roster repeats and duplicate entries are stripped after the response**, not asked against in the instructions. Both counts are reported, and a *rising* count means the prompt is drifting.

#### A ban list is about DIRECTION, not keywords

The schema is generated by a hand-written walker that **throws** on any construct outside an allowed subset — fourteen banned keywords. The list exists to stop the schema being **relaxed** to make something pass: dropping a constraint, widening a type, letting a union through so one provider stops complaining. Every one of those makes the contract weaker and the eventual failure quieter.

So the test to apply to a proposed exception is not *is this keyword on the list* but **which way does it move the contract**.

The worked example, now historical, was `additionalProperties`. It is on the banned list. A provider briefly evaluated MANDATED `additionalProperties: false` on every object in a strict schema, and refusing it on sight of the keyword would have enforced the letter of the rule against its purpose — because `false` there FORBIDS extra keys. It removes no constraint, widens no type, weakens no validation; the schema after it is strictly more restrictive than the schema before. It was approved on exactly that reasoning.

That provider is gone and the dialect with it, so nothing emits the keyword today and the banned-keyword test asserts the canonical schema is clean on all fourteen with no exemption at all. **The rule is what survives, not the exception.**

Two conditions made that exception safe, and any future one has to meet both:

- **A provider DIALECT, never a change to the canonical schema.** The canonical schema and every other dialect stay clean, so a requirement from one provider cannot leak into another that did not ask for it.
- **The exemption is exactly one keyword, and a test says so** — asserting both that the dialect carries the required construct and that it carries none of the other thirteen. A dialect-aware test that grew permissive would retire the guard silently, which is the failure mode that costs most.

### 4.4 Cost model

A 120-page feature, ~130 scenes, ~30k tokens of script text, batched 8-per-call = ~17 calls:

| | Per call | Per script (17 calls) |
|---|---|---|
| Cached prefix (system + bible) | ~2,000 tok @ ~$0.10/MTok | ~$0.003 |
| Scene text (uncached input) | ~2,200 tok | ~37k tok → **$0.037** |
| Structured output | ~1,300 tok | ~22k tok → **$0.111** |
| **Total (Haiku 4.5)** | | **≈ $0.15 / feature film** |
| Same on Sonnet 5 | | ≈ $0.45 / feature film |

At 3,000 active users × 2 scripts/month = 6,000 scripts → **~$900/month** in inference on Haiku. Re-analyses and escalations maybe double it. This is comfortably inside any sane per-seat price and confirms Haiku-first is the right default.

**Use the Batch API (50% discount) for re-analysis of an entire script**, which is a background operation nobody is watching. Keep interactive single-scene re-analysis on the streaming API.

### 4.4b Element tagging, and the only shape the accelerator may take

**BUILT: the mechanism, on one category.** A tag is an operation in the
append-only log naming a scene, a category and the text span that triggered it.
It replays across a re-parse by fingerprint, undoes like a merge, and carries
who made it. The category vocabulary is a TABLE — thirteen rows, one enabled —
so a fourteenth category is a row rather than a migration.

**NOT BUILT, and specified here so it is built in this shape or not at all:**
the model proposes candidate tags and a person confirms or rejects.

```
   parser and model PROPOSE          a person DISPOSES
   ─────────────────────────         ─────────────────
   candidate spans, ranked           confirm  -> a `tag` operation is appended
   with the evidence that            reject   -> nothing is written
   raised them                       ignore   -> nothing is written
```

**Why this shape and no other.** It is the only one that has worked on this
project, every time it has been tried: the parser proposes costume spans and a
director splits or joins them; the validator proposes a refusal and a person
reads the reason; the alias check proposes a pair and a person decides. The
inverse — the model deciding and the person auditing afterwards — is the shape
that failed four times on non-speaking presence, and it failed because the
decision is judgement rather than fact.

**THE RULE THAT MAKES IT SAFE, and it is not negotiable:**

> A proposal that has never been confirmed must never reach a count.

Not the songs figure, not the summary, not a schedule, not an export. A
candidate is a suggestion sitting beside a button; it becomes an element when a
`tag` operation exists, and only then. This is the same rule as a costume with
no look, a model with no price on file, and a rate card nobody entered —
**nothing enters a number without a human behind it** — and it is the rule that
lets the count be described as "tagged by you" without that being a lie.

Two consequences worth stating because they are easy to get wrong later:

- **Storing a proposal is fine; counting it is not.** Proposals may be persisted
  so the offer survives a reload. They live outside the operation log precisely
  so no replay can mistake one for an edit.
- **`propagated` is recorded on the tag.** "A person tagged 7 scenes" and "a
  person tagged 1 and accepted 6" are different facts about how much judgement
  was applied, and only the second is auditable later if the flag is kept.

### 4.5 Guardrails that matter at scale

- **Global token bucket in Redis** mirroring your Anthropic org rate limits (ITPM/OTPM). Workers acquire before calling. Waiting on your own limiter is dramatically better than eating 429s and burning retry budget.
- **Per-org concurrency semaphore.** One production house uploading a 12-episode series must not starve everyone else. Cap concurrent *scripts* per org (start at 3); queue the rest.
- **Cost ceiling per script.** Hard-stop at, say, 3× expected token spend, mark the script `budget_exceeded`, alert. This is your defence against a pathological input (a 900-page "script" that's actually a novel) quietly costing $400.
- **Idempotency by content.** Analysis job key = `hash(sceneText + promptVersion + model)`. Re-analyze on unchanged input with an unchanged prompt is a cache hit, not a bill.

> **BUILD STATUS — FIXED 2026-08-19.** Recorded here rather than deleted: the
> defect was found by reading the call graph, not by a failure, and the shape is
> worth keeping in front of whoever adds the next guard.
>
> **What it was.** `assertUnderCeiling()` had exactly one caller and it was the
> eval CLI. `analyse.ts` passed no `onBatchComplete`, so nothing checked spend
> between batches; `MAX_COST_PER_SCRIPT_USD` was read *after* the run and only
> assigned `job.error`, which is a receipt rather than a guard; `runLooks`
> drew five times per costume — 175 calls on a feature — with no ceiling at all.
> A UI button, pressed more often than a command is typed, could spend without
> anything objecting.
>
> **What it is now.**
>
> - `analyse.ts` reads what the script has already cost **before** the run, and
>   a script already over its allowance is refused without spending anything.
>   During the run `onBatchComplete` checks between scenes.
> - `runLooks` checks between DRAWS, not between costumes, so a run is crossed
>   by at most one call.
> - Both routes answer **409 with `spentUsd` and `ceilingUsd`**. "It stopped"
>   without "it had spent $x" sends somebody to the logs for a figure the
>   response already had.
> - The looks ceiling **scales with the work**: `costumes x draws x $0.00013 x 3`,
>   where $0.00013 is measured — three five-draw runs over the 112-scene script
>   cost $0.0225 for 175 calls. A flat figure would either block a legitimately
>   larger script or sit so far above a normal run that it stops being a guard,
>   which `DEFAULT_MAX_COST_USD` was briefly doing at $0.25.
>
> **ONE DELIBERATE DEPARTURE FROM THE FIX SKETCHED ABOVE.** That sketch said
> `resetUsage()` before a run. It must not: the accumulator is process-wide, and
> resetting it would wipe the accounting of any run already in flight — on a
> server that is a guard which disables another guard. The runs snapshot
> `currentUsage().usd` and check the DELTA instead. Concurrency then inflates a
> run's delta, which aborts EARLY rather than late; that is the safe direction
> for a spend guard and it is written where the check is.
>
> **And it is tested, which is the part that was missing before.** A ceiling
> nobody has watched stop anything is untested — that is exactly how this one
> survived. `apps/api/test/budget.test.ts` drives the accumulator and asserts
> both guards fire with the right figures, and `apps/api/test/scripts.test.ts`
> proves the whole chain over HTTP: a script already past its allowance gets a
> 409 carrying the spend, before any provider is called.
>
> Deliberately recorded here rather than in `parser-design.md`: that file is
> about what the parser build learned and says so at the top, and this is a
> providers-and-deployment concern, which is this document's half of the split.

---

## 5. Data model, jobs, and API

### 5.1 Schema (Postgres + Prisma or Drizzle)

```sql
orgs(id, name, plan, created_at)
users(id, email, ...)
memberships(org_id, user_id, role)        -- owner | admin | designer | viewer

projects(id, org_id, title, production_house, format, genre[], cast_input text[],
         songs_count, created_by, created_at)

scripts(id, project_id, org_id, filename, mime, byte_size, sha256,
        storage_key, source_format,            -- fdx | fountain | pdf | txt | paste
        parse_profile jsonb,                   -- detected style + margin histogram
        parser_version, status,                -- uploaded|extracting|parsing|analyzing|ready|failed
        page_count, scene_count,
        warnings jsonb,                        -- parse SUCCEEDED but is less certain; see §5.3
        error jsonb, created_at)

scenes(id, project_id, script_id, org_id,
       order_key numeric(30,15),               -- fractional ordering, see below
       display_number text,                    -- "12", "12A", "09M" — from source if present
       slug text,                              -- "INT. WAR ROOM - NIGHT"
       location text, int_ext text, time_of_day text,
       page_start integer, page_end integer,      -- PHYSICAL index, 1..page_count
       page_start_offset numeric, page_end_offset numeric,  -- fraction down the page, 0..1
       printed_page_start text, printed_page_end text,  -- as PRINTED. text, not numeric
       eighths int, eighths_source text,          -- 'measured' | 'estimated'
       body text,                              -- raw scene text
       body_hash text,
       origin text,                            -- parsed | manual | merged
       merged_from uuid[],
       boundary_rule_id text,                  -- which parser rule created this split
       status text,                            -- draft | analyzed | approved | pending | failed
       user_overrides jsonb,                   -- fields the user hand-edited; never clobbered
       created_at, updated_at)

scene_analyses(id, scene_id, org_id, model, prompt_version, input_hash,
               mood_tag, mood_label, setting_type, weather, background_count,
               costume_brief text, continuity_notes text[], confidence numeric,
               tokens_in int, tokens_out int, cost_usd numeric,
               latency_ms int, is_current bool, created_at)

characters(id, project_id, org_id, canonical_name, is_from_cast_input bool,
           first_scene_id, scene_count int, created_at)
character_aliases(character_id, alias, source)          -- 'CAPT. VIKTORIA' -> Viktoria
scene_characters(scene_id, character_id, speaking bool, physically_present bool,
                 prominence text, source text)          -- 'parser' | 'llm' | 'user'

jobs_audit(id, org_id, script_id, queue, job_id, status, attempts, error, ts)
usage_events(org_id, kind, tokens_in, tokens_out, cost_usd, ts)   -- billing + quotas
```

**Design notes worth defending in review:**

- **Two page spaces, and they disagree routinely.** `page_start` / `page_end` are the **physical** index — **`integer`**, matching `Scene.pageStart`, because a page index is a whole number and `numeric` would admit `12.5` in a space where that means nothing. The sub-page position is a separate concern and has its own column: `page_start_offset` / `page_end_offset`, `0..1`. *(This section said `numeric` until the schema was built from the type; the type is the source of truth for the scenes table, so the doc follows it.)* They are the only space arithmetic happens in: 1-based, always consistent with `page_count` — eighths, page ranges, and any future strip board. `printed_page_start` / `printed_page_end` are **what is printed on the page**, and they are **`text`, not `numeric`**. Revised scripts carry A-pages using the same insertion convention as scene numbers — 22, 22A, 22B — so a numeric column silently truncates `"22A"` to `22` and collapses two distinct pages into one row's worth of meaning. An extract that begins on printed page 22 has `page_start = 1` and `printed_page_start = '22'`; that is normal and **must never be reconciled**. The physical index is for arithmetic, the printed number is what a human looks for when you tell them where to turn. *(The printed pair was missing from this spec entirely until the parser produced it.)*
- **`order_key` as a fraction, not an integer.** "Add Scene" between 12 and 13 gets key `(k12 + k13) / 2`. No renumbering, no write amplification, no lost updates when two designers insert simultaneously. `display_number` is a separate, purely cosmetic string. (LexoRank strings work equally well; pick one and be consistent.)
- **`user_overrides` as a jsonb overlay.** When the writer sends draft #4 and you re-parse, you diff by `body_hash` and *re-apply* the user's edits to matching scenes. Without this, every new draft destroys days of work — and script revisions are the norm, not the exception, in pre-production. This is the single feature that will decide whether real productions keep using the tool.
- **`scene_analyses` is append-only with `is_current`.** Re-analyze creates a row; it never overwrites. You get free version history, A/B comparison across prompt versions, and per-scene cost attribution.
- **`org_id` denormalized onto every table.** It makes Postgres Row-Level Security policies trivial and one-line-enforceable. Turn RLS on. Multi-tenant leakage of an unreleased screenplay is a company-ending event, not a bug.

### 5.2 Queues (BullMQ)

| Queue | Concurrency | Attempts | Notes |
|---|---|---|---|
| `ingest` | 4/pod | 3, exp backoff | Downloads from S3, sniffs type, extracts text |
| `parse` | 2/pod, `worker_threads` | 2 | CPU-bound; isolate so a pathological PDF can't block the event loop |
| `analyze` | 40/pod | 4, backoff + jitter | Behind the global token bucket |
| `finalize` | 8/pod | 3 | Flow parent: alias reconciliation, roster build, completion event |
| `*-dlq` | — | — | Terminal failures; scene lands `failed`, UI shows "Re-analyze" |

`Redis maxmemory-policy` **must** be `noeviction`. BullMQ silently loses jobs under `allkeys-lru`, and you will discover this at 2am with a customer on the phone.

Every job carries `{ orgId, scriptId, traceId }`. Every log line and every span carries the same triple.

### 5.3 API surface

```
POST   /v1/projects/:id/uploads          → { uploadUrl, storageKey }   presigned PUT
POST   /v1/projects/:id/scripts          → 202 { scriptId }            Idempotency-Key required
GET    /v1/scripts/:id                   → status, counts, parse_profile, warnings[], error
GET    /v1/scripts/:id/stream            → SSE progress
PATCH  /v1/scripts/:id/reparse           → { profileOverride } re-run with corrected format

GET    /v1/projects/:id/scenes?cursor=&limit=50   → cursor-paginated
PATCH  /v1/scenes/:id                    → title, status, mood override, body   (writes user_overrides)
POST   /v1/scenes                        → { afterSceneId, title }              manual add
POST   /v1/scenes/merge                  → { sceneIds[] }                       returns merged scene
POST   /v1/scenes/:id/split              → { atOffset }                         ← add this; merge alone isn't enough
POST   /v1/scenes/:id/reanalyze          → 202
POST   /v1/scenes/bulk-status            → { sceneIds[], status }               approve many at once
```

- **`Idempotency-Key` on every POST**, stored 24h. Double-clicking "Generate Scenes" on a flaky connection must not produce two breakdowns and two bills.
- **Cursor pagination**, never `OFFSET`. 200-scene scripts today; a 12-episode series is 1,500+.
- **Add `split`.** Your mockup has merge but not split. Over-splitting and under-splitting are both real parser failure modes; users need both directions or they'll hit a wall the first time a montage collapses into one card.

**`warnings[]` is not decoration, and it is a hole in the current spec.** The parser already emits warnings the API has nowhere to put. `error jsonb` covers the case where parsing *failed*; there is no channel at all for **a parse that succeeded but that the parser itself is unsure about**, and today such a parse arrives at the UI looking identical to a confident one.

The concrete case is `low_margin_confidence`. Segregating page furniture can leave a short document with too few left edges to cluster, at which point margin confidence drops below its threshold and **every geometry-gated rule stops trusting it** — the parser correctly falls back on text-only rules and returns a worse parse. The behaviour is right. The silence is not.

And it is not an edge case. **The shorter and more heavily furnished the document, the more the parser falls back on text alone** — and a few revised pages, watermarked, under NDA is exactly what a costume director sends first. The most likely first document is the most likely to be silently degraded.

```
warnings: [{ code, severity, message, sceneIds?, evidence? }]
  low_margin_confidence   the geometry was not trustworthy; text-only rules ran
  format_profile_weak     the winning header style won narrowly
  no_scene_numbers        spec script; nothing to preserve at lock
```

Persist on the `scripts` row alongside `parse_profile`. A warning is a **product surface**, not a log line: the UI has to show that this breakdown is less certain, and the user has to be told rather than quietly given a worse result. `parser-design.md` §1.

### 5.4 Realtime progress

**SSE, not WebSockets.** Progress is strictly server→client, SSE survives proxies and load balancers with far less operational pain, and it reconnects natively with `Last-Event-ID`.

Fanout: workers `PUBLISH` to Redis channel `script:{id}`; any API pod holding an SSE connection for that script relays. This keeps API pods stateless and horizontally scalable — no sticky sessions.

Event stream:

```
event: scene.parsed      data: { sceneId, order, slug, characters }   ← ×130, sub-2s
event: script.parsed     data: { sceneCount: 134, profile: "intext" }
event: script.warning    data: { code, severity, message }            ← see §5.3
event: scene.analyzed    data: { sceneId, moodTag, moodLabel, brief } ← streams in
event: scene.failed      data: { sceneId, reason }
event: script.completed  data: { analyzed: 132, failed: 2, costUsd: 0.16, warnings: 1 }
```

`script.warning` fires **before** `script.parsed`, so the UI can mark the breakdown as lower-confidence at the moment the cards appear rather than retroactively. `script.completed` carries the count so a client that reconnected mid-stream and missed the individual events still knows to fetch them. A warning that only exists in a stream a client can miss is a warning that does not exist.

Frontend: virtualize the scene strip (`@tanstack/react-virtual`). 134 cards with images will jank on a designer's laptop otherwise. Optimistic updates on merge/edit with rollback on error.

---

## 6. Testing — this is what makes it production-grade

### 6.1 Golden corpus (build this in week 1, before the parser)

**As built: 52 synthetic fixtures**, plus a separate set of real client scripts held outside the repository. That is a deliberate split, not a shortfall against the "40–60 real screenplays" this section originally called for:

- **The tracked corpus is synthetic and adversarial.** Each fixture is constructed to exercise one named failure — a watermark crossing body text, a dual-dialogue block, an exporter that orphans wrapped words, a heading whose two printed scene numbers disagree, a PDF whose text layer decodes wrongly. Real scripts are mostly ordinary, so a corpus of real scripts is mostly redundant; you cannot commission a screenplay that happens to contain the bug you need.
- **Real scripts are under NDA and cannot be committed**, so they live outside the repo and are read where they lie, never copied in. They are what proves the synthetic set is not self-congratulatory — the single-scene-from-124-pages bug came from a real script and no fixture predicted it.
- Formats covered: `.fdx`, `.fountain`, text, and PDF-with-geometry.

For each, store hand-written expectations with the scene count and every slugline. Then:

```
npm run corpus            # parses all, diffs against expected
```

**CI gate:** boundary F1 must not regress, ever. New parser rule that fixes one script but breaks two? CI catches it before merge. This one harness is the difference between a parser that improves for two years and one that rots.

Three disciplines make it worth having, all in `parser-design.md` §4: expectations are **hand-written, never generated** (the moment a tool can produce them, the corpus records what the parser does instead of what it owes you); `corpus:mutate` disables one mechanism at a time and asks whether anything fails, which measures the **corpus** rather than the parser; and cross-format `identicalTo` pairs run the same content down two paths and demand the same answer, which is the only thing that catches a guard one path has quietly stopped applying.

### 6.2 LLM evals

**As built: 82 labelled scenes in three cohorts, plus 25 real scenes held locally** — not the ~200 this section originally called for, and reported per cohort rather than merged:

| Cohort | n | What it is |
|---|---|---|
| `fixture` | 40 | Derived from the parser corpus. Free, and adversarial by inheritance |
| `authored` | 17 | Written to close class gaps, each to a *situation* rather than to a mood |
| `real` | 25 | Real client scenes. Gitignored, never committed |

**The cohorts are never merged into one number.** The `authored`-minus-`real` gap *is* the measurement — it says how optimistic the synthetic set is. It is printed beside the per-cohort **label correction rate**, because a gap caused by sloppy real labels and a gap caused by genuinely hard real scenes look identical otherwise.

Measure on every prompt change:

| Metric | Target | Note |
|---|---|---|
| Character recall (physically present) | ≥ 0.97 | Missing a character is the costly error |
| Character precision | ≥ 0.92 | Hallucinated characters erode trust fast |
| Mood tag agreement | ≥ 0.75 | **First measure human–human agreement.** Mood is subjective; if two costume designers only agree 0.78 of the time, 0.75 is a ceiling, not a failure. Report against that baseline, never against 1.0 — and suppress the ceiling itself below a minimum number of reviewed labels, or it becomes an estimate off one observation |
| Schema validity (first attempt) | ≥ 0.99 | Forced tool use should make this near-perfect. **First attempt**, because a provider needing two goes costs twice as much and fails twice as often, and a retried success hides both |
| **Provider failures** | **counted SEPARATELY, never folded into any quality metric** | **Non-negotiable — see below** |
| Cost per script | < $0.25 | CI assertion — catches prompt bloat |

**Why provider failures get their own column.** An eval run once reported schema validity of **0.125**. It was not a model that could not produce valid JSON; it was 49 HTTP 429s, and the unanswered scenes had landed in the validity column. That number was one report away from entering the record as a quality figure for a model, and every subsequent comparison against it would have been meaningless.

Rate limits, quota exhaustion, network failures, and truncated responses (`finish_reason: length`) are **client-side facts about our infrastructure**. They must never be able to depress a number describing the model. The instrument needs the same adversarial testing as the thing it measures — a measurement tool that fails silently produces confident wrong numbers, which is the one failure mode this project exists to avoid.

Run evals in CI on any change to `prompt_version`. Store results; a prompt change that improves mood and quietly tanks character recall must be visible before it ships. Every result records the **model** it ran on, not just the provider — a router can send a provider name you recognise to a model you did not choose.

### 6.3 Load test before beta, not after

`k6` scenario: 100 concurrent script uploads, 130 scenes each = 13,000 LLM calls. What you're looking for is not throughput, it's **failure shape**: does the token bucket hold, does per-org fairness actually work, does the DLQ fill, does Postgres run out of connections (it will, without PgBouncer), does memory climb in the parse worker.

---

## 7. Production concerns

### Security & confidentiality

Unreleased screenplays are among the most leak-sensitive documents in the industry. Treat this as a first-class feature, and say so in your sales material — it's a differentiator against "just paste it into ChatGPT."

- **Postgres Row-Level Security** keyed on `org_id`, enforced at the DB, not just in application code
- **S3 per-org key prefixes** + bucket policy; presigned URLs expire in 5 minutes; SSE-KMS at rest
- **Anthropic API inputs are not used for training by default**; request **zero data retention** for your org and put that in writing on your security page
- **Audit log** every script read/download with actor + IP; productions will ask for it
- **Hard delete on request** — S3 object, DB rows, and derived text. Build the delete path in v1; retrofitting deletion into a system with denormalized copies is miserable.
- Signed webhook secrets, short-lived JWTs, rate-limited auth endpoints

### Config is part of the surface

**Deleting something from the code does not remove it from the system if a config value can still route to it.**

A provider was removed — adapter, tests, env vars, union member, registry entry, docs, verified by grep down to a single historical note — and the very next evaluation ran on it anyway, because a model id naming it was still sat in a local `.env` and the *replacement* provider was a router. The result was real, attributed to the wrong model, and would have been quoted as the replacement's first number.

A removal is not complete until the config paths that could reach the removed thing are gone too: env files, defaults, model ids, feature flags, and anything else a value can select. And the **artefacts** count — a stale result file sat in a comparison table naming a provider that no longer existed.

What saved it was that every result records the **model** it ran on. A report that had recorded only the *provider* would have named the router, and been silently wrong.

Two rules follow, and both cost more in production than in a test harness:

- **Config is deployment surface.** Anything that selects behaviour at runtime — model ids, provider names, feature flags, thresholds shipped as env vars — is part of what you deploy and part of what you audit. It is not "just config."
- **Record the resolved value, not the requested one.** Log what actually ran, not what was asked for. The gap between the two is where this class of error lives.

This is the same shape as a guard that stays in the code and quietly stops applying to anything — see `parser-design.md` §3, where it appears three times inside the parser.

### Observability

OpenTelemetry, one trace per script spanning upload → parse → all analyze children → finalize. Ship to Grafana Tempo / Honeycomb / Datadog.

Dashboard, day one:

- `parse_duration_p95`, `scenes_per_script` distribution (a sudden drop = parser regression in the wild)
- `llm_latency_p95`, `llm_error_rate`, `schema_repair_rate` (rising repair rate = prompt drift)
- `queue_depth` and `oldest_waiting_job_age` per queue — **the two numbers that tell you to scale**
- `cost_per_script_p95` and daily spend, with a budget alert
- `parse_profile_override_rate` — how often users correct your format detection. This is your parser backlog, ranked.

### Scaling

| Component | Scale on | Notes |
|---|---|---|
| API pods | CPU + RPS | Fully stateless; SSE connections are cheap, but tune file-descriptor limits |
| parse workers | CPU | Vertical first — a bigger box beats more pods for CPU-bound parsing |
| analyze workers | `queue_depth` | The real ceiling is your Anthropic rate limit, not your pods. Request a limit increase before beta. |
| Postgres | Read replica for scene listing | **PgBouncer in transaction mode from day one** — Node + many pods exhausts connections shockingly fast |
| Redis | Managed, `noeviction` | Separate instance for BullMQ vs cache; never share an eviction policy |

**Cost per user at 3,000 users:** ~$900/mo inference + ~$400/mo infra. Trivial against film-production budgets. Your constraint is accuracy and trust, not unit economics — spend engineering time accordingly.

---

## 8. Build plan

Assumes one to two engineers. Each milestone ends in something demoable.

### M0 — Foundations (3–4 days)
Monorepo (Turborepo): `apps/web`, `apps/worker`, `packages/screenplay-parser`, `packages/db`, `packages/llm`. Docker Compose (Postgres, Redis, MinIO). Drizzle/Prisma migrations. Auth + orgs + RBAC. OpenTelemetry + Sentry wired before any feature code. CI: typecheck, lint, test, corpus.
**Done when:** `docker compose up` gives a working authed app skeleton with a green pipeline.

### M1 — Parser (1.5–2 weeks) ← *the milestone that matters*
Golden corpus assembled first. `.fdx` + `.fountain` + PDF-with-geometry extraction. Margin histogram. Format profiling. Slugline rules with rule IDs. Deterministic character cue extraction. Standalone CLI + corpus harness in CI.
**Done when:** upload a script → 134 accurate scene cards in the UI, page ranges and speaking characters populated, **zero AI involved**. Corpus F1 ≥ 0.99 on structured formats.

*This alone is a product a costume director would use.*

### M2 — AI enrichment (1.5 weeks)
BullMQ + FlowProducer. Claude tool-use extraction, Zod validation, repair path, Haiku→Sonnet escalation. Prompt caching + batching. Global token bucket. SSE progress. Mood badges and costume briefs streaming onto cards.
**Done when:** cards enrich progressively, p95 < 45s per feature, a deliberately failed scene shows "Re-analyze" and doesn't break the script.

### M3 — Scene operations & revisions (1 week)
Merge / split / add / approve / bulk-approve with fractional ordering and idempotency. `user_overrides` overlay. **Script revision re-parse with edit preservation** — upload draft #4, keep the work.
**Done when:** re-uploading a modified draft preserves every approval and hand-edit on unchanged scenes, and clearly flags what changed.

### M4 — Hardening (1 week)
Per-org quotas and concurrency caps. Cost ceilings. DLQ + admin replay. RLS. Audit log. Delete path. LLM eval suite in CI. k6 load test at 100 concurrent scripts. Runbook for the top five failure modes.
**Done when:** load test passes, you can explain and reproduce any scene's result from `prompt_version` + `input_hash`.

### M5 — Closed beta (2 weeks)
Three real productions. Instrument `parse_profile_override_rate` and every merge/split action — **each one is a labelled parser failure**. Weekly corpus additions from real customer scripts (with permission).
**Done when:** ≥ 95% of scenes need no manual boundary correction across all three productions.

**Total: ~7 weeks to a defensible v1.**

---

## 9. Decisions to make this week

1. **Hosting:** Railway/Render (fast, fine to ~10k users) vs AWS ECS/EKS (more control, more setup). Recommend Railway for beta, with everything containerized so the move is mechanical.
2. **ORM:** Drizzle (lighter, better SQL escape hatch, plays well with RLS) vs Prisma (nicer DX, heavier). Lean Drizzle given the RLS requirement.
3. **`.fountain` in v1?** Recommend yes — cheap, free accuracy.
4. **Scanned PDFs:** reject in v1 with a clear message. Revisit with OCR + a mandatory human-review step, never silently.
5. **Anthropic rate limits:** check your current org tier now and request an increase before M2, not during it.
6. **Corpus sourcing:** start collecting scripts this week. It's the long pole and it's not engineering work — it can run in parallel with M0.

---

## 10. What I'd watch out for

- **Do not let "AI-powered" pull you into sending the whole script to the model.** The parser is the product; the LLM is a garnish that adds mood and briefs. Every time you're tempted to solve a parsing problem with a prompt, you're trading a permanent fix for a probabilistic one.
- **Scene numbering is sacred.** Once a production locks a shooting schedule, scene 47 is scene 47 forever, even after rewrites — that's why real scripts have 47A and 47B. `display_number` must be user-editable and never auto-renumbered.
- **Eighths of a page** (the industry unit for scene length) should come out of the parser in M1. Every producer expects it, and its absence marks the tool as built by someone outside the industry. *(superseded: this originally said "nearly free once you have page geometry". It is not. It was contested twice and implemented wrongly twice, both times producing plausible numbers — measuring across page breaks bills two inches of margin to a scene, and normalising against the fullest page makes an eighth mean something different in every document, which defeats the entire purpose of a unit a strip board adds together. The formula is written down once, in `parser-design.md` §10. **A page constant is never derived from the content printed on the page.**)*
- **Ship the boring escape hatches.** Merge, split, edit, re-analyze, re-parse-with-different-format. A tool that's 97% accurate with good correction UX beats one that's 99% accurate with none.

---

*Sources for model IDs and pricing: [Claude models overview](https://platform.claude.com/docs/en/about-claude/models/overview), [Claude pricing](https://docs.anthropic.com/en/docs/about-claude/pricing).*
