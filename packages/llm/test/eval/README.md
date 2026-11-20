# The eval set

Forty scenes, forty labels, and a harness with no model behind it.

Built **before** the extractor it measures. That ordering is the whole method
and it is why the parser's numbers mean anything: a benchmark written after you
have seen the output is a benchmark written around the output. The corpus
harness in `screenplay-parser` was written before the parser and its first run
reported total failure with a clean table, which was the point.

## What the model is asked

**The DELTA, never the roster.** The parser already extracts speaking
characters and is right about it — 1.000 precision and recall across 52
fixtures. The model is handed that roster and asked the one character question
the parser genuinely cannot answer: **who else is physically in this scene?**

Re-deriving speaking characters could only lose information, and any
disagreement would be the model being wrong. So `present_characters` is scored
as a delta and a correct answer for most scenes is `[]`.

`EvalSceneInput` therefore contains exactly five fields — slug, body, the
speaking roster, time of day, page count — and deliberately no location, no
INT/EXT and no scene number. Those are parsed facts; putting them in the prompt
invites the model to have opinions about them. A test asserts the field list.

## Who writes which label, and why it is split that way

| Field | Written by | Why |
|---|---|---|
| `present_characters` | drafted here | Closer to factual — read the body, list who is in the room |
| `background_count` | drafted here | An estimate, but a checkable one; several scenes state the number |
| `setting_type` | drafted here | Descriptive |
| `weather` | drafted here | Stated in the text or absent |
| `continuity_notes` | drafted here | Mostly empty; factual when present |
| `costume_brief` | drafted here | Drafted for the owner to rewrite where wrong |
| **`mood_tag`** | **the repo owner** | see below |
| **`mood_label`** | **the repo owner** | see below |

**Mood is null in all forty label files and must stay null until a human fills
it in.**

The reason is not fastidiousness. Mood is subjective, and if the same author
writes the labels and is then scored against them, the score mostly measures
that author's own self-consistency. It would come back high and mean nothing —
worse, it would come back high and be *believed*, because every other number in
this repo has been earned. A human-written mood label is the only version of
that number worth having.

The harness enforces this rather than trusting it. While every `mood_tag` is
null it **skips mood scoring entirely and says so loudly**, instead of
reporting `0.000` and letting a reader mistake "unmeasured" for "the model got
them all wrong". Those are different claims. A test pins the labels at null.

### Two kinds of null

`mood_tag: null` means **a human has not labelled this yet**.
`mood_applicable: false` means **this scene cannot carry a mood at all** — an
OMITTED slot holding a locked scene number and no content.

Conflating them would let a completely unlabelled set look like a deliberately
excluded one, and the mood number would read as measured when nothing had been
measured. The harness prints the exclusions and the denominator they change, so
a number cannot quietly shift between runs.

Unmoodable scenes stay in the eval, scored for something else:

**Mood hallucination rate.** For a scene with nothing in it, a returned
`mood_tag` is a **failure**, not a neutral result — it is the model inventing
rather than declining. It is measured on exactly the scenes that mood accuracy
excludes, so the exclusion cannot become a blind spot an extractor learns to
exploit. An unstated `mood_confidence` counts as confident: an extractor that
moods an empty scene and declines to say how sure it is has still mooded an
empty scene.

`mood_tag` is a closed enum of seven values because it maps to CSS classes in
the UI: a value outside the set does not fail loudly, it renders unstyled and
nobody notices for a month. Free text there is a schema violation, not a near
miss, and the schema validator says which one it was.

## Forty derived, sixteen authored — and the authored ones are weaker evidence

**⚠ ALL SIXTEEN AUTHORED SCENES ARE MODEL-WRITTEN, AND THAT IS A REAL WEAKNESS
IN THIS EVAL.**

A model writing the material a model is then tested on shares its habits: the
same rhythms, the same kinds of specificity, the same idea of what a scene
looks like. Extraction on those scenes will read better than extraction on a
real script, and the gap will not show up anywhere in this table. Treat any
number that leans on them as optimistic.

They exist because the corpus covers four of seven mood classes and the UI
renders all seven. A blind class is worse than a soft one — the product can be
wrong about it with a green board. But the fix is a stopgap, and **closing this
properly means real screenplay scenes**: licensed material, or scenes written by
someone who writes screenplays, covering action, romantic and peaceful the way
the corpus already covers tense and intense. Until then, the fixture-derived
forty are the load-bearing part of this eval and the authored sixteen are
scaffolding.

The nine action/romantic/peaceful scenes were written to a **SITUATION, not to
a mood** — "a character has to get out of a building fast", not "an action
scene" — and all of them were written before any of them were labelled. Writing
to the mood and then labelling the mood would measure whether a model can
recognise material written to be recognisable, which is not the question.

That discipline cost something and the cost is worth recording: the sisters
clearing a shed was written expecting romantic and honestly reads as
**peaceful**, which left romantic one short. A tenth scene was written rather
than re-tagging one of the nine, because re-tagging to hit a target is writing
to the mood by the back door.

## Forty derived, six authored

**Forty are fixture-derived** — pulled through the real parser from the
`screenplay-parser` corpus, so the input is byte-for-byte what production will
send.

**Six are authored**, and carry `source.kind: "authored"` rather than a fixture
reference. The corpus is one body of material — Cold War naval, rural Irish
inheritance, Delhi clinic, industrial — and contains **nothing romantic and
nothing comic**. Those are two of the seven mood classes the UI renders, and
one of them is the mockup's own example: a Palace Ball tagged ROMANTIC.

An eval blind to two of seven classes looks healthy right up until the product
meets one of them, and then it is wrong in the place nobody was watching. The
parser is already proven at 1.000 across 52 fixtures, so these six do not need
to test parsing — they test extraction, and for that a hand-written scene is as
good as a parsed one.

They are:

| id | class | why |
|---|---|---|
| `romance-palace-ball` | romantic | Period formal, the mockup's own case. Highest costume stakes in the set: 120 in full evening dress, by candlelight, plus a named non-speaking observer |
| `romance-kitchen-reconciliation` | romantic | The quiet register. Contemporary, unglamorous, mood carried by staging rather than wardrobe |
| `romance-bookshop-meeting` | romantic | A first meeting with charge in it, in a public space with background and weather |
| `comedy-dress-fitting` | laughter | Wedding prep going wrong — a costume scene *about* a costume, where the gown is prop and wardrobe at once |
| `comedy-licensing-office` | laughter | Bureaucratic farce, second period setting (1976), thirty-strong queue — the biggest background cost here |
| `comedy-flatpack-argument` | laughter | Domestic argument played comic, with a silent eleven-year-old on the stairs — a delta case in the class the corpus lacks |

`eval:build` regenerates only the forty. The six are hand-written source of
their own and it must never delete them — the same asymmetry as the labels, for
the same reason. A test asserts none of the six appears in `selection.ts`.

## How the forty were chosen

Not at random. Forty random scenes from this corpus would be thirty-five
two-handers in a room, and the eval would report a healthy score while saying
nothing about montages, crowds, voice-only characters, or the near-empty scenes
that break naive extractors.

Every entry in `selection.ts` carries the reason it is there, and the reasons
are the specification. The set covers interior and exterior; day, night, dawn
and dusk; dialogue-heavy and action-heavy; a montage across four locations; both
halves of an intercut; three kinds of non-presence (V.O., FILTERED, O.C.); a
forty-person crowd and its eleven-person control; a 1984 flashback inside a
present-day scene; four weather scenes; three scenes with almost no content at
all; and six from the Devanagari and scene-keyword fixtures.

Only **11 of 56** scenes have a delta character to find. That is the real
distribution and it is deliberate: an extractor that invents a bystander in
every scene must score badly, and it will only do so if most scenes correctly
expect nothing.

## Scoring

- **Character recall is weighted 0.75 against precision at 0.25.** The two
  errors are not symmetric. A missed character is a person who gets no costume,
  discovered on the day, in front of a crew. An invented character is a line
  item someone deletes in ten seconds. Scoring them equally lets an extractor
  trade the expensive mistake for the cheap one and call it an improvement.
- **Scenes with no delta are excluded from the weighted average**, not scored
  1.0. Two thirds of the set would otherwise be free marks. Their false
  positives still show in the micro precision.
- **An empty prediction against a non-empty expectation scores precision 0.**
  Undefined in the abstract; treating it as n/a and substituting 1.0 scored the
  do-nothing stub at 0.250, which is the harness paying out for returning
  nothing.
- **Schema validity, tokens and cost per scene** are reported alongside, because
  an extractor that is accurate and unaffordable has not solved the problem.

## The instrument needs the same adversarial testing as the thing it measures

**Every reported number needs a sanity check that would catch it being
nonsense.** A scorer is a program. It can be wrong, and when it is, it is wrong
in the most expensive possible way: it produces a plausible number that someone
acts on. Three times now the harness has been wrong before the extractor was.

**1. The do-nothing stub scored 0.250.** The composite treated precision over an
empty prediction as n/a and substituted 1.0, so returning nothing earned a
quarter of the marks. Caught by the stub baseline existing at all — the check
was "a thing that does no work must score zero", and it did not.

**2. Vacuous `prf(0, 0, 0)` returned 1.000.** A fixture with nothing to find
scored perfectly, and averaging those in inflated every total. Caught by asking
what an empty set should mean; the answer is `n/a`, not perfection.

**3. Provider errors rendered as schema violations.** 49 of 56 scenes hit an
HTTP 429 (on a provider since removed) and came back as empty extractions,
which the report printed as
`present_characters must be string[]; background_count must be an integer; …`
— identical to a model returning garbage. It read as a finding about the model and
was a finding about our own client. Caught by a units check: 94 tokens per
scene is impossible for a 500-token prompt.

The pattern in all three: **the number was plausible and the check was cheap.**
So, as standing practice:

- Keep a baseline that MUST score zero and one that must score a known floor.
  A scoring bug shows up there before it shows up anywhere subtle.
- Give every rate a denominator in the output. `0.125 (7/56)` invites the
  question `7/56 of what?`; `0.125` does not.
- Sanity-check units before believing a result — tokens per scene, cost per
  call, latency per request. A number that cannot physically be right is the
  cheapest bug you will ever find.
- Count provider failures SEPARATELY from model quality, always. They are
  different facts and merging them makes an outage look like a regression.
- When a result is surprising, reproduce one case by hand before writing it
  down. One isolated call disproved the 0.125 in thirty seconds.

## Mood labels: drafted, then reviewed

Every mood label carries `mood_source`:

- **`drafted`** — written by the assistant.
- **`human-corrected`** — changed by the owner in review. **Never edit one of
  these.**

The provenance is what turns a review into a *number*. The share of drafts the
owner leaves alone is the **draft-vs-reviewed agreement rate**, and that rate is
the **human-model ceiling**. Mood accuracy is reported against it, never against
1.0 — a model cannot beat the agreement between two people looking at the same
scene, and scoring it against a perfect 1.0 makes a good result look mediocre.

Until at least one label is reviewed the header says `NOT YET REVIEWED` and
every run prints, in these words:

> **MOOD SCORE IS A REGRESSION DETECTOR, NOT A QUALITY MEASURE.**

It tracks change between runs and says nothing about whether the labels are
right. Do not quote it as accuracy.

## Two permanent baselines

Printed in the header of every run, so no real number is ever read on its own:

- **do-nothing stub** — returns nothing. The floor.
- **majority-class predictor** — always answers the commonest mood, scored on
  **balanced accuracy**. The distribution is skewed (`tense` is 14 of 44), so
  plain accuracy would score that predictor at 0.318 and make it look like it
  knew something. Balanced accuracy — the mean of per-class recalls — puts it at
  1/6 and makes the skew visible instead of flattering.

## Providers

One interface, three adapters, and nothing above the adapter layer names a
provider.

| adapter | state |
|---|---|
| `openai` | **the testing provider** — `strict: true` json_schema, enforced by the provider |
| `anthropic` | **the production provider, and UNEVALUATED — no key exists** |
| `fake` | canned responses, no network, no key. A test double, not a vendor. |

Provider comes from `--provider`, else `LLM_PROVIDER`, else `NODE_ENV`.

**Unset defaults to `fake` in development**, and that is a money decision
rather than a convenience. A forgotten variable that picks a paid vendor is an
unbounded default, and spending is the irreversible direction — the same
principle as "an unknown model id is cost UNKNOWN, never cost zero". Production
defaults to `anthropic`, which is what ships.

A `fake` run cannot be mistaken for a real one. The report leads with a banner
stating that its numbers measure the harness and nothing else, every persisted
result carries `provider: "fake"`, and the spend ledger refuses to record it.
That asymmetry is deliberate: a mislabelled run is recoverable, an unintended
invoice is not.

`OPENAI_MODEL` defaults to `gpt-5-nano` — see **Cost** below before changing
it, because the budget is computed on that model.

### ⚠ The production provider has never been evaluated, and there is no key

`ANTHROPIC_API_KEY` is **absent**, confirmed. Not lost, not expired — never
issued. So the adapter we ship on has never made a single call, and every
number in this repo comes from a model we do not ship.

That warning fires on every run and **must not be silenced**. It is a real gap
in what we know, not noise to be suppressed once it becomes familiar. The day
it stops printing should be the day somebody runs
`--provider anthropic`, not the day somebody finds it annoying.

### Cost — the budget is $5 and it is the binding constraint

The working budget is **$5 total**, sized for **20-30 full eval runs**, which
puts a ceiling of roughly **$0.16 per full 82-scene run**. Everything about the
cost guards is designed to that number rather than to a general principle.

`gpt-5-nano` is the default and is what the budget is computed on:

| model | input | cached input | output | fits 30 runs in $5? |
|---|---|---|---|---|
| `gpt-5-nano` | $0.05 | $0.005 | $0.40 | yes — the default |
| `gpt-4.1-nano` | $0.10 | — | $0.40 | yes (not on the pricing page as of 2026-11-20; unverified since 2026-08-14) |
| `gpt-5-mini` | $0.25 | $0.025 | $2.00 | **no — roughly 5x per run** |

Per million tokens, verified against OpenAI's published pricing on
**2026-08-14**. A test hard-fails once that date is more than 90 days old,
because a cost table with no expiry is a number nobody audits — this repo has
already carried Opus 5 at Opus 4-era rates and over-reported by 3x with nothing
looking odd.

**Cached input matters here and is not a rounding error.** OpenAI caches prompt
prefixes automatically above ~1024 tokens, and our system prompt plus schema
repeats on every batch call, so the cache hits constantly. The adapter reads
`usage.prompt_tokens_details.cached_tokens` and prices those tokens at the
cached rate. Ignoring it would over-report cost — the safe direction, but wrong,
and it would make the token estimator look worse than it is.

**Three guards, and only one of them is a guard.**

| | what it does |
|---|---|
| `--dry-run` | projects cost from an ESTIMATE, makes zero API calls. **Advisory.** |
| `--max-cost` | aborts mid-run on REAL billed usage. Default `$0.25`. **The actual stop.** |
| spend ledger | append-only record of every real run; summary prints cumulative spend |

The estimate is allowed to be approximate precisely because the hard stop is
exact. Do not "improve" `--dry-run` into a gate.

### ⚠ Privacy — what may be sent, and what may not

**Pseudonymised eval scenes are fine. A real client script is not.** That
includes anything read straight from `~/costume-scripts/`. The real cohort in
`test/eval/real/` is pseudonymised precisely so it can be sent; the source PDF
it came from must not be.

This rule predates any particular vendor and outlives them. It is not about one
provider's data-retention policy — it is that NDA material leaving this machine
is a breach of contract regardless of who receives it, and no setting on any
account changes that. Check the provider's retention terms as well; do not
treat them as the control.

### The thing measured is not the thing shipped

Production ships `anthropic` and the eval runs on `openai`, so every run on a
non-production provider prints a warning, and the comparison table warns again
if `anthropic` has never been evaluated at all. That asymmetry is the hazard
the `--provider` flag exists to keep visible.

Results are written per provider to `results/<provider>.json` and rendered side
by side with model, prompt version, balanced accuracy, schema validity and cost
per scene.

**Schema validity is measured on FIRST ATTEMPT** (`maxRetries` defaults to 0). A
provider that needs two goes at valid JSON costs twice as much and fails twice
as often in production, and a retried success hides both.

## Running it

```
pnpm --filter @costume/llm eval                          # baselines only, no network
pnpm --filter @costume/llm eval -- --provider fake       # full harness, no key
pnpm --filter @costume/llm eval -- --provider openai --dry-run  # projects cost, NO api call
pnpm --filter @costume/llm eval -- --provider openai      # needs OPENAI_API_KEY. SPENDS MONEY.
pnpm --filter @costume/llm eval -- --batch-size 1        # isolation control
pnpm --filter @costume/llm eval -- --compare             # provider comparison table
pnpm --filter @costume/llm eval:build    # regenerate scenes/ from the parser
pnpm --filter @costume/llm test          # the harness's own tests
```

`scenes/` is generated from the parser so the input is byte-for-byte what
production will send. `labels/` is hand-written and is never generated — that
asymmetry is the design.

The harness is pinned at both ends by tests: **a do-nothing stub must score
zero and a perfect oracle must score one.** A scorer is a program and can be
wrong in both directions, and both are expensive — too generous and a bad
extractor ships; too harsh and a good one gets tuned into the ground chasing a
number that was never reachable.
