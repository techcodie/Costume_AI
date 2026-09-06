# Screenplay parser — design rules

> **Which document is this?**
> **`architecture.md`** is what the system is and why — the product spec, the
> SLOs, the cost model, the LLM contract, the API surface, the schema.
> **`parser-design.md`** (this file) is what the parser build learned,
> especially what failed. **Nothing here about providers, schemas or
> deployment.**
>
> A finding filed in the wrong one is how the next person reads the wrong one.

A map, not a manual. These are the rules the build produced, most of them
learned by getting it wrong first. The code has the detail; this has the
reasons.

**The one rule above all others**, quoted from `architecture.md` §0 and §10
rather than restated, because it is a product decision and this file is
downstream of it: *the parser is the product, the LLM is a garnish.* Scene
boundaries, scene numbers, page ranges and speaking-character extraction are
never a model's job. A costume director who finds one missing scene stops
trusting the tool permanently.

---

## 1. Segregate non-body text BEFORE the margin histogram

The margin histogram clusters left edges to recover a document's tab stops. It
has **no way to recognise noise once it is in** — every left edge it is given
is evidence, and a column of non-body text is indistinguishable from a column
of body text by the only thing it can see.

Three bugs had exactly this shape:

| Noise | How it was found | Fix |
|---|---|---|
| **Watermarks** | `pdf-watermarked` — a diagonal `CONFIDENTIAL` clustered into whichever body line its baseline crossed, and formed its own peak | Remove in `layout/watermark.ts`, before line reconstruction |
| **Title-page contact block** | Five right-aligned lines became a peak competing for a body role | Run title-page detection before margins; took one document 0.95 → 1.00 confidence and removed three phantom peaks |
| **Dual columns** | `pdf-dual-dialogue` — a six-line block added peaks at 23/25/49/53 on top of the real 15/19, and the left-hand cue then fell in no bucket at all | Exclude `columnCount > 1` lines from the histogram; classify them positionally |

A **fifth** is different in kind and worth stating separately, because the
first four were all non-body text and this one is **real body text at a fake
position**.

One exporter emits the last word of every wrapped line on its own baseline at
the frame's left edge. On a 124-page script that produced a peak of 320 single
words averaging four characters, sitting 88pt left of the real body margin —
and being LEFTMOST, it took the action role unopposed. All 84 scene headings
then failed `atActionMargin`, `slug.intext.v1` returned zero candidates, and
the parser reported **one scene for the whole script**.

Four signals identify them, in `findOrphanWrapFragments`: very short; left of
two neighbours that sit at the same x as each other; on the same baseline grid
as the body; and — the one that makes it safe — **recurring at a column almost
nothing else uses**. Any of the first three alone would catch ordinary writing;
a one-word paragraph of action is a legitimate thing, and three hundred of them
at one x is a producer.

**Not rejoined to their source lines.** That would be guessing, it changes no
boundary and no character, and the only consumer that would notice is scene
body text going to a model later, where a stray line break is harmless.

A **fourth** turned up later and in a different measurement: `computeBodyRightEdge`.
When a heading's two printed margins disagree, reconstruction correctly refuses
to read a scene number off it and keeps all three fragments so the oddity stays
visible downstream. The orphaned numeral then sat 14pt beyond the true text
block, pushed the measured right edge past the margin, and
`slug.marginnumber.v1` read every scene number in the document as being INSIDE
the text block. One typo on page three silently cost the `OMITTED` scene on
page one.

**When the next one appears, segregate it upstream. Never teach the histogram
to ignore things.** The rule is stated at the top of `layout/margins.ts`, and
it applies to every measurement taken off the page, not only to the
histogram.

A **sixth** is the fifth's mirror image, and the pair is why the general
defence below was generalised again.

A locked shooting script whose exporter flattens the scene number and the
heading into ONE run beginning at the number's position — 54pt left of the
action margin. 104 of 113 headings sat there. The histogram FOUND the column,
105 lines, and labelled it `mixed` with no role and no reason. Every heading
then failed the candidacy predicate, `intext` counted 9 candidates instead of
113, the density gate rejected the style, nothing survived profiling, and 85
pages came back as one scene.

Note the direction. In the fifth, a column left of action wrongly TOOK the
action role. In the sixth, a column left of action wrongly took NO role. Same
measurement, opposite error, and both were visible in `--profile` all along.

**Two corrections came out of it, and the second matters more.**

**A guard stated as a position is narrower than a guard stated as a purpose.**
The candidacy predicate existed to stop a heading-shaped line being taken as a
heading when it is really spoken or quoted text — `Int. affairs are
investigating us.` at the dialogue margin. It was implemented as "at the action
margin", which is a SUBSET of that purpose, and it rejected a whole class of
legitimate heading position along with the one it meant to. Restated as *not at
or right of the dialogue margin*, it rejects strictly more of what it exists to
reject and strictly less of what it never meant to. The justification test is
the proof the widening is safe, and it did not change.

**No significant peak may be silently discarded.** This is the general form of
both bugs. A peak the histogram finds is evidence about the document's columns,
and one that ends up `mixed` with no explanation is evidence gathered and
dropped. `assertEveryPeakAccountedFor` now requires every peak above the
significance threshold to hold a role or a written reason, and throws otherwise
— it throws rather than warns because a missing reason is a bug in role
assignment, not a property of the script. Both reasons and roles are printed by
`--profile`. That converts this whole class from *found by a user on real
material* to *fails at parse time*.

### And the general defence, which matters more than any of the six

Segregation is a list of things we have already seen. It cannot protect against
the next exporter. What does is making the *consumer* of the histogram robust:

**A margin is defined by the TEXT IT CARRIES, not by where it sits or how many
lines land on it.** The action margin was `peaks[0]` — the leftmost, always.
That is a positional claim with nothing behind it. It is now the leftmost peak
that carries prose, ranked on **character mass and median line length**, never
on raw count: 320 four-character fragments outnumber 739 fifty-character lines
on a headcount and carry a fortieth of the text. Ordering is still the gate, it
is just applied to candidates that look like body text.

Verified separately, and the order matters: **the ranking change alone recovered
the failing script in full, with segregation not yet written.** Segregation was
then added as a second, independent defence — it removes the phantom peak from
the histogram entirely rather than merely declining to promote it. Neither is
dead code; each alone is sufficient, which is exactly why one-at-a-time mutation
reports both as unguarded. See the allowlist.

**The corollary — margin confidence collapse.** Segregating lines can tip a
short document into content-only fallback, because what is left is too sparse
to cluster. Peak detection needs a population; remove a title page and an NDA
footer from a three-page extract and the histogram may have twenty left edges
to work from, at which point `MarginProfile.confidence` drops below 0.5 and
every geometry-gated rule stops trusting it.

This is not a test artifact. It is a real property with a real product
consequence: **the shorter and more heavily furnished the document, the more
the parser falls back on text alone** — and short, heavily furnished documents
(a few revised pages, watermarked, under NDA) are exactly what a costume
director is sent first. The behaviour is correct — a low-confidence profile
should not be trusted — but the user needs to be told, not silently given a
worse parse. `low_margin_confidence` exists for that.

Rules that fail closed on low confidence must therefore be genuinely
conservative, since they are the ones still running when this happens. See
`slug.marginnumber.v1`.

## 2. Prefer structural rules over statistical ones

Every one of these replaced a statistical guess **after the guess had already
caused a bug**:

- **Dialogue is the column that most often directly follows a cue** — not the
  most populated column. A script that indents action away from the heading
  margin has a heavily populated action column, and "most populated" handed it
  the dialogue role.
- **A running header occupies a fixed slot on every page**; a scene heading
  lands wherever pagination puts it. Repetition is keyed on `(text, slot)`, not
  text. Text alone deleted `INT. WAR ROOM - NIGHT` as a running header because
  it recurred near the top of two pages out of four.
- **The first line in a dual column is the cue.** A dual block is six lines —
  far too few for peak detection or role ordering. It is a tiny, highly
  constrained structure and a human reads it positionally.
- **A heading counts as the first real heading only if body follows it.**
  Forward-looking, not retroactive. `FIRST DRAFT - 12 MARCH 2025` is followed
  by more title material; `INT. WAR ROOM - NIGHT` is followed by action.

## 3. Every boundary records the rule that made it

`Scene.boundaryRuleId` is non-negotiable and its type is derived from the rule
registry via `typeof RULES[number]['id']`, so adding a rule extends the union
and deleting one is a compile error everywhere it was referenced.

**Rule ids are stable forever.** They appear in stored breakdowns, in
`--classify` output and in bug reports. Version them (`slug.intext.v1`) rather
than editing them in place.

**A rule's justification is a claim about behaviour, and an unenforced claim is
a comment, not a guarantee.** `slug.marginnumber.v1` shipped with a doc comment
reading *"the margins are outside the text block, so nothing but a scene number
is ever printed there"* — and no code anywhere checked that the numbers were
outside anything. It produced twelve false boundaries, and the comment read as
protection through every review it survived.

Every rule therefore has a negative test in `test/rules/justifications.test.ts`
derived from its own stated claim, each test naming the claim it enforces. The
file has a completeness check that fails when a rule is added without one. The
tests were themselves verified by removing each guard and confirming a named
test goes red — a negative test that passes for the wrong reason is worth less
than no test, because it also reads as protection.

Two guards survived that check by masking each other, which is worth knowing:
redundancy between two conditions is invisible to a one-at-a-time mutation and
shows up only when both are removed together.

### The hazard: guards that silently stop applying

Three separate bugs, one shape. **A guard that is still in the code, still
reads as protection in review, and no longer applies to anything.** None of the
three announced itself; all three were found by something outside the guard.

| # | Guard | How it stopped applying |
|---|---|---|
| 1 | `slug.marginnumber.v1` requires the numbers to be outside the text block | `atActionMargin()` returns `true` when margins are unavailable. The guard evaporated on exactly the low-confidence documents it was written for, and **failed OPEN** |
| 2 | Same rule's "nothing but a scene number is printed in the margins" | The claim lived in a doc comment. Nothing enforced it. 12 false boundaries |
| 3 | `slug.numbered.v1` rejects a heading whose two printed numbers disagree | Reconstruction started lifting the second number out of `line.text` into `ctx.marginNumbers`. The rule kept running the check — against data that was no longer where it looked |

The third is the general case and the most dangerous, because nothing about the
guard changed. **When data moves between pipeline layers, every guard that
depended on its old location fails open, and it fails open silently** — the
check still executes, still passes, and now passes vacuously. `12 SOMETHING 47`
was rejected in a text file and matched in the identical PDF.

Two things follow.

**`identicalTo` pairs are what catch this**, and they are the only thing that
does. A rule test asserts what a rule does with the input it is handed; it
cannot know the pipeline stopped handing it something. A single-format fixture
passes because the whole format degraded together. Only running the same
content down two paths and demanding the same answer exposes a guard that one
path has quietly lost. **Every mechanism that moves data between layers needs a
cross-format pair over it.**

**The same shape appears outside the parser, in config rather than in code** —
a provider deleted from the codebase that a stale `.env` value could still route
to. It is the same guard-stops-applying failure and it is filed where it
belongs, in `architecture.md` §7 under *Config is part of the surface*, because
it is a deployment concern and this file is not about deployment.

**When you move a field, grep for its readers before you move it** — including
the ones that read it implicitly, like a regex capture group that used to find
a number in the text. `harvestedNumber()` exists to make that dependency
explicit and greppable rather than incidental.

### The sibling hazard: a guard aimed at an attribute, not at the relation

A guard can also fail by never having been pointed at the property that
mattered. The e2e suite's port isolation asserted that the test ports DIFFER
from the dev ports — an attribute of each — and never asserted that the browser
points at the server the config actually starts, which is the relation the
suite depends on. Five green assertions sat one inch away from thirty-one
connection errors, because a `WEB_BASE_URL` override in CI aimed the browser at
one port while the config served another.

**Attributes are easy to assert and relations are what break.** When you write a
guard, name the property as a sentence with a verb in it — *"the browser reaches
the server"*, not *"the ports are different"* — because the second is a
proxy for the first that holds right up until it doesn't, and it goes green
either way.

### Two intermittents, and only one of them is explained

Four sightings were tracked together as one intermittent. **They are not one
intermittent, and merging them nearly closed a live bug.**

| | sightings | status |
|---|---|---|
| **web hydration race** | 3 — one local, two in one CI run | **CAUSE FOUND.** Fixed structurally, pinned by a route-interception test that holds the client bundle and proves the event is lost rather than delayed |
| **api intermittent** | 1, under concurrent turbo | **UNEXPLAINED.** Never captured; the run was green by the time anyone looked |

The API suite has no browser and no hydration, so the fix that resolved the
other three **cannot** be its cause. Keeping them in one table would have let a
convincing explanation for the majority silently absorb the minority — which is
how a bug goes quiet instead of getting fixed, and is the same shape as a guard
that stops applying without announcing it.

What is in place for the next occurrence: CI now uploads test output as an
artifact on failure for both suites, so sighting #2 of the API intermittent will
be a recording rather than another "did not reproduce".

**A THIRD one has since been found and explained** — the e2e `scene-count`
failure, next entry. It is not either of the above: different suite, different
mechanism, and it is now fixed. The API intermittent in the table remains
UNEXPLAINED, and must not be quietly closed on the strength of the other two
having causes. That is the exact merge this entry exists to prevent.

**A FOURTH cause was found later — the response-before-commit race — and it was
tested against this one deliberately. IT DOES NOT FIT.** The candidacy was
strong on the face of it: intermittent, in `@costume/api`, and a class of bug
nobody had looked for. Two measurements rule it out.

- A write-then-read-back **through the API** is 0 stale in 25, at `poolSize 1`
  and at `poolSize 10`. Every read-back in that suite is another API call, and a
  round-trip is slower than the commit it would race.
- Every API suite pins `poolSize: 1`, which serialises requests outright.

And the neighbouring explanation does not fit either: the sighting was "under
concurrent turbo", which points at the shared-database hazard — but
`apps/api/test/db-url.ts` gave that suite its own database in the FIRST api
commit, twenty-two commits before the sighting.

**So it stays open, and it is now open with two candidates eliminated rather
than none.** That is worth more than the entry it would have become. Resemblance
is not a cause: this one was intermittent, in the right suite, in a class nobody
had audited, and it is still not the answer.

### COUNT THE CALLERS OF EVERY GUARD

Fourth instance of the guard-that-applies-to-nothing, and the first one attached
to money. `assertUnderCeiling()` in `packages/llm/src/spend.ts` had **exactly one
caller** and it was the eval CLI. Every server path spent unguarded:

- `analyse.ts` passed no `onBatchComplete`, so nothing checked between batches
- `MAX_COST_PER_SCRIPT_USD` was read AFTER the run and only set `job.error` — a
  receipt, not a guard; the money is gone by the time it fires
- `runLooks` drew five times per costume, 175 calls on a feature, with no
  ceiling at all

**A UI button is pressed more often than a command is typed.** The guard was
written for the CLI, the risk moved to the server, and nothing announced that
the two had come apart.

**THE DETECTION IS ONE COMMAND, AND IT SHOULD BE RUN ON EVERY GUARD:**

```
grep -rn "assertUnderCeiling" apps packages scripts | grep -v node_modules
```

One production caller means it protects one path. **Zero production callers
means it protects nothing** — and it will still read as protection in review,
because the function is right there and its name says what it does. Reading the
guard tells you nothing; reading its call sites tells you everything.

It was worse than unused here. The guard lived in `@costume/llm` but was not
exported from that package's barrel, so `apps/api` could not have called it even
if somebody had thought to. **A guard that is unreachable from the code that
needs it is a guard that was never going to be called**, and no amount of review
of the guard itself would surface that — only counting callers does.

**AND A GUARD NOBODY HAS WATCHED STOP ANYTHING IS UNTESTED.** That is why this
one survived: it had no test that fired it, so nothing ever demonstrated the
absence. The fix ships with a test that sets the ceiling absurdly low and
asserts the abort, and one that proves the whole chain over HTTP — a script past
its allowance gets a 409 carrying the spend, before any provider is called.

**One design note worth keeping.** The obvious wiring is `resetUsage()` before a
run, and on a server it is wrong: the accumulator is process-wide, so resetting
it wipes the accounting of any run already in flight. That is a guard which
disables another guard. Snapshot and check the DELTA instead; concurrency then
inflates a run's delta, which aborts early rather than late — the safe direction.

### THE INTERMITTENT, CLOSED — and the sequence is the lesson

> **"Closed" was wrong, and the instrument is what proved it.** A fifth sighting
> followed on CI run 40 and is a different bug again — the API answered a client
> before its own transaction committed. See the entry below this one. The table
> here is right about 1–4; the word "closed" was a claim about a population from
> a sample of it.

Four sightings across several weeks, and they were not one bug.

| # | what it was | how it was found |
|---|---|---|
| 1–3 | a hydration race: the file input is server-rendered, so a file set before React attaches fires `change` into nothing | reasoning, after three "did not reproduce" re-runs |
| 4 | `phase=ready` with no script — **introduced BY the fix for #3** | the instrument, one commit after the defect landed |
| 5 | a write's response dispatched before its COMMIT — see below | the instrument, on its first CI failure |

**The fourth is the interesting one.** The fix for #3 gave `loadScript` an early
return on a failed fetch. That early return RESOLVES rather than throwing, so
both callers carried on and set `phase = 'ready'` over the error state, with
`script` never assigned. A state the machine should not be able to reach.

**Every attempt to reproduce it passed.** What found it was two things built
when the cause was still unknown:

- `preserveOutput: 'failures-only'`, added after sighting #3 so the next
  failure would keep its trace
- a `data-phase` attribute and an `expectBreakdown` helper that reports the
  page's state instead of a locator

**And the instrument caught a defect it was not built for.** It was built to
distinguish a crashed page from a slow one. It named a bug that did not exist
when it was written, one commit after that bug was introduced. That is the
argument for instrumenting on the way past rather than only when stuck.

**THE RULE — REWRITTEN, because the first version of it did not hold.**

It used to read: *a function that can fail without throwing must say so in its
return type.* `loadScript` was duly changed to `Promise<boolean>`, and the
entry claimed "a new caller cannot fail to notice it". **Four of its six
callers dropped the boolean in silence.** The audit below found them.

> A return type DOCUMENTS failure; it does not ENFORCE handling. TypeScript
> permits discarding a returned boolean without complaint, so a
> `Promise<boolean>` is a comment with a type annotation on it.
>
> **Failure should THROW** unless a caller has a specific reason to handle it
> inline. Where a returned result genuinely is the right shape, it needs a lint
> rule to have any force — otherwise the signature is documentation that reads
> like a guarantee.

**And the lint option is not available here, which settles it.** There is no
eslint in this repo at all — no config, no dependency, and `pnpm lint` runs
turbo against zero lint tasks and **exits green having executed nothing**
(itself the same family: a command shaped like a guard that checks nothing).
Buying the rule would mean adding eslint, a TypeScript plugin, a config and a
per-function annotation convention, to enforce one property at six call sites.

So: **throw**. Six sites is small enough to convert, and a throw is enforced by
control flow rather than by anyone remembering — a caller that does not handle
it does not reach the line after it, which is precisely the behaviour that was
wanted and was not obtained.

**The trade-off, stated because it is real.** Throwing costs the cheap inline
handle. Where a caller genuinely must continue past a failure — a tag reload
failing should not abort the tag that succeeded — the catch stays, but it must
DO something visible rather than swallow. A bare `catch {}` is the same silent
drop wearing different syntax, and the throw does not prevent it. What the
throw buys is the DEFAULT: silence now requires typing something, instead of
being what happens when you type nothing.

**A throw is only better if something catches it and shows the user.** That is
why this and the error-surface finding below are one change and not two: before
this, `runOperation` reported into `addError`, which renders only inside the
add-scene form, so a failed approve had nowhere to appear. Failures now land on
a page-level surface that exists independently of any form.

### A COMMAND THAT REPORTS SUCCESS WITHOUT DOING ANYTHING

`pnpm lint` was `turbo run lint`. **No package in the workspace implemented a
`lint` script.** Turbo's answer to that is

```
WARNING  No tasks were executed as part of this run.
Tasks:    0 successful, 0 total
```

and **exit code 0**. It had been in that state since the monorepo was
scaffolded — a command named after a check, running nothing, passing every
time anyone typed it.

**The blast radius was smaller than it first looked, and checking that mattered.**
The claim it arrived with was that this had been in the verification line of
every report. It has not: `pnpm lint` is not in CI, and of the three commit
messages that mention lint, two mean `corpus:lint` — which is real and
implemented — and one is the commit that found this. So it never produced a
false line. **That is luck, not design.** Nothing stopped the next person
adding it to a workflow, where it would have been a green step forever.

**THE RULE:**

> A command that reports success without doing anything is indistinguishable
> from one that succeeded. The failure mode is not that it fails — it is that
> it never can.

**Fixed as an honest red rather than a fake green.** There is no linter here at
all — no eslint, no config, no dependency — and wiring one properly is
per-package config plus a pass over five packages fixing what it flags. So
`pnpm lint` now **exits 1** and says it is unimplemented, why, and what does
run instead. The word cannot appear in a report meaning nothing, because the
command producing it does not succeed.

**And the family is closed rather than this instance.** Adding a task to
turbo.json is one line; implementing it in a package is a separate edit in a
separate file, and forgetting the second produces a passing command. So
`scripts/no-empty-tasks.mts` asserts every declared turbo task has at least one
implementer, and CI runs it. Audited at the time: **`lint` was the only one** —
`build`, `test` and `typecheck` have five implementers each, `corpus` and
`corpus:lint` one each.

What it does NOT check: that a task does anything USEFUL. `lint` implemented as
`echo ok` would pass it and deserve to fail. Written down because a guard read
as covering more than it does is how several of these got through.

### MOVING WORK EARLIER MOVES ITS ERRORS EARLIER

Hoisting `storage.get` out of the transaction put the fetch before the
handler. The first version also answered from there — a 409 when the object was
unreadable — and a request missing its `Idempotency-Key`, which the route
answers 400, started coming back 409.

**No validation changed. The ORDER of validation changed**, because a step that
used to run after the header check now ran before it. The work was the same work
and its result was the same result; only its position moved, and its errors came
with it.

An existing test caught it, and the test was about the header rather than about
any of this. That is the thing worth remembering: this class surfaces somewhere
that reads as unrelated to what you changed, because the change is described as
"where the fetch happens" and the symptom is "the wrong status code on a
different failure".

> **THE RULE:** moving a step earlier moves its failures earlier. Before
> relocating work, ask which errors it can raise and what used to be answered
> first.

The fix is that the preload REPORTS and never answers: an unreadable object
arrives as a flag, and the handler reports it at exactly the point the old
`storage.get` sat. Same order, same wording, same status.

### THE SIBLING AUDIT: A RETURN TYPE IS NOT A READ RECEIPT

The fix above changed `loadScript` to `Promise<boolean>` so a caller "cannot
fail to notice". **Four of its six call sites discard the boolean.** The
signature was changed and the callers were not, which is the same defect one
level up — and it means the entry above overstated what the fix achieved.

| | checks it |
|---|---|
| `send` — upload | **yes**, and this is the one the fix was written for |
| `pickDraft` | **yes** |
| `confirmMerge` | no |
| `runOperation` | no |
| `analyse` | no |
| `StaleBanner.onReparsed` | no |

Everything below was found by asking the same question of every function that
can fail without throwing. **Reported, not fixed** — each needs a decision
about what the UI should say, and guessing that is how a silent failure becomes
a wrong message instead.

**1. `runOperation` reports into a channel that is usually not rendered.**
It sets `addError` on failure and returns `false`. `addError` is rendered
**only inside the add-scene form**. So a failed *approve* — a different button,
in a different place — populates an error state that has nowhere to appear, and
its two callers (`onApprove`, `acceptPropagation`) discard the `false`. The
failure is fully detected, fully recorded, and completely invisible.

**2. `loadBudget` turns a network failure into a product state.**

```ts
const body = await fetch(...).then((r) => r.json()).catch(() => null);
setBudget(body !== null && typeof body?.budget === 'object' ? body : null);
```

`budget === null` is what the page renders as **CANNOT ESTIMATE**, which means
something specific and true: no rate card has been entered. A dropped request
now produces the same screen. This is the worst of the six, because the wrong
state is not blank — it is a confident, meaningful, and false answer, and it is
the exact failure mode the "UNKNOWN is never zero" rule exists to prevent.

**3. `loadTags` returns void on `!response.ok`.** Stale or empty tags render as
"nothing is tagged". A user who cannot see their own tag re-applies it, which
appends a second operation to a log that never forgets.

**4. `acceptPropagation` ignores every result in a loop.** It awaits
`runOperation` once per scene, discards all of them, then clears the offer as
though all had landed. Seven scenes offered, three written, offer gone.

**5. `runLooksFor` refetches the budget with no `ok` check** —
`setBudget(await fetch(...).then((r) => r.json()))` — so a failed refetch stores
an error body where a budget goes.

**FIXED, and the correction to finding 2.** The report above said `loadBudget`
renders a failed fetch as CANNOT ESTIMATE. It does not — the panel is not
rendered AT ALL, because `budget === null` meant both "not loaded yet" and
"the load failed", and neither draws anything. That is the same family and a
different symptom: on screen it says *this script has no wardrobe*, which is
still a claim a dropped request has no business making. Established by running
the test before the fix rather than by reading the code, which is how the first
description got it wrong.

Each fix has a test that aborts the real request with `page.route` and was seen
RED first — a test for a silent failure that has never failed is worthless,
because passing is precisely what the bug does.

| | now |
|---|---|
| `loadScript` | THROWS. Six call sites converted; the ones that had more to do afterwards no longer reach it |
| `loadBudget` | three states, not two. `failed` renders its own panel saying the request failed, with a retry |
| `loadTags` | `failed` renders "tags are UNKNOWN — not none", and warns against re-applying one, because that is the write this read was causing |
| `runOperation` | reports to a page-level surface as well as the inline one, and a failed reload is now a failure rather than a silent `await` |
| `acceptPropagation` | counts what landed, stops at the first failure, keeps the offer holding the scenes that did not get it |
| `runLooksFor` | goes through `loadBudget` instead of storing whatever came back |

**Checked and NOT siblings**, recorded so the next audit does not re-derive
them: `decodeCursor` returns `null` and every caller answers 400;
`readLedger` skips a corrupt line and PRINTS that it did; the OpenAI provider
paths carry failure in the return type as `json: null` plus `providerError`.

**THE RULE:**

> Changing a signature to expose failure is half the fix. The other half is the
> call sites, and nothing in the language requires them — a discarded
> `Promise<boolean>` compiles exactly like a checked one.

Where the language will not enforce it, the audit has to be repeated, which is
why the list of what was checked is written down rather than the conclusion
alone.

### SIGHTING 5: THE RESPONSE LEFT BEFORE THE COMMIT DID

**The user-visible bug.** Upload a script. It parses, it commits, the row is in
`scripts` with `status = 'ready'` and a scene count — and the page says *"The
script could not be processed"*. Upload it again and it works. Roughly one time
in twelve.

**The mechanism.** Every handler runs inside `sql.begin`. `reply.send()`
dispatches **immediately** — it does not wait for the handler's promise. So

```ts
return reply.code(202).send({ scriptId });   // inside the transaction
```

put the id on the wire while the transaction that created the row was still
open. The client read it back on a different pooled connection, where an
uncommitted row does not exist, and got `404 script not found`.

Measured rather than argued: a probe handler that called `send()` and then took
1500ms to resolve delivered its response at **32ms**.

**What each layer contributed, because no single one of them would have done
it.**

| | |
|---|---|
| the instrument | `data-phase error` + `data-hydrated true` — killed the hydration hypothesis in one line, on the first sighting |
| the trace | `POST 202` returning an id, then `GET 404` on that exact id |
| the database | the row is there **now**, `ready`, 15 scenes — so nothing failed, it was early |
| the probe | 32ms vs 1530ms — the framework fact, isolated from the app |

**THE RULE:**

> A response that names a row is a promise the row is readable. Send it after
> the commit, never inside the transaction.

**The fix belongs in `orgRoute`, not in 107 call sites.** Handlers still write
`return reply.code(400).send({ error })`; they are handed an object that records
status, headers and body, and `orgRoute` replays it onto the real reply after
the commit. Same argument org-context.ts already makes for the transaction
itself — **a rule every route must remember is a rule the route added next year
will not.**

### WHY 198 API TESTS COULD NOT SEE IT — and the first answer was wrong

The obvious explanation was written down before it was measured, and it was
false. **Recorded here in the order it happened, because the wrong version is
the more useful one.**

**The claim:** *`app.inject()` awaits the whole handler, so the moment a
response leaves is invisible to it, and no inject-based test could ever have
found this.* Clean, plausible, and it went into a commit message.

**The measurement.** A handler that calls `send()` and then works for 1200 ms:

```
socket  25 ms
inject  16 ms
```

`inject` resolves at 16 ms. **It does not wait for the handler.** It ends when
the response ends, exactly like a socket. The suite was never blind to the
timing.

**What actually hid it — two independent things, both measured.**

| | |
|---|---|
| the read-back goes back through the API | PUT a rate card, then GET it through the API, 25 times: **0 stale at poolSize 1, 0 stale at poolSize 10**. A full HTTP round-trip takes longer than the commit it is racing, so the window closes before the reader arrives. The browser lost the same race 1-in-12 because it re-reads a much heavier write. |
| the window scales with what the transaction wrote | a rate card is ONE row and commits in microseconds. An upload writes a script, its scenes and its characters — the only sighting was on that path, and the direct-connection probe loses it 3-in-20 there. |

So the honest statement is not "the harness could not observe it". It is: **no
test ever asked the question, and the suite's writes were too small and its
read-backs too slow for the question to answer itself by accident.**

**THE RULE, and it survives the correction intact:**

> A passing suite says nothing about the properties nobody asked it about. When
> a defect survives a large suite, ask what the harness structurally cannot see
> — and then **check that answer**, because the satisfying version of it is the
> one you will stop at.

The regression test uses a real socket and a direct second connection, and it
was run against the unfixed handler first: **19/20 at poolSize 4, 17/20 at
poolSize 1, 20/20 fixed.** A race test never seen red is decoration.

### WHAT `app.inject()` IS ACTUALLY BLIND TO

Asked deliberately after the above, rather than assumed. Not built — listed, so
the next defect in one of these is recognised rather than re-derived.

| property | why inject cannot see it | exposure here |
|---|---|---|
| **backpressure and streaming** | the response is buffered whole into `payload`; there is no socket to fill, so a slow consumer, a partially-written body or a stream that never ends all look like success | low today — nothing streams |
| **client disconnect mid-request** | there is no connection to drop, so `request.raw.aborted` never fires and work that should stop, doesn't | **real** — an upload holds a connection while parsing; a user who navigates away is invisible |
| **HTTP-level timeouts** | `connectionTimeout` / `requestTimeout` / `keepAliveTimeout` are socket settings and are simply not in play | **real** — a slow S3 read inside a transaction is exactly what these exist to bound |
| **concurrency and pool exhaustion** | tests await each call in turn, so N simultaneous requests contending for the pool never happens | **real** — every suite pins `poolSize: 1`, which serialises by construction |
| **connection reuse / keep-alive** | no sockets, so header leakage between requests on one connection cannot occur | low |
| **real header and body encoding** | payloads are objects, not bytes: content-length, chunked encoding, malformed multipart never appear | medium — uploads go browser→storage, not through here |
| **ordering against out-of-band observers** | the bug above. Anything that checks "is the effect visible elsewhere yet" needs a second observer, which no inject test has | **this was it** |

The pattern in the right-hand column: inject is blind to everything that
involves a **second party** — a socket, a pool rival, another connection, a user
who leaves. It models one request in isolation perfectly, and isolation is the
assumption that fails.

### THE E2E INTERMITTENT, EXPLAINED: A FAILED FETCH BECAME STATE

Roughly one run in seven, for weeks. The only symptom the suite could report was

```
Locator: getByTestId('scene-count')
Expected: visible
Error: element(s) not found
```

which reads exactly like a flaky selector, and was treated as one. It was not.
`preserveOutput: 'failures-only'` was added specifically so the next occurrence
would keep its trace, and the trace had the entire chain:

```
404  /api/dev-login
404  /api/scripts/<id>/scenes?limit=500
400  /api/scripts/undefined/analyse?scope=missing
TypeError: Cannot read properties of undefined (reading 'candidateCounts')
"Application error: a client-side exception has occurred"
```

**Read it backwards and every step is forced.** `loadScript` called `.json()`
without looking at `r.ok`, so a 404's `{error: …}` body was stored as the
script. `script.id` was then `undefined` — the third line is that fact arriving
at the server. `ProfileStrip` guarded with `profile === null`, which does not
catch `undefined`, dereferenced it, and React replaced the whole page. No
`scene-count` anywhere, because there was no page.

**The trigger is a race and the crash is not.** The worker asks before the
dev-login shim is ready; that will recur and is a harness problem. What made it
a catastrophe rather than a retry was application code treating a failed
request as data.

> **THE TRIGGER ABOVE IS WRONG, and the evidence for that arrived later.**
>
> `404 /api/dev-login` also appears in a captured trace where authentication
> worked perfectly — same run, `/api/element-categories` 200 and the upload
> `POST /api/scripts` 202 immediately after. A 404 that co-occurs with a fully
> authenticated session cannot be what broke the session. It is the shim being
> probed and declining, which is its normal behaviour, and it was read as a
> cause because it was the first red line in the list.
>
> The second 404 is the one that mattered: `/api/scripts/<id>/scenes`. That is
> the exact signature of the response-before-commit race — a read-back of an id
> the server had just issued from a transaction that had not committed.
>
> **This is not proof.** That trace is gone and cannot be re-examined, so the
> old occurrence cannot be attributed with certainty. What is certain is that
> the recorded trigger does not survive contact with a later trace, and that a
> better-fitting mechanism now exists and is fixed.
>
> **The lesson is the ordering, not the mechanism.** The chain was read
> backwards from the crash and every step was forced — correctly. The FIRST
> line was then adopted as the cause without checking whether it also appears
> in runs that pass. A line in a failure log is not evidence until you have
> looked for it in a success.
>
> The crash diagnosis is untouched and its fix stands: treating a failed
> request as data is what turned a retryable 404 into a blank page.

**Two things worth keeping, and then the one that actually closed it:**

- **A "flaky test" that fails at a locator may be reporting a crashed page.**
  The absence of an element is the same observation either way. Look at what the
  page IS before concluding the test is at fault.
- **`=== null` is not a null check on anything that crossed the network.** The
  type said `ParseProfile | null` and the value was `undefined`. A type is a
  claim about code; this value came from a socket, where the claim is not
  enforced.

**AND THE GENERAL LESSON: BUILD THE INSTRUMENT INSTEAD OF RE-RUNNING.**

This bug survived weeks of being looked at. Every look was the same look — run
the suite again, watch it pass, conclude "flaky". Re-running is the tempting
move because it is free and immediate, and it cannot work: an intermittent that
passes tells you nothing, and the one run that fails is the one nobody is
watching.

What closed it was a one-line config change made when the cause was still
unknown:

```
preserveOutput: 'failures-only'
```

That is not a fix and it does not make anything more likely to be found. It
makes the finding SURVIVE. It cost minutes, it sat there doing nothing visible,
and on the intermittent's first firing afterwards it handed over the entire
causal chain — four network lines and a stack — and the fix took twenty minutes.

> When something fails intermittently, the next action is not another run. It is
> whatever makes the NEXT failure legible: preserved artefacts, a captured
> trace, a log that survives the process, a counter that persists. Spend on the
> instrument, then wait.

**And retries stay at 0.** A retry is the opposite move — it converts the one
informative event into a green tick. Combined with a suite that reports "element
not found", it would have hidden this permanently while reporting success, which
is the same shape as a skip counted as a pass.

### A test that passes for an unrelated reason is not a passing test

**It is an unexamined one.** The single upload test in the e2e suite that never
flaked was guarded by a visibility assertion its author wrote for a completely
different purpose — checking that the EMPTY state renders. That assertion
happens to wait for React to hydrate, so the upload that followed it worked.
Twenty other uploads had no such line, and **which tests flaked was decided by
authorship habit rather than by design.**

The bug underneath: the file input is server-rendered, so it is in the DOM and
selectable before React attaches anything. Setting a file dispatches a `change`
event with no listener, and the event is LOST rather than queued — hydrating
afterwards does not deliver it. The symptom is not a slow upload but one that
never happened, which reads like a slow parse and invites a longer timeout that
cannot help.

**The fix is that the application declares its own readiness and the test
observes it.** `data-hydrated` is set from an effect; the upload helper waits
for it. A test must never infer interactivity from the DOM being present,
because for a server-rendered app the DOM is present first and interactivity
arrives later.

A second mechanism, recorded because it will otherwise cost someone an
afternoon: **re-setting an identical file leaves the input's value unchanged
and fires no `change` event at all.** Two different ways to lose an upload,
with the same symptom.

The eighths bug is the same hazard in a fourth guise: making the fixtures
paginate faithfully moved where page boundaries fell, and a measurement that
had been correct on uniformly full pages started billing inter-page margin to
scenes. See §10.

Non-splitters are checked **before** any rule. `INTERCUT WITH: INT. SUBMARINE
B-59 - CONTROL ROOM - NIGHT` contains a complete valid heading; the
non-splitter must win, and the trailing heading is captured into
`Scene.intercutWith` rather than becoming a boundary.

### A warning must describe the CAUSE, not the last thing attempted

The sixth instance reported *"205 lines shaped like bare location headers, but
none of them recurs"* — the documented custom-style limitation, in a document
that is not a custom-style script at all. It has ordinary numbered `INT./EXT.`
headings. The message named the last branch the profiler tried on its way to
giving up, and it sent two readers into the custom-style code, where nothing
was wrong.

*"A column of 105 lines at 54pt was not assigned a role"* is the sentence that
ends that investigation in one read, so a large unassigned column is now named
FIRST whenever one exists, and the failure message carries the candidate counts
and the gate that rejected each style. **A warning that describes our last
attempt rather than the cause is worse than no warning**, because it is
confidently wrong about where to look, and a reader trusts it.

### A test run containing unintended skips is not a pass

The runner's headline counts passes and skips separately and treats neither as
failure. So a broken `beforeAll` silently removes the only tests that mattered
and the summary still reads green:

```
Tests  29 passed | 5 skipped (34)
```

Five tests written specifically to prove that costume boundaries work over HTTP
never executed — their suite's `beforeAll` asserted `201` where the route
answers `202` — and the line above was the only report of it. The word "failed"
appears nowhere in it.

**This is the same family as a fabricated CI conclusion:** a summary asserting
success for work that never ran. The two differ only in who wrote the summary.

> A skip is a MISSING RESULT. It is neither a pass nor a failure, and a
> headline that puts it beside "passed" invites it to be read as one.

**Which is why the rule is not "look more carefully".** Reading harder is the
mitigation that fails on the day it is needed, because the day it is needed is
the day something else has already gone wrong. It is enforced instead:

- Each suite asserts its own expected test count (`test/expected-counts.ts`), so
  a suite that runs fewer tests than it contains fails rather than shrinking
  quietly. Adding a test means updating the number — deliberately, in the same
  commit.
- CI runs `pnpm test:no-skips`, which fails on any skip at all.

**The legitimate-skip escape hatch is deliberately absent**, and that is a
consequence of the standing rule one section up: no `skip`, `skipIf` or `runIf`
on a missing key, service or file. If nothing may skip conditionally, then any
skip is unintended by definition, and a check for "zero skips" needs no
allow-list to maintain.

### A guard is not only satisfied by being TRUE — it is also satisfied by being UNKNOWN

The §3 pattern in its database form, and it is worth stating separately because
the mechanism is specific and invisible.

**In SQL a `CHECK` constraint rejects a row only when its expression evaluates
to FALSE.** TRUE passes, and so does NULL. Any constraint whose expression can
go NULL is therefore not a constraint on the rows where it does — it is a
comment with a `CONSTRAINT` keyword in front of it.

`breakdown_operations` shipped with

```sql
CHECK (body->>'kind' = kind)
```

which reads as "the payload agrees with the column" and was reviewed twice as
if it did. The driver json-encoded the payload one time too many, so `body`
held the scalar string `"{\"kind\":\"merge\"}"` rather than an object.
`body->>'kind'` on a non-object is NULL, `NULL = 'merge'` is NULL, and the row
was accepted. The apply path then reported an operation of kind `"undefined"`.
The constraint had never rejected anything and nothing announced it.

Now:

```sql
CHECK (jsonb_typeof(body) = 'object')
CHECK (body->>'kind' IS NOT NULL AND body->>'kind' = kind)
```

**The audit that followed found no other live hole, and that is not the useful
finding.** Every other boolean-logic CHECK in the schema is sound *only because
a NOT NULL on a different line holds it up*:

```sql
CHECK (NOT (mood_declined AND mood_tag IS NOT NULL))
```

is airtight while `mood_declined` is NOT NULL, and permits the contradictory
row the instant it is not. Dropping that NOT NULL would fail no test, change no
plan, and quietly turn a guarantee into a suggestion. So the coupling is pinned
by `packages/db/test/constraints.test.ts`, which asserts those columns are still
NOT NULL and names the constraint each one is holding up.

**RLS does not have this problem, and the contrast is the clearest way to
remember which way round it goes.** A row-level security policy admits a row
only when its predicate is TRUE; NULL denies. A CHECK rejects only on FALSE;
NULL permits. **Unknown means deny in the policy and allow in the constraint.**
`app.current_org()` additionally RAISES rather than returning NULL when the
context is unset, so the org predicate cannot go unknown at all.

**The rule that came out of it: a constraint nobody has watched reject a row is
a constraint nobody has tested.** Reading the DDL is exactly how the above
passed review. `constraints.test.ts` now inserts the row each constraint is
supposed to refuse and asserts the refusal came from *that constraint by name*
— SQLSTATE 23514 plus `constraint_name`, because matching on message text
passes when a different constraint fires. It also fails when a new CHECK
appears that nobody has classified, which is the prompt to decide whether the
new expression can go unknown.

### WHAT AN UPLOAD HOLDS A CONNECTION FOR — measured, not changed

Raised by the commit-ordering fix: holding the response until commit is right,
but it makes the length of the transaction the client's problem, so the length
is now worth knowing. **Nothing here has been restructured. This is the shape.**

Everything between `sql.begin` and `COMMIT` on `POST /v1/projects/:id/scripts`:

| step | kind |
|---|---|
| `set_config('app.current_org')` + membership lookup | 2 round-trips, unavoidable — this is the RLS mechanism |
| idempotency replay check | 1 query |
| project exists | 1 query |
| dedup by `sha256` within the project | 1 query |
| **`storage.get(storageKey)`** | **an S3 request. Network, not Postgres.** |
| sha256 of the bytes, verified against the claim | CPU |
| **`parseScreenplay(bytes)`** | **CPU, and the dominant cost** |
| `insert into scripts` | 1 query |
| `insertScenes` — scenes and characters | many |
| `remember(...)` the idempotency result | 1 query |

**Measured this turn**, warm unless stated:

```
parse, corpus fixtures     pdf-standard  10.6 / 10.2 / 8.8 ms   (15 scenes)
                           pdf-shooting   4.8 /  4.5 / 4.2 ms   (14 scenes)
parse, a real script       222 / 148 / 181 ms   (124 pages, 84 scenes)
cold first parse in a process                529.9 ms
storage.get, local MinIO   28.9, 4.8, 4.2, 2.0, 1.9, 3.7 ms     (6 KB object)
```

**So the earlier "1,530 ms transaction" was never a measurement** — it was a
`setTimeout` in a probe written to isolate framework dispatch timing, and it
described nothing about this code. A realistic upload holds a connection for
roughly **200–300 ms**, not 1.5 s. At a pool of 10 that is ~30–50 uploads/second
before anyone queues, not 6.

**Two things are nonetheless true and worth separating.**

1. **The 202 means what it always meant.** It is not "accepted, poll later" —
   the body already carries `status: 'ready'`, the scene count, the page count
   and the warnings, the client reads it and calls `loadScript` immediately, and
   there is no polling anywhere. Deferring the send did not turn an async
   contract into a synchronous wait; it made a synchronous contract honest. (The
   code is arguably a 201 wearing a 202, and the duplicate path already returns
   200. Not changed — a status code is a published shape.)

2. **A network call inside a database transaction is the part that does not
   scale, and it is not the parse.** `storage.get` is 2–5 ms against MinIO on
   the same machine. Against real S3 it is tens of milliseconds, with retries,
   timeouts and tail latency — and every millisecond of it holds a pooled
   Postgres connection that is doing nothing. The parse is CPU we have to spend
   somewhere; the S3 read is latency we are choosing to spend while holding a
   scarce resource, and it can be hoisted out of the transaction without
   changing any guarantee, because the bytes are verified by digest afterwards.

**Today or scale?** Scale — at 200–300 ms and a pool of 10 nothing queues at
current volume. The thing to watch is not the number but the shape: the
transaction's length is bounded by a third party's latency rather than by our
own work, and that is the property that changes character under load rather
than degrading smoothly.

**HOISTED, and here is the measurement.** `storage.get` now runs between two
transactions rather than inside one: a short transaction finds the key, commits,
the fetch happens holding nothing, and the main transaction opens after it.

Against local MinIO the change is invisible — 18 ms median hold before and
after — because a 6 KB object on the same machine answers in 2–5 ms. **That
comparison proves nothing, and reporting it as a result would have been the
same mistake as the 1,530 ms.** With 200 ms injected into storage, which is
what a real object store costs:

```
                    connection held (a concurrent request's wait)
before              680, 243, 245, 248, 259 ms      median 248
after                 5,   3,   3,   2,   2 ms      median   3
```

**And moving work earlier moves its ERRORS earlier.** The first version
answered 409 from the preload when the object was unreadable, which turned a
request missing its `Idempotency-Key` from 400 into 409 — the validation order
changed although no validation did. An existing test caught it. The unreadable
object is now *reported* to the handler, which answers at exactly the point the
old `storage.get` sat.

### CAN THIS FIXTURE CONTAIN THE ANSWER? ASK BEFORE THE ASSERTIONS, NOT AFTER

The window-can-contain-the-answer check, applied to a fixture rather than to a
batch size — and it caught its own author on the first run.

The cast endpoint's bug was `where c.project_id`. Testing the fix means seeding
a project and asserting the roster is the script's. **With one script in the
project, "every character in the project" and "every character in this script"
are the same set**, so every assertion passes against the broken code, for
ever, while reporting that scope was covered.

So the suites seed **two** scripts, and assert first that the two fixtures'
rosters are disjoint:

```ts
expect(shared, 'these fixtures were chosen because their rosters are disjoint; '
  + 'if that changed, this file is no longer testing scope').toEqual([]);
```

The first pair I reached for — `pdf-standard` and `pdf-shooting-script` — failed
that guard immediately. The corpus reuses one anonymised cast across most
fixtures, so those two share a roster entirely and would have made the whole
file vacuous. Two others, measured rather than eyeballed, share no cue at all.

**The generalisation: a fixture is an instrument, and an instrument that cannot
distinguish the two hypotheses is not evidence about either.** The question is
not "does this test pass" but "is there a version of the code under test where
it fails". Ask it while choosing the fixture, because afterwards the suite is
green and nothing prompts the question.

Worth noting what made it cheap: the guard is one assertion at the top of the
file, and it fails loudly with the reason rather than silently weakening. Same
shape as the scroll test's `expect(scrolled).toBeGreaterThan(0)` — a line whose
only job is to refuse to let the rest of the file mean nothing.

### A HARNESS WHOSE SETUP RUNS AFTER THE THING IT SETS UP HAS BEEN LYING BY COINCIDENCE

Playwright starts `webServer` **before** `globalSetup`. So for as long as this
suite has existed, the API has booted against whatever schema the *previous*
run left behind, and `globalSetup` reset and migrated underneath it a moment
later.

Every test still passed, and they passed honestly: each one runs after
`globalSetup` finishes, so by the time anything is asserted the schema is
correct. The window is only the boot itself, and nothing looked at the boot.

**The migration-drift guard looks at exactly that window, and failed the entire
suite on its first run:**

```
PostgresError: permission denied for schema costume_meta
```

— the API refusing to start on a database that predated the migration granting
it the read. Correct behaviour, first time out, against a defect that had been
sitting there since the suite was written.

Two things worth keeping from it:

- **The guard did not create the problem. It made the problem observable**, and
  that is the whole argument for building it. A latent defect with no symptom is
  indistinguishable from no defect, right up until something changes that
  depends on it.
- **"The tests pass" was never evidence the ordering was right.** It was
  evidence that nothing had yet needed the schema at boot. That is a much weaker
  statement, and it is the statement a green suite actually makes: not *this is
  correct*, but *nothing I check has noticed*.

The fix is one explicit step — `tests/prepare-db.mts` migrates before the server
is allowed to start — and the ordering is now stated rather than inherited.
Generalising: **when a harness starts a dependent process and a setup hook in
the same config, find out which runs first, because one of the two orderings is
almost certainly wrong and neither will announce itself.**

### AN ASSERTED SAFETY PROPERTY IS WORSE THAN NO GUARD AT ALL

The re-parse response listed, under `notChecked`:

> costume looks — keyed on the script, not on scene rows, so a re-parse does not
> touch them

**The property was never true.** A look keys on `costume_key`, a hash of scene
row UUIDs, and the re-parse orphaned all 180 of them.

This is the strongest form of the family in this document, and it is worth
separating from its neighbours. A missing guard leaves a reader **cautious**. A
stated one makes them **confident** — and this one was stated in the exact place
a user goes to find out what is at risk, in a list whose entire purpose is to
enumerate what the operation might damage. The sentence did not merely fail to
protect the looks; it actively redirected attention away from them, and it did
so in the response of the operation that destroyed them.

Note the direction of the failure. Everything else here — `conflicts: 0`, a 200
over a rendered error, `CORPUS GREEN` — was **true and narrow**, and the harm
was in what a reader inferred. This was **false**, stated flatly, by us. It
needs no interpretation to mislead.

**So: every safety claim in a response needs a test that fails when the claim
stops holding.** Not a comment, not a code review — a test, because the claim
is a promise to a user and the only thing that keeps a promise is something
that breaks when it is broken. Where no such test exists, the response must
describe a LIMITATION ("nothing here compares X to Y") rather than assert a
property, because a limitation is falsifiable by reading it and a property is
not.

**The audit that follows from this, run on the same response.** Two claims
remained:

- `checked.operations` — "every entry in the log was replayed; conflicts lists
  any that could not be." Covered at unit level by `breakdown.test.ts`, which
  exercises `applyOperations` directly, but **not held end to end** across an
  HTTP re-parse.
- `breakdownKeyOf`'s comment — "all three are derived and survive a re-parse."
  True since 0021 for `p:`, and `m:` / `a:` had no end-to-end assertion either.

Neither was false. Both were unheld at the level the claim is made, which is
how the false one got there: the file had a habit of asserting properties it
tested somewhere else, or not at all, and the difference between those two is
invisible in the sentence.

### A 200 IS NOT EVIDENCE THE THING WORKS. THE ONLY EVIDENCE IS THE CONTENT.

**"It's up" must mean a known value appeared on the page. Not that the page
answered.**

Every failure state in this frontend is a *rendered* state, and deliberately
so: `NO SCRIPT LOADED`, `API UNREACHABLE`, and the three `NoBreakdown` gaps all
exist because a blank screen tells a costume director nothing. That design is
right and it is not changing. It has one consequence that had never been drawn
out:

**A page that renders its own failure returns 200. It has to — it rendered.**

So `curl -o /dev/null -w '%{http_code}'` returns 200 whether the summary shows
84 scenes or the words "no script loaded", and telling those two apart is the
entire question. That is not hypothetical here. `/summary` was 500ing inside
the API on a column a migration had never added; the page caught it, rendered
an empty state, and answered **200**; and "it's up" was reported off the status
line. The status line was accurate. It was also completely uninformative, and
it was uninformative in the direction of *reassurance*, which is the only
direction that costs anything.

Note what makes this different from a bare liveness probe being coarse. A
liveness probe that returns 200 on a broken service is a probe with a gap. This
is a probe **reporting the success of the error path** — the more carefully the
failure states are built, the more convincingly the status code lies. The
quality of the error handling is what produces the false green.

**And that is not a one-off. This project has spent weeks building careful
failure states**, on purpose, because a blank page tells a costume director
nothing: `NO SCRIPT LOADED`, `API UNREACHABLE`, `CANNOT ESTIMATE`, the three
`NoBreakdown` gaps, the reason travelling beside every `UNKNOWN`. Every one of
those is right, every one of them stays, and **every one of them is a
well-tested path that answers 200 while the thing you asked for did not
happen.** The discipline is what makes the false green persuasive, and it will
keep being true for as long as the discipline holds — which is to say
permanently. So the check has to read content. There is no version of this
codebase where a status code becomes sufficient.

**So the check reads a value out of the API and requires that value to appear
in the HTML the page served.** Two independent paths to one number — the API's
own arithmetic, and whatever the page did with it — and agreement between them
is evidence in a way that either one alone is not. `scripts/smoke.mts`, run as
`pnpm smoke`, before saying it is up.

Three properties it needs, none of which are decoration:

- **The expected values are READ, never written into the check.** A hardcoded
  `84` passes against a database that no longer holds that script — the fixture
  problem one level up — and it needs editing whenever the corpus moves, which
  is how a check becomes a thing somebody deletes.
- **It names what it required, not just pass or fail.** `the scene count 84
  appears` can be disagreed with by a reader. `ok` cannot.
- **It says what it does not cover.** It reads server-rendered HTML and runs no
  browser, so a client-only regression is invisible to it. That is a fine trade
  for a check that runs in a second — but only if it is stated, because a green
  check whose scope the reader has guessed at is back to being a status code.

The same rule generalises past HTTP. A command that exits 0, a job that reports
complete, a migration runner that prints nothing: **"did it succeed" and "did
it do the thing" are different questions, and only the second one has ever been
worth asking.** The lint command that had never linted was this same shape, and
so was the test suite that passed while skipping.

## 4. Corpus discipline

- **A GENERATOR THAT NO LONGER GENERATES LOOKS IDENTICAL TO ONE WITH NOTHING TO
  DO.** `src/schema.ts` had drifted from the database in twelve places,
  including two fixes it still described as the bug they replaced. The tool
  meant to notice — `drizzle-kit generate` — had silently stopped noticing: its
  snapshot journal stopped at `0000` while the migrations ran to `0022`, so
  pointed at the schema it emits a full CREATE for every table rather than a
  diff. It cannot report drift because it no longer knows what has been applied,
  and nothing about running it says so. The comparison now goes against the
  DATABASE, which is the only artefact that is definitionally current.

- **Expectations are hand-written, never generated.** The moment a tool can
  produce the expected output, the corpus stops being an independent statement
  of what the parser owes us and becomes a record of what it already does.
- **Editing `expected/` requires the owner's approval and a `CHANGELOG.md`
  entry** with old value, new value and evidence. Two expectations were wrong
  for several review rounds behind a promise that they had been fixed; that is
  why the audit trail exists.
- **`corpus:lint`** checks that a fixture and its expectation agree. It authors
  neither, has no `--fix`, and never will.
- **`corpus:mutate` measures the CORPUS, not the parser.** It disables one
  mechanism at a time and asks whether anything fails. A mechanism whose
  removal breaks nothing is untested. All 30-odd fixtures passing at 1.000 is
  not evidence of coverage — a suite that catches nothing also passes at 1.000.
- **The mutation allowlist is a debt register, not an excuse list.** Each entry
  names the fixture that would close it. A permanently red command is a command
  nobody runs; a stale entry that has since become guarded fails the run.
- **`identicalTo` is a BUG DETECTOR, not an expectation.** When it fails, the
  PDF path is disagreeing with a text baseline trusted at 1.000 across 25
  fixtures. **The default assumption is that the parser is wrong.**
  Re-authoring a PDF expectation to resolve an `identicalTo` failure is the
  same forbidden move as editing `expected/` to make a test pass, one level up.

  It has earned that standing. Three PDF fixtures disagreed with their twins at
  once and it was **one parser bug and one fixture bug**, neither of which any
  single-format test could have seen:

  | Fixture | Cause | Fix |
  |---|---|---|
  | `pdf-numbered`, `pdf-numbered-irregular-leading` | Reconstruction lifts a margin-printed number out of `line.text` into `ctx.marginNumbers`; `slug.numbered.v1` read only the text, so it could no longer run its leading/trailing agreement check. `12 SOMETHING 47` was rejected in text and matched in PDF. | Rules read `harvestedNumber(ctx)` when the text has no trailing number |
  | `pdf-continued` | The renderer paginated at 55 lines while the source's own furniture declares 42-line pages, putting two printed page numbers on one physical page and none on another | Render page breaks at the source's printed numbers |

  Note which way each one went. Only the second was a fixture problem, and it
  was fixed by making the ARTIFACT match the expectation that already described
  it correctly — not by rewriting the expectation to match the artifact.

  The genuine exception is a property of the rendered artifact rather than of
  the parse — a physical page count, for instance. Those get authored, and the
  fixture's notes have to say which kind of change is being made.

### GREEN IS SCOPED TO WHAT THE SUITE ASSERTS, AND NOTHING SAID WHAT THAT SCOPE WAS

`CORPUS GREEN` printed while the eighths denominator was wrong for the one real
script in the building. The obvious question is why `corpus:mutate` — the tool
built to find exactly this — did not report it. Three answers were possible and
it is the first:

**`LINES_PER_PAGE` was never in the mutation set. Not allowlisted, not passing —
absent.** And not by oversight about one constant. Every mutation switch in the
parser lives in `layout/`, `rules/`, `profile/` or `extract/`: sixteen declared
ids plus one per boundary rule. **`scenes.ts` calls `isDisabled` zero times.**
The harness covers *which lines are what, and where a scene starts*. Everything
about *what a scene measures once found* — eighths, page ranges, offsets, scene
kind, intercut ends — has no switch at all.

**And the completeness check cannot see that, by construction.**
`mutation-registry.test.ts` asserts the table and the switches in `src/` name
the same set, in both directions, and it is a good check — it has already caught
both kinds of drift. But it compares two lists that are each derived from the
mutable mechanisms. **A file with no switches is in neither list, so the check
passes with it missing.** A consistency check over the covered set cannot report
the uncovered set; it will agree, forever, that the covered set is consistent.

**What the missing mutation would have said, measured rather than assumed.** I
ran it by hand — forced the derivation back to the constant and re-ran the
corpus:

```
CORPUS GREEN
```

So it would have reported **UNGUARDED**, correctly, and gone on the allowlist as
a debt with a reason. That is the tool working. It was simply never pointed
here.

**Then a second thing fell out of running it, and it is bigger.** Forcing a
denominator that is wrong for every document produced:

```
pdf-realistic-density   pdf   10/10   1.000  1.000  1.000  1.000  -   FAIL
...
CORPUS GREEN
```

Exit code **0**, and `vitest` reported **59 passed**.

A per-scene field mismatch prints `FAIL` in the row and **gates nothing**. The
runner's exit reasons are threshold rows, `exactFailures` (fdx/fountain boundary
F1) and `hardFailures`. `corpus.test.ts` asserts `parseError`, `hardFailures`,
`boundary.f1` and `character.f1`. **`report.mismatches` is asserted nowhere** —
and that is where every per-scene field comparison lands: `eighths`, `intExt`,
`timeOfDay`, `location`, `displayNumber`, `printedPageStart`, `intercutWith`.

So `CORPUS GREEN` is a true statement about **boundary F1, character F1 and hard
assertions**, printed one line below a row saying FAIL, and read as a statement
about the corpus. Nothing on the page says which it is.

**This is the harness-cannot-observe-a-property family, turned on the corpus
itself.** `app.inject()` could not see a response-before-commit race; a status
code could not see a rendered failure; and here a suite reports green over a
scope it never states. In each case the instrument was sound and the *claim
made from it* was wider than the instrument.

**The rule: a suite must say what its green covers.** If a check computes
something it does not assert, that is worse than not computing it — the output
appears in the report, gets read as coverage, and is not.

#### WHEN A FIX NAMES A CLASS OF DEFECT, SWEEP FOR THE CLASS IN THE SAME COMMIT

Migration 0021 corrected a key that was a row id in disguise, and **named the
shape precisely in its own comment** — "THE KEY WAS A ROW ID WEARING A DERIVED
KEY'S NAME". It fixed `scene_analyses`. It did not look at the table beside it.

`costume_looks.costume_key` was `c:CHARACTER:<hash of the scenes covered>`,
where the scenes covered were row UUIDs. The next re-parse orphaned every look
on both scripts — 110 and 70, intersection zero — taking **8,979 extracted
garment items and $0.4408 of provider spend** with it, unrecoverably.

**Naming a class and fixing one member of it is the most expensive way to be
right.** The comment made the shape searchable and nobody searched, and the
next reader is entitled to assume a documented defect was hunted rather than
merely described.

So: **the sweep is part of the fix, not follow-up work.** A commit that says
"this kind of thing is wrong" and repairs one instance has shipped a document,
not a repair.

##### The sweep, run

Every derived key, cache key, fingerprint and identity string, and whether a
row id reaches it:

| identity | derived from | verdict |
|---|---|---|
| `scenes.fingerprint` | `sha256(slug + body)` | content |
| `scenes.slug_fingerprint` | `sha256(slug)` | content |
| `scene_analyses.breakdown_key` | `p:<fingerprint>` | content — fixed by 0021 |
| `scene_analyses.input_hash` | `sha256(scene body)` | content |
| `breakdown_operations.body.at` | fingerprint + slugFingerprint + occurrence | content — why the log survives |
| `mergedId` → `m:<hash>` | hash of constituent **fingerprints** | content |
| **`costume_looks.costume_key`** | hash of scene **ROW UUIDS** | **CONTAMINATED — fixed** |
| **`costume_images.costume_key`** | the same function | **CONTAMINATED — same fix, 2 rows orphaned** |
| `costume_looks.scene_keys` | scene row uuids, stored | stale by design; **read by nothing** |
| `scripts.storage_key`, `costume_images.storage_key` | object paths | not identity |
| `idempotency_keys.key` / `request_hash` | per-request | correctly request-scoped |
| `element_categories.key` | static vocabulary | fine |
| `scenes.order_key`, `boundary_rule_id` | ordering, rule name | not identity |

Two findings beyond the one already fixed:

- **`costume_images` was the second member of the class**, and it is fixed by
  the same change because it calls the same function — which is luck, not
  design. Its two existing rows are orphaned exactly as the looks were.
- **`costume_looks.scene_keys` persists row uuids as data.** It is written on
  every run, mapped into `StoredLook.sceneKeys`, and **read by nothing** — the
  same shape `character_aliases` had before the Cast page existed. Harmless
  today, and it is a loaded gun for whoever reads it first: after any re-parse
  those uuids resolve to nothing.

#### A CONSISTENCY CHECK OVER THE COVERED SET CANNOT DESCRIBE THE UNCOVERED SET

The second-order form of a disease this document already records five times, and
the one that will recur, so it is worth stating on its own.

Every mutation switch in the parser lives in `layout/`, `profile/` or
`rules/registry.ts`. **`scenes.ts` had none**, so everything about what a scene
MEASURES once found — eighths, page offsets, scene kind, intercut ends, time-of-
day inheritance — was never mutable, and `corpus:mutate` could not have reported
it uncovered however many times it ran.

`mutation-registry.test.ts` is exactly the check that ought to catch that, and
it cannot. It asserts the table and the switches in `src/` name the same set, in
both directions, and it is a good check — it has already found both kinds of
drift. But **both lists derive from what is already mutable.** A file with no
switches is absent from both, so the check passes with it missing, and will keep
passing, and its greenness is a statement about the covered set being
self-consistent.

**A completeness check whose inputs are both drawn from the covered set measures
consistency, not completeness.** The only thing that finds the gap is asking a
question from outside: not "do these two lists agree" but "what in this codebase
does work that neither list mentions".

#### So what else measures rather than finds, and has no switch — audited, not built

Ranked by whether a downstream decision depends on it:

| file | what it measures once a scene is found | covered by |
|---|---|---|
| **`characters.ts`** | `speaking`, `physicallyPresent`, `extensions`, `lineCount` | character F1 scores the ROSTER, not the attributes |
| **rest of `scenes.ts`** | page offsets, `sceneKind`, `intercutWith`, inherited time of day, `slugOccurrence` | per-scene fields — now asserted, still unmutated |
| **`heading.ts`** | `intExt`, location segmentation, time-of-day class, `omitted` | per-scene fields — now asserted, still unmutated |
| **`rules/nonSplitters.ts`** | that a heading is NOT a boundary | boundary F1 in aggregate; no switch says which fixtures need it |
| **`extract/fdx.ts` · `fountain.ts` · `text.ts`** | everything, for three of four formats | expectations only |

`characters.ts` is the one to do next. `physicallyPresent` distinguishes `(V.O.)`
from `(O.S.)` — heard but absent, versus off-frame but present — and its own
comment says getting it backwards "costumes people who are not there and misses
people who are". That is a costume decision made from a measurement with no
switch over it and no per-attribute assertion behind it.

#### THE OMISSION HAZARD: A DELIBERATE REFUSAL AND A GAP LOOK IDENTICAL IN A COUNT

Fifty of fifty-three scene-bearing expectations do not assert eighths. I first
wrote that they "record `null`". They do not — **they omit the field**, and the
runner documents why: *"populate ONLY where pagination is genuinely determinable
from the fixture. A hand-guessed eighths value is worse than no coverage: it
certifies arithmetic nobody actually verified."*

So the same count — "3 of 53 assert this" — is produced by a policy working
exactly as designed and by nobody having got round to it, and **the two need
opposite fixes.** Sloppiness is closed by filling the field in. A deliberate
refusal is closed by building a fixture where the value is determinable, and
filling the field in *without* that is the failure the policy exists to prevent.

Reading the count alone gets it backwards half the time. **When a coverage
number looks bad, find out whether it is an absence or a refusal before acting
on it** — and the answer is usually written down next to the mechanism, as it
was here.

#### What it took to cover eighths properly — sized first, then built

1. **Make the mechanism mutable.** One `isDisabled('eighths:derived-page')` in
   `scenes.ts`, one registry entry. ~10 lines, and `mutation-registry.test.ts`
   then enforces both directions. It reports UNGUARDED on day one (measured
   above), so it lands as an allowlist entry naming the fixture that closes it —
   which is what the register is for.
2. **Make field mismatches gate.** One assertion in `corpus.test.ts`, one exit
   reason in the runner. ~6 lines. Safe to add now: with the real code the
   corpus has no mismatches today. This is the item with the widest reach — it
   covers seven fields, not just eighths.
3. **Populate eighths on the two non-standard fixtures.** `pdf-orphaned-wraps`
   (A4, 842.88pt at 17.25pt leading) and `pdf-shooting-script` (24pt leading)
   are the only corpus documents where the derivation differs from 55, and
   neither asserts eighths. Both are produced by our own renderer at geometry we
   choose — `render-pdf-adversarial.ts` already emits the A4 case deliberately —
   so the figures are determinable by construction rather than guessed, which is
   the bar the runner's own comment sets. This is an `expected/` edit: owner
   approval and a CHANGELOG entry.
4. **Give the assertions resolution.** The eighths check has a ±1 tolerance, and
   on scenes of 1–2 eighths that absorbs a 31% denominator error entirely. When
   I forced 42 everywhere, only `pdf-realistic-density` failed — its scenes run
   9, 5, 6, 3, 2, 6, 5, 6. `pdf-standard`'s run 2, 1, 1, 2. **A fixture with
   short scenes cannot test this however carefully its expectation is written.**
   So the A4 case needs scenes of four eighths or more, which the current
   four-scene fixture does not have.

Items 1 and 2 are an hour. Item 3 is an approval. **Item 4 is the actual work**
— one new multi-page A4 fixture with scenes long enough to have power, its
expectation, and the CHANGELOG line. Call it half a day, and note that item 2
is worth doing on its own merits whatever happens to the rest.

**All four were then done, and two of them did not end where the sizing said.**

- **Item 2 needed no allowlist entry.** The switch reported UNGUARDED and
  UNEXPECTED on its first run, exactly as predicted — and then item 4's fixture
  guarded it in the same commit. `GUARDED: 19 of 23, 4 allowlisted, 0
  unexpected`. Paying a debt beats registering it when the payment is already
  in hand.
- **Item 3 was DECLINED after measuring it**, with the approval in hand, and
  the measurement is the reason:

  | fixture | eighths | `±1` accepts | under the wrong denominator | discriminates |
  |---|---|---|---|---|
  | `pdf-shooting-script` | thirteen scenes of `1` | 0–2 | `1` | **no** |
  | `pdf-orphaned-wraps` | 2, 3, 2, 2 | 1–3 | 1, 2, 1, 1 | **no** |
  | `pdf-a4-long-scenes` | 10, 8, 9, 7 | 9–11 | 7, 6, 7, 5 | **yes**, by 2–3 |

  Populating the first two would have added assertions that **cannot fail on the
  error class they appear to cover** — a one-eighth scene under a 31% denominator
  error is still one eighth. That is the omission hazard above, arriving from the
  other side: not a refusal misread as a gap, but a gap that would have been
  filled with something indistinguishable from coverage.

  They stay unpopulated for the same reason the runner's policy says to leave
  them: **an assertion with no power is worse than none, because it is counted.**
  Giving them power means lengthening their scenes, which changes what they are
  fixtures FOR — margin recovery and heading flattening — and is a different
  piece of work.

### Persist the whole artefact, not the summary

**The question you will want to ask of a run is by definition the one you had
not thought of when you wrote the results out.**

Twenty paid eval runs were scored, reported and written to disk as scores plus
two arrays per scene. Then a single hand-inspected response showed the model
returning `present_characters: []` while writing *"Edie is dressed for outdoor
activity…"* into `costume_brief` — it had found the character and filed her in
the wrong field. Turning that one observation into a rate should have been free
and cost **$0.0034 to re-buy**, because the field that turned out to be
diagnostic had been discarded at write time.

Same family as the denominator hazard below: **a measurement that destroyed the
evidence it was measuring.** Storage is a few hundred KB per run; re-running is
money, time, and — on a non-deterministic model — a different sample.

### A WRITE THAT FAILS AFTER THE MODEL RAN HAS ALREADY SPENT THE MONEY

Found by causing it. Re-analysing 112 scenes threw on a CHECK constraint at the
first INSERT, the transaction rolled back, and **$0.0168 had already been
billed** for output that never landed. Nothing was written and nothing was
free.

The shape is structural, not a slip:

```
provider.extract(every scene)      <- all the money is spent here
  ...
INSERT ... INSERT ... INSERT       <- the first failure discards all of it
```

**The spend ceiling cannot help.** It guards against spending too much, and
this is not that: the spend was correct, budgeted and under ceiling. It was the
WRITE that failed, by which time there is nothing left to protect.

Two things follow, and only the second is cheap:

- **Validate the write shape before the calls, not after.** Any constraint the
  rows must satisfy is knowable in advance — a single throwaway INSERT into a
  rolled-back savepoint, before the first API call, would have failed in
  milliseconds for nothing.
- **Persist per batch rather than per run.** `batchSize: 1` already means one
  call per scene; committing alongside would turn "lose the run" into "lose one
  scene". It costs transactional atomicity across the run, which is a real
  trade: a half-written analysis set is a state the UI must then describe.

Neither is built. Recorded because the failure is invisible in every log —
the run reports an error, the ledger reports a spend, and nothing connects the
two into "we paid for nothing".

**And the constraint that caused it is worth its own line.** It required a
parsed analysis's key to equal its scene row's uuid — which is exactly the
property that made analyses die on re-parse. The rule and the defect were the
same sentence, so the fix could not land until the rule moved. A guard that
encodes the bug it is guarding will reject the correction and look right doing
it.

### ZERO CONFLICTS IS NOT ZERO DAMAGE

Same family as the denominator bugs below, with a new cost attached.

A re-parse of two scripts reported **`conflicts: 0`** and deleted **~500
`scene_analyses` rows — 196 scenes of paid model output.** Every operation in
the log reapplied; the report was accurate.

**The report was also read as a statement about the operation as a whole, and
it was never that.** `conflicts` counts entries in the append-only log that
failed to reapply. It says nothing about rows in other tables, and nothing in
the response said it was silent about them.

> A success signal scoped to one subsystem will be read as covering everything
> unless it says what it covers.

That is the whole finding and it generalises past this bug. `0 failures` from a
test runner that never loaded a file. `0 skipped` from a suite that shrank.
`conflicts: 0` from a replay that never looked at analyses. **The number is
right; the scope is the claim, and the scope is invisible.**

**The fix is not a better count.** It is the response naming both halves:

```
checked      operations — every entry replayed, conflicts lists any that failed
             analyses   — N current after the re-parse
notChecked   costume looks — keyed on the script, untouched by a re-parse
             whether an analysis still DESCRIBES its scene — nothing compares them
```

Where it cannot report on something it says so, rather than printing a zero
next to silence.

**And the damage had a second cause worth separating from the first.** The
conflict count did not hide the loss so much as fail to mention it; what CAUSED
the loss was `scene_analyses.scene_id REFERENCES scenes(id) ON DELETE CASCADE`
plus a `breakdown_key` that was a row uuid for parsed scenes. Two tables in the
same schema already had it right and both survived untouched —
`breakdown_operations` anchors on fingerprints, `costume_looks` on the script —
so the correction was to bring the third into line rather than to design
anything. See migration 0021.

**The distinction that decides which tables may cascade:** cascade is right for
data the parser REGENERATES and wrong for data that cost money or came from a
person. `scene_characters` still cascades and should — it is parse output.
`scene_analyses` must not, and now does not.

### The denominator hazard: three bugs that were one bug

**In every case the numerator was honest and the denominator was wrong.** Each
was found separately and looked unrelated; the pattern is only visible with all
three in one place, which is why they are recorded together rather than each
beside the code that produced it.

| # | The number printed | What it should have been | The wrong denominator |
|---|---|---|---|
| 1 | do-nothing stub scored **0.250** | 0.000 | precision over an EMPTY prediction was treated as n/a and substituted 1.0 — the harness paying out for returning nothing |
| 2 | **schema validity 0.125** | not measurable | 49 rate-limited calls returned empty and were divided into the model's quality score, so a client failure was reported as model failure |
| 3 | **schema valid, FIRST ATTEMPT 0.098 (8/82)** | 1.000 (8/8) | `--limit` bounded what was SENT and not what was SCORED, so 74 scenes nobody asked about counted as failures |

Every individual figure in all three was arithmetically correct. That is what
makes the class dangerous: there is no arithmetic error to find, the number is
plausible, and the reader has no way to check it because the denominator is not
shown.

**A fourth instance, and it is the mirror image.** The three above score
things that were never ATTEMPTED. This one scores things that were never
ASKED:

> **A ground-truth label that cannot be answered from the payload the model
> receives is not a label. It is a trap, and it scores the harness rather than
> the model.**

Two delta labels named characters whose names appear nowhere in their scene —
knowable only from other scenes in the same fixture, while the model is given
one scene at a time. Worse, at batch size 8 the names DO appear in the
payload, in a neighbouring scene the prompt explicitly calls unrelated. So the
label was answerable only by ignoring an instruction, and **the same label
graded differently at batch size 1 than at 8**.

The automated check found the mechanism that a hand audit had missed: a first
version searched the whole batch payload and pronounced every label
answerable. Checking the scene's OWN section is the entire test.

**Two rules follow, and the harness now enforces both.**

**Every rate carries its denominator.** `1.000` cannot be checked by a reader;
`1.000 (8/8)` can, and `0.098 (8/82)` announces the problem in the number
itself. Instance 3 would have been visible on sight.

**The harness REFUSES to print any score when scored ≠ attempted** — a refusal,
not a warning. A caveat above a table of plausible numbers is read as a caveat
and the numbers get quoted anyway; that is precisely how instance 2 reached a
report. A report that does not exist cannot be misread.

The refusal covers both directions. `scored < attempted` is the observed
failure. `scored > attempted` has never happened and is checked anyway, because
the way it would arrive is a scene counted twice — and `scene_ref` exactly-once
already guards that at the BATCH boundary for the same reason. Neither implies
the other: refs can be perfect while the scorer double-walks a scene. What it
does **not** check is whether the scored scenes are the SAME scenes as the
attempted ones; equal counts over different sets would pass. That gap is stated
rather than implied, because an unstated gap in a guard is how the next
instance arrives.

## 5. The two-space page model

Two independent page numbers, and they disagree routinely:

- `pageStart` / `pageEnd` — **physical** index, 1-based, always consistent with
  `pageCount`. All arithmetic (eighths, strip boards) uses these.
- `printedPageStart` / `printedPageEnd` — **what is printed on the page**, and
  a **string**, because revised scripts carry A-pages: 22, 22A, 22B. A numeric
  type silently truncates `"22A"` to `22` and collapses two distinct pages.

An extract beginning on printed page 22 has `pageStart: 1`. Disagreement is
normal; never reconcile them. Harvesting the printed number and assigning
physical pages are **separate jobs** — coupling them meant the printed space
was discarded entirely whenever pagination came from the source.

`eighths` carries `eighthsSource: 'measured' | 'estimated'`. An estimate
presented as a measurement is a day of shooting nobody costed.

## 6. Approaches that failed

Negative results are the cheapest thing to lose and the most expensive to
rediscover.

- **Two position-based NDA-footer rules.** "Isolated line at a page edge"
  deleted a real scene heading at the foot of page one. "Below the one-inch
  bottom margin" deleted the last body line of every full page, because a
  55-line page puts its last baseline at 727pt and the margin starts at 720. A
  footer and a heading at a page foot are geometrically indistinguishable. Font
  size is what separates them — screenplays are 12pt throughout and footers are
  set smaller. Known limit: a footer at exactly body size is not caught.
- **Fixed relative margin bands** (dialogue 0.25–0.45 W right of action). The
  bands assume W reaches a transition margin; a document without one collapses
  W onto the character margin and every band mis-assigns. Replaced by
  evidence-first assignment with an ordering sanity gate.
- **Per-column histograms for dual dialogue.** A dual block has neither the
  volume for peak detection nor enough columns for role ordering. Ordinal
  position within the block is correct and cheap. Per-block margin derivation
  may be worth building if we ever meet an inserted document — a letter, a
  telegram — set in its own block. Not built speculatively.
- **A density-only profiling gate.** Rejected twelve of twenty-nine valid
  fixtures, because page count is an estimate for most text and density cannot
  separate a compact document from an over-matching rule. Replaced by a
  relative gate and a structural gate that need no page count, with density
  kept only for a *measured* count of five pages or more.
- **Selecting a header style by candidate count.** The loosest rule matches
  most. Precedence decides; count is only a tie-break.

## 7. What the parser deliberately does NOT do

These are the LLM's job in M2 and **must not leak into rules**:

- **Alias resolution.** `VIKTORIA` / `CAPT. VIKTORIA` / `THE CAPTAIN` are three
  roster entries here. `SceneCharacter.normalized` is mechanical only —
  uppercase, punctuation stripped, Unicode-aware.
- **Mood, tone, costume briefs.**
- **Non-speaking presence.** A character described in action but never cued
  does not appear in the roster. The parser reports who *speaks* and, from the
  cue extension, whether they are physically present. **The LLM does not do
  this either — see below.**

### SONG DETECTION IS A LABEL. IT NEVER MOVES A SCENE BOUNDARY.

Written down BEFORE any of it is built, so that nobody later improves it into
something else.

**The rule, and it is not negotiable:** a slugline starts a scene. That rule
already decides whether a song sequence is its own scene, because it decides it
the way the WRITER wrote it. Song detection may attach a label to a scene the
boundary rules have already found. It may not add a scene, remove one, merge
two, or move an edge.

**Why this is stated in advance rather than after the first bug.** A
song-specific boundary rule would be a SECOND AUTHORITY over scene boundaries,
and two authorities over one fact is the failure this document keeps recording:
a guard that stops applying, a rejected approach surviving as a fallback, a
policy baked into a detector. Boundaries have exactly one owner. The moment a
song rule can split a scene, "how many scenes are in this script" has two
answers and no way to tell which you are holding — and a costume director who
finds one extra scene stops trusting the tool exactly as fast as one who finds
one missing.

It is also the tempting improvement. Song sequences are scheduled and costed as
their own unit, so it feels natural to make them their own scene. That is a
BREAKDOWN concern, and the breakdown already has a place for it: the operation
log, where a person merges or splits and the edit is recorded. A parser rule
would do it silently to everyone.

**AND THERE IS NO EVIDENCE TO BUILD AGAINST.** Surveyed 2026-08-19 across the
whole corpus and both real scripts:

| source | scanned | song constructs found |
|---|---|---|
| fixtures, txt/fountain/fdx | 34 | 0 |
| fixtures, pdf | 18 of 20 | 0 |
| real scripts | 2 | **0 structural** |

Thirteen patterns: SONG/MUSICAL in a slugline, standalone and numbered SONG
headers, `MUSIC:` cues, MUSIC CUE/END MUSIC, `(singing)` parentheticals,
`(SINGING)` cue extensions, lyric glyphs, hash-prefixed lines, quoted all-caps
title lines, sings/singing in action, dance/choreography, playback/lip-sync.

The two fixture hits were both FALSE POSITIVES and both are worth keeping:

- `# ACT ONE` in a Fountain file is **Fountain's SECTION syntax**. Any
  hash-prefixed lyric rule collides with it head-on.
- "choreography" in an action line was a character rehearsing, not a number.

In the real scripts the word stems do occur — 19 action lines and 3 dialogue
lines between them — and **not one is a cue, a parenthetical, a transition or a
slugline.** They are the way "music" appears in any film: a radio, a dance
floor, someone singing along.

**So the summary renders `songs — UNKNOWN`, not 0.** Zero is a claim, and there
is no evidence for it: no detection rule exists and no script here contains a
song. UNKNOWN IS NEVER ZERO applies to a count nobody has a rule for exactly as
it applies to a costume nobody has described.

**THE FIXTURE TO BUILD WHEN A SCRIPT WITH SONGS ARRIVES.** Specified now, while
the reasoning is fresh:

1. a song sequence marked as its own SLUGLINE
2. a second marked as a HEADER INSIDE a scene — so the label attaches without
   the boundary moving, which is the invariant above, tested
3. lyrics set at the dialogue margin under a cue, so they are not mistaken for
   dialogue by the margin rules
4. **a `MUSIC:` score cue that must NOT count.** This is the negative case and
   it is the one somebody skips: score is not a song sequence, and a rule that
   cannot tell them apart will count every underscored montage as a musical
   number
5. an expectation JSON stating the song count and which scenes carry the label —
   and stating the SCENE COUNT, so a rule that quietly split one fails loudly

### THERE IS NO CONVENTION TO DETECT. SO BUILD TAGGING, NOT DETECTION.

The survey above found zero song markers across 54 sources and read as a gap in
the corpus. It is not. **The marker is not in the corpus because it is not in
the craft.**

**No standard exists.** Final Draft's own guidance lists three alternatives for
a musical number — italic action, capitalised lyrics, italic lyrics — and films
use all three plus `(singing)` parentheticals and plain prose. A convention with
three sanctioned spellings and no required one is not something a deterministic
rule can key on, and the reason our survey found nothing is that there was
nothing to find.

**And the industry does not detect it either.** Every scheduling tool treats
Music as one of about thirteen MANUALLY TAGGED element categories — Cast,
Extras, Props, Set Dressing, Costumes, Makeup, Vehicles, Stunts, VFX,
Livestock, Sound, Music, Special Equipment. A person highlights a span and picks
a category. The software propagates a tag to repeats of the same text and
records who tagged it. **It never decides what an element is.**

### THREE PARKED PROBLEMS WERE ONE PROBLEM

This is the consequence worth more than the songs feature, and it reframes work
already done:

| what we called it | what it is |
|---|---|
| song detection | **Music** tagging |
| non-speaking cast detection | **Cast** tagging |
| location alias resolution | **Set** tagging, or a location-join operation |

All three are the same thing: a tagged breakdown element. And all three are
things no tool in the industry automates, because the tagging is the
judgement — it is the assistant director's read of the script, not a fact
printed on the page.

**The silent-character work was parked after four attempts** (see the entry
below). It was parked for good reasons measured at the time, and the reason
underneath all of them is this one: **we were trying to automate the half that
is meant to be judgement.** Four attempts at a detector, when what the craft
does is offer a person a way to say so.

> When a survey finds no marker, ask whether the marker exists before
> concluding the corpus is thin. And when several separate automation problems
> all resist in the same way, check whether they are one problem wearing three
> names.

**What this licenses.** Build the tagging MECHANISM — an operation in the
append-only log, naming a scene, a category and the span that triggered it,
with propagation the user confirms. The category list is DATA, so a fourteenth
category is a row rather than a migration. Songs then stop being a detection
problem and become a count of what somebody tagged, with "tagged by you" as
its provenance.

**The accelerator, designed and deliberately not built:** the model PROPOSES
candidate tags and a person confirms or rejects. Parser and model propose,
person disposes — the only shape that has worked here every time, and the exact
inverse of the one that failed four times. **A proposal that is never confirmed
must never reach a count.** Nothing enters a number without a human behind it,
which is the same rule as a costume with no look and a model with no price.

### Non-speaking presence: PARKED, and it ships as a manual affordance

**This is a decision with reasons, not a gap awaiting a retry.** Four
approaches were measured against 17 hand-audited delta characters across 14
scenes. The best recall was **~16%**, and every attempt to raise it bought
inventions.

| approach | recall | what it cost |
|---|---|---|
| v3 — delta with heavy anti-invention framing | 1.0 / 17 | baseline; 0.3 inventions per run |
| v4a — cut the base-rate prior and the loss function | 2.7 / 17 on delta scenes, **1 / 17 on the full 82** | 8–12 inventions, 19 of 20 on delta-free scenes |
| v4b — v4a plus positive worked examples | 1.7 / 17 | 2.0 inventions per run; examples taught it to PRODUCE, not recognise |
| v5 — ask for the full cast, subtract the roster in code | 1.0 / 17 | 2.0 inventions per run; no recall change at all |

Three different levers on the framing — remove the prior, add examples, remove
the arithmetic — moved recall not at all and **every one of them bought
inventions**. Diagnostics ruled out the obvious explanations: the payload
provably contains the evidence (16 of 18 evidence strings are in the scene's
own section, 0 absent), the model is not truncating, and on one scene it
returned `present_characters: []` while writing a costume brief *for the
character it had just omitted*. Mining every field across three runs found the
missed character named elsewhere in only **24%** of cases — so it is neither
purely a routing problem nor purely a comprehension one.

**The deterministic compose idea was measured before being built, and its
ceiling is the reason it is parked.** A candidate generator over action lines,
filtered by a yes/no model call, cannot recover anyone the generator never
proposes:

| generator | ceiling | candidates per scene |
|---|---|---|
| ALL-CAPS tokens only | **8 / 17 (47%)** | 0.9, max 2 |
| plus Title Case | 13 / 17 (76%) | 10.0, **max 59** |

The strict variant fails specifically on **real** screenplays, and the reason
generalises: **a screenplay capitalises a character's name on FIRST appearance
only.** Synthetic fixtures repeat the convention throughout; a real script
writes *"Garstone and Quarman [action redacted — NDA]"* and *"Redfield follows"*.
So that generator's recall is a property of the script's typographic
convention rather than of the scene. The loose variant reaches the ceiling but
proposes 59 candidates for a scene with 2 real characters — a 3% base rate put
to a model we have just measured saying yes too easily.

**So it ships as a manual affordance: the costume director adds the character.**
That is a legitimate outcome. The parser is the product, the roster it produces
is exact, and a tool that lists who speaks and lets a human add who else is in
the room is honest. A tool that guesses at presence and is wrong 84% of the
time puts a person in a fitting for a scene they are not in.

`present_characters` is still STORED — the model's answer is written to
`scene_metadata` and never displayed — so that if a stronger model makes this
worth revisiting, the data to compare against already exists.

The parser's contract is: every scene, every cue, every number, exactly as
printed, or an honest error. `SCANNED_PDF_NO_TEXT_LAYER` exists because a
confident wrong breakdown is worse than a refusal.

## 8. A product finding: PDFs that lie about their text

Building `pdf-no-tounicode` turned up something that belongs in the product
conversation, not just the test suite.

A PDF embedding macOS **DevanagariMT** comes back from extraction with the
layout perfectly intact — right line count, right positions, right margins,
histogram converging at full confidence — and **89% of the characters wrong**.
The glyphs go through a CID encoding and the ToUnicode map does not survive.

Nothing about this document looks broken at any stage before the text is read.
A parser without `assertReadable` would return a complete, confident, entirely
fictional breakdown, and every check downstream would agree with it. There is
no partial-credit answer available: the layout is not the problem.

Three consequences we should act on:

1. **Non-Latin scripts are the high-risk case**, and the risk is not the script
   — it is the exporter. Indian production offices are a target market and this
   is what their PDFs may do.
2. **The refusal must name the cause.** "Re-export with fonts embedded, or send
   us the .fdx" is actionable; "could not parse" gets us an angry email.
3. **The 89% threshold is a guess** and has one data point behind it. Worth
   revisiting against real files before we rely on it.

Still owed: a fixture proving Devanagari **does** round-trip, blocked on
vendoring Noto Sans Devanagari (OFL) into `test/corpus/fonts/`. Until then the
CID path is unproven and only the refusal is guarded. Do not read
`pdf-no-tounicode` passing as "Devanagari works".

## 9. Thresholds are derived, never chosen

A constant picked because it made something pass is a constant with no argument
behind it, and the next document that lands between it and the truth will move
it again. Every threshold in this parser is derived from a measured population,
and the derivation is the justification.

**The method**, in order:

1. **Profile the property across every fixture.** Not the failing one — all of
   them. The question is what the population looks like, and a single document
   cannot answer it.
2. **Look for the gap between the two populations.** If there is no gap, the
   property is the wrong property and no threshold on it will hold. Go back and
   find a better signal rather than splitting the difference.
3. **Place the threshold in the gap**, not at the edge of either population.
4. **Confirm no fixture sits near it.** If one does, the threshold is load
   bearing for that fixture specifically, which is the failure mode this whole
   practice exists to prevent.
5. **Record both populations in the comment**, so the next person can see the
   margin without re-deriving it.

**The worked example.** `MIN_ACTION_MEDIAN_LENGTH` and
`MIN_ACTION_MASS_SHARE`, from the action-margin ranking:

| | median line length | mass share |
|---|---|---|
| action peak, all 51 fixtures | 25 – 60 | 0.32 – 1.00 |
| the phantom column that caused the bug | 4 | 0.024 |
| **threshold** | **15** | **0.10** |

Two clean gaps, thresholds in the middle of both, nothing within 60% of either.
The constants could move a long way in either direction without changing a
single result — which is what it means for a threshold to be derived rather
than fitted.

The counter-example is on the record too: `COLUMN_GAP_RATIO` was once lowered
from 6 to 4 to accommodate one badly-positioned fixture, and took corpus
boundary precision from 1.000 to 0.965. Nothing had been profiled. That is the
same error as editing `expected/` to make a test pass, one level up — and it is
why **never change a global tuning constant to accommodate a fixture; fix the
fixture** is a standing rule.

### ONE SIGNAL, TWO FACTS — THE THIRD IN A WEEK, SO IT IS A PATTERN NOW

Three separate mechanisms, found in seven days, all the same shape:

| signal | fact A | fact B | which one was driving |
|---|---|---|---|
| `mood_tag` null | the model DECLINED a mood | nothing has been analysed | the wrong one, until 0008 split them |
| `staleParser` | the scene's TEXT changed | an older PARSER made it | provenance, alarming as if content |
| the parser-version hash | the parser BEHAVES differently | the corpus GAINED a fixture | behaviour, and the remedy was version-bump |

The third one nearly did real damage. The hash was taken over
`readdirSync(SCRIPTS)`, so adding `pdf-a4-long-scenes` moved it — and the
failure message, correctly written for the only cause it knew about, said to
bump `PARSER_VERSION`. That version drives every stored analysis's staleness
check. Following the instruction would have marked **196 analysed scenes stale
for a corpus addition** — one commit after fixing exactly that class of false
staleness in `staleParser`.

**What makes this family hard to see: both facts are TRUE.** The hash really
did change. The parser version really was older. `mood_tag` really was null.
Nothing is wrong at the point of measurement, so nothing looks wrong — the
error is entirely in what the reader is entitled to conclude, and the reader is
usually a `if (flag)` a hundred lines away.

**And the fix is always the same, and it is never a better message.** Twice now
the first instinct was to describe the ambiguity more carefully — a comment
naming the third case, a warning that says "may have". That leaves one value
doing two jobs and adds a sentence somebody has to read at the right moment.
Give each fact its own signal:

- `mood_declined` beside `mood_tag`, in 0008.
- `describingChangedScenes` beside `olderParser`.
- `parser-baseline.json` holding the set, asserted separately from the hash
  over it — so adding a fixture fails a check that says *edit the baseline*,
  and can no longer reach the one that says *bump the version*.

**Where to look for the fourth.** Any boolean whose name is a conclusion rather
than an observation — `stale`, `invalid`, `unstable`, `dirty` — is a candidate,
because a conclusion is what you get by collapsing an observation with a reason
for caring about it. `unstable` on a costume is the next one to check.

#### THE PREDICTION, TESTED — AND MOSTLY WRONG

That paragraph was written as a prediction with a named target, so it got
checked rather than filed. **Both named candidates were already in the right
shape**, which is the more useful result:

- **`unstable` is not a boolean.** It is `{ draws, refusedDraws } | null` —
  "refused 1 of 3", the observation, with the conclusion left to the reader.
- **`contingent` is a boolean, and its evidence sits beside it**: `support` and
  `draws`, documented as *"'named in 2 of 5' is something a director can act on,
  where a bare 'conditional' flag is a verdict they have to take on trust."*
  It is also derived from the item text rather than asked of the model, so it
  means the same thing on every row.

The heuristic — *look at conclusion-named booleans* — found one real hit, and
not by its name:

- **`stalePrompt`**, the direct sibling of `staleParser`, in the same object,
  fixed one commit earlier and **left behind**. Renamed `olderPrompt`.

Two things worth keeping. First, **the codebase had already internalised the
rule in the costume path** — evidence beside conclusion, twice, before anyone
wrote it down here. A prediction that a codebase is wrong is worth testing
precisely because it is often wrong.

Second, and less comfortable: the one real hit was **an instance of the class
in the very commit that named the class**. The §4 rule about sweeping for a
class in the same commit was written and then not applied to the change it was
written about. That is not an argument against the rule. It is the strongest
available argument for it.

### STALENESS WAS TWO FACTS IN ONE FLAG, AND THE WRONG ONE WAS ALARMING

`staleParser = parserVersions.some(v => v !== PARSER_VERSION)`, and it drove a
banner reading *"Boundaries may have moved."* Two unrelated facts, folded:

| | what it is | what it means |
|---|---|---|
| the scene's TEXT changed | content, from `input_hash` | re-analyse, and it costs money to ignore |
| an older PARSER made it | provenance, from the version | nothing, on its own |

**Only the second was being measured, and only the second was alarming.**

The 0.4.0 → 0.5.0 bump changed the eighths denominator and moved no boundary at
all — the re-parse preview matched 84/84 and 112/112 **by fingerprint**, which
is `sha256(slug + body)`. Every analysis on both scripts flagged stale anyway.
Acting on that banner would have meant re-paying for **196 scenes** to receive
identical text.

And the compounding cost is worse than the false alarm: **a warning that fires
on every parser release is one nobody reads by the third one** — including the
release where boundaries genuinely did move, which is the only time it was ever
worth printing.

This is MOOD_NONE in a new place. Two states worth telling apart, stored as one
value, and the fold invisible because the single value is *true* in both.

**The fix needed no schema change**, which is the part worth remembering: the
content fact was already on the row. `scene_analyses.input_hash` is
`sha256(scene body)`, written at analysis time, so comparing it against the
current breakdown's body is an exact answer rather than a proxy for one. The
flag was version-based because the version was the thing in front of whoever
wrote it, not because the better fact was unavailable.

Now: `describingChangedScenes` is a COUNT and drives the banner —
*"3 of 84 analyses describe a scene whose text has since changed"* is a sentence
somebody can act on and price. `olderParser` stays, quietly, answering "what
made this" without claiming anything follows from it.

**A third state is deliberately not folded in either.** An analysis whose key
names no scene in the breakdown is ORPHANED, not outdated — re-analysing cannot
fix it, and counting it here would inflate a number whose whole purpose is to
say what re-analysis would cost. It is reported where it belongs, in the
re-parse preview's `analysesLosingTheirScene`.

### A CONVENTION IS A THRESHOLD SOMEBODY ELSE CHOSE, AND IT STILL NEEDS DERIVING

`LINES_PER_PAGE = 55` — the US Letter / Courier 12 convention, and a real one.
Its own comment named the limit exactly and prescribed the fix:

> KNOWN LIMIT: 55 is the US Letter / Courier 12 convention. A document set to a
> different page or type size is measured against the wrong page here. Fix that
> by deriving it from page height and leading when the format supplies both,
> NOT by going back to measuring the content.

**The comment was right, the fix was correct, and it sat unbuilt because
nothing could see the difference.** Of eighteen PDF fixtures, sixteen are 792pt
at 12pt leading and derive to *exactly 55*. The corpus could not distinguish the
convention from the derivation because the corpus is entirely the case where
they agree.

The first real script was A4 — **843pt at 17.2pt leading, forty-two lines to a
page.** Every scene was measured against a page a third larger than the one it
was printed on:

| | before | after | physical |
|---|---:|---:|---:|
| eighths | 717 | **939** | |
| pages of length | 89 5/8 | **117 3/8** | 124 |
| share of the paper | 72.3% | **94.7%** | |

The second script, US Letter at 12pt, moved by **zero** — 621 eighths either
side. That is the control, and it is what makes the first column a fix rather
than a different arbitrary answer.

**Three things this is really about.**

1. **A convention is a derived threshold with the derivation thrown away.** 55
   is not a magic number; it is `(792 − 144) / 12 + 1`, computed once for one
   paper size and then frozen as a constant. §9's rule says thresholds are
   derived, never chosen — and a borrowed threshold reads as neither. It looks
   like received wisdom, so nobody re-derives it, and it stops being true the
   moment the paper changes.

2. **The error was systematic and one-directional — always short.** Eighths
   drive the shooting schedule, so every schedule built on this script would
   have been 23.6% short. Nothing shipped wrong here only because no pace was
   set and shoot time correctly answered CANNOT ESTIMATE. That is luck, not
   design.

3. **Corpus green through this change is not evidence the change is right.**
   THREE of fifty-five expectation files assert a per-scene eighths figure; the
   other fifty-two record `null` for every scene. All three are 792pt/12pt, all
   three derive to 55, and none of them could have moved. **Eighths — the one
   number a schedule is built from — have three fixtures behind them.** That is
   the `corpus:mutate` finding arriving from the other direction: a mechanism
   whose change breaks nothing is a mechanism nothing is checking, and
   `test/lines-per-page.test.ts` exists because the corpus cannot do this job
   yet. **Correction to an earlier draft of this entry:** those fifty-two files
   do not record `null`, they OMIT the field, which is the runner's documented
   policy — "populate ONLY where pagination is genuinely determinable from the
   fixture; a hand-guessed eighths value is worse than no coverage". Omission
   is a deliberate refusal to certify arithmetic nobody checked. The coverage
   gap is real either way; the mechanism is a policy working as intended, not
   sloppiness, and those need different fixes.

### RECONSTRUCTING AN INPUT FROM A ROUNDED OUTPUT MEASURES THE ROUNDING

The pre-change corpus probe predicted **two** fixtures would move. **Four** did.

It recovered each scene's occupied line count by inverting the stored figure —
`occupied = eighths / 8 * 55` — and re-divided by the derived page. But
`eighths` is already `Math.round(occupied / 55 * 8)`, so the inversion returns a
value quantised to 6.875-line steps, not the original. Re-rounding that through
a different denominator lands on a different answer from re-rounding the true
input, and the error is largest exactly where the numbers are small — which is
most of the corpus.

**An inverted output is not the input. It is the output with a story attached.**
The probe was measuring its own rounding and reporting it as the parser's
behaviour.

It did not matter here: the gate the probe fed was "does any `expected/` file
need editing", the answer was no by a different route — three files assert
eighths and all three are 792pt/12pt — and running the real thing afterwards
gave the true four. But the number in the report was wrong, and the reason it
was wrong is structural rather than a slip.

**So: when the real computation is available, run it. A reconstruction is for
when it is not**, and it needs saying which one produced the figure. That is
the same rule as every-number-comes-from-a-command, one level down — the
command ran, and it computed the wrong quantity.

**What the derivation refuses to do.** Both inputs are properties of the paper
and the type, never of how much was written — the line the old comment drew,
which still holds, because measuring content is what produced the original
eighths bug. The one assumption is the one-inch margin, checked against the
script that exposed this: implied margins of 0.95in and 1.01in, and the
derivation lands on 42, the same number as the observed fullest page, arrived at
without looking at a single line of content. Missing inputs or an absurd result
fall back to 55 rather than guessing.

### When an estimator is wrong, compute the IMPLIED PHYSICAL QUANTITY first

Before touching any constant, divide the measurement by the model and ask
whether the result is physically possible. **An error invites tuning; an
impossible implied value tells you a TERM IS MISSING.** Twice now the second
reading was correct and the first would have buried the bug inside a constant.

| | implied value | plausible range | what was actually wrong |
|---|---|---|---|
| token estimator under by 26% | **2.946 chars/token** | ~4 for English | the 2,123-char `json_schema`, sent every call, counted by nothing |
| an eval run scoring 0.125 | **~94 tokens/scene** | ~470 measured | 49 rate limits returning empty, scored as schema failures |

Neither constant needed adjusting. Lowering chars/token until the error closed
would have hidden a missing term, made the constant wrong for every other
purpose it serves, and broken again the moment the schema changed size.

The check is cheap and mechanical: take the quantity the constant is *about* —
characters per token, tokens per scene, lines per page — compute it from the
measurement, and compare it against what that quantity can physically be. A
number outside the possible range is not a calibration problem.

### Batch size is a CORRECTNESS parameter, not a cost knob

It was treated as a cost knob for the whole build. It is not.

| | batch 8 | batch 1 |
|---|---|---|
| briefs describing ANOTHER scene by ref | **7 of 112** | **0** |
| fields echoing the prompt's own example | 6 | **0** |
| content-valid (20-scene controlled set) | — | **20 / 20** |

At batch 8 a brief for a city loft read *"In s0: Vesna in bed… In s1-s7:
various urban/cab scenes"* — it described its call's neighbours. At batch 1 the
same scene produced a brief about Vesna, in that loft.

**The cost of the correct setting is ~$0.007 per feature film.** Two things
make that smaller than it looks, and both are worth stating because the
intuition is wrong:

- **Per-scene cost barely doubles rather than multiplying by eight**, because
  prompt caching absorbs the repeated system prompt. The 112-scene script went
  $0.0063 → $0.0135.
- **Wall clock is a CONCURRENCY question, not a property of the choice.**
  Batch 1 is embarrassingly parallel; 188s serial is an artefact of not having
  parallelised it yet, not a cost of correctness.

The guard is structural rather than documentary: content validity is a GATE in
the batch runner, so raising batch size later reintroduces contamination and
the gate catches it on the next run. A written decision would need somebody to
read it.

### Examples in a prompt are COPIED, not generalised — so detect the echo

Measured twice, both times after paying for a run:

| example added | what the model did |
|---|---|
| v4b's three positive character examples | produced characters rather than recognising them — FEWER hits than the variant without them, and 2.0 inventions per run |
| the setting example `Indoor War Room` | emitted verbatim as the answer for a city loft apartment, 6 of 112 rows across fields |

**The actionable half: before adding an example to a prompt, add a validator
rule that detects it being echoed.** `PROMPT_EXAMPLE_STRINGS` in
`content-validity.ts` exists for this and must grow whenever an example does.
An example is a string in the input; assuming the model will abstract from it
rather than copy it is a hypothesis, and it is cheap to test and expensive to
assume.

### Before reporting that A differs from B, measure A against ITSELF

**If the same-configuration control wobbles as much as the comparison, the
instrument cannot answer the question and the difference is not a finding.**

Worked case. Delta extractions were compared at batch size 8 against batch size
1, to test whether batching changes answers:

| comparison | scenes that differed |
|---|---|
| batch 8 vs batch 1 | **2 of 14** |
| batch 8 vs batch 8 — the CONTROL | **3 of 14** |

The control wobbles MORE than the comparison. The model is non-deterministic at
temperature 0 (which it will not accept below 1 in any case), so a single
cross-configuration run cannot distinguish "batching changes answers" from
"this model is noisy".

**The conclusion recorded is deliberately unsatisfying: batching is NOT a
correctness bug on this evidence, and NOT proven clean either.** The experiment
lacks the power to distinguish. It must not be read later as "batching was
checked" — that would convert an absence of evidence into evidence of absence,
which is the failure this whole file is about. Answering it properly needs
repeated runs of both configurations, sized against the measured wobble.

The control costs exactly one extra run. It is the cheapest thing in this
document.

**A constant is only valid for the corpus composition it was derived from, and
calibrating against the wrong mix yields a wrong constant rather than a weaker
one.** Deriving `CHARS_PER_TOKEN` for the LLM cost estimator from one recorded
run gave **3.274** against the 57 committed eval scenes and **4.105** against
the full 82 — a 20% spread from identical data, because the recorded run
included the real cohort and those scenes are the longest in the set. Neither
number is noisier than the other; they answer different questions, and only the
one matching the recorded run's composition answers the right one. Step 1 above
says profile across *every* fixture for exactly this reason — a population is a
mix as well as a size, and a threshold derived from a subset is a threshold for
that subset.

The same principle governs the LLM schema's banned-construct list — judge a
proposed exception by which way it moves the contract, not by whether the
keyword is on a list. That belongs with the schema it governs and lives in
`architecture.md` §4.3.

### UNKNOWN IS NEVER ZERO — including when the zero is arithmetically correct

The rule already covers an unknown model's cost, an unset rate card and an
estimate presented as a measurement. This is the instance where the zero is not
a placeholder or a default but a genuine sum, which is what made it survive.

**A costume with no garments cost zero.** Not by omission — the arithmetic ran:
no garment lines, subtotal 0, buffer 0, total 0. It then sat inside the wardrobe
total contributing nothing, and the total read as covering it.

The failure that exposed it: **splitting a costume left both halves undescribed,
both costing zero, and the total unchanged** — so the screen said the split was
free when what actually happened is that two costumes stopped being described.

> A number that is arithmetically correct can still be an answer to the wrong
> question. Zero is the right sum of no line items and the wrong description of
> a costume nobody has costed.

The fix is a state, not a value: a costume with no garments is `not_costed` with
a reason, the total says how many it covers, and every surface showing the total
shows the shortfall beside it.

**Two adjacent defects fell out of the same walk-through**, both invisible to
every test and every metric:

- **Identity that ignores extent.** A costume's key was `character + first
  scene`. Splitting a span left the first half's key unchanged, so it silently
  inherited the parent's outfit — seven garments derived from four scenes, now
  describing one. The key is now `character + hash(scenes covered)`: change the
  extent and it is a different costume, which is the rule a merged scene has
  followed all along.
- **A fallback to a unit that had been abandoned.** With no look, costing fell
  back to the per-scene garment union — the exact unit this feature abandoned
  after it produced an eighteen-item "outfit". It is not a weaker answer to the
  same question, it is an answer to a different one, and costing on it produced
  a number with no defensible meaning for any costume nobody had described.

**Known cost of the identity fix, stated rather than discovered later:** merging
two scenes changes the extent of every costume spanning them, so those costumes
lose their outfits and become `not_costed`. One merge un-described two costumes
on the real script. That is over-invalidation in the safe direction — it
under-claims and says so — and it is the price of never silently over-claiming.

**All three were found by opening the thing and reading what it said**, not by a
failing test. None of them failed anything: the suites were green, the totals
summed, the allocations reconciled, and every figure was wrong in a way only
prose could catch.

### An intermittent that erases its own evidence can only be re-encountered

The e2e suite has a real intermittent: `scene-count` never appears within 60s
after an upload. Seen **twice in one CI run** (2026-08-18, `a1b97fc`, run 27)
and **once in seven consecutive local runs** afterwards. It is not fixed. What
is fixed is the ability to look at it.

**How the evidence was lost.** The failure was reproduced locally, and the next
two runs — both passing — cleared `test-results` before the trace was read.
Playwright wipes that directory at the start of every run by default, which is
correct for a deterministic suite and exactly wrong for this one: the runs most
likely to follow a rare failure are passing runs, so the default guarantees the
evidence is destroyed by the thing that proves it was rare.

`preserveOutput: 'failures-only'` now keeps failures across runs, with a
screenshot and a video alongside the trace.

**And retries stay at zero.** A retry would turn the second attempt green and
label the test "flaky", which is the same wrong-green this repo has already been
burned by — a masked failure is indistinguishable from no failure, and the
label makes it somebody's else's problem forever.

**The rule, generally:**

> For a failure you cannot reproduce on demand, the first fix is not a
> hypothesis about the cause. It is making the next occurrence legible. Until
> then every encounter costs the same and teaches nothing.

**What is known so far**, recorded so the next occurrence adds to it rather
than starting over:

- Symptom: `getByTestId('scene-count')` never becomes visible after `upload()`;
  60s timeout. The upload itself does not error.
- Both CI failures were the same symptom in different tests, and other tests
  uploading the same fixture in the same run passed.
- It survived the fix that took a scene-load from five breakdown computations
  to three, so request fan-out is at most a contributing factor and not the
  cause.
- There is an older, unexplained `@costume/api` intermittent from the same
  suite lineage. Whether they are one fault is unknown; nobody has had two
  captured traces to compare.

### CHECK WHETHER THE WINDOW CAN CONTAIN THE ANSWER

Third instance of one family on this feature, so it is the family that matters
rather than any of the three.

**The instance.** A change detector was run *within* each derived span: here are
this character's scenes, where does the costume change? By construction it
cannot report a boundary at position 1 — position 1 is where the span starts.
And the 26-scene span's only wardrobe evidence is in its FIRST scene,
`INT. BEDROOM -- LATER`. The detector was asked to find the misplaced boundary
inside a window whose edge WAS the misplaced boundary. It correctly reported no
change, three times, and the correct answer was outside the frame.

**The family, all three from this one feature:**

| asked | unit of the question | unit of the answer |
|---|---|---|
| garments per scene | a scene | a LOOK spanning scenes |
| the delta — who is present and not in the roster | a set subtraction | a full list the model can produce |
| change within a span | inside the span | the span's own edges |

Each looked like a reasonable question. Each framed the question in a unit the
answer could not be expressed in, and each produced a confident, well-formed,
useless result rather than an error.

**The check, before running anything:**

> Take the answer you are hoping for and ask whether it is REPRESENTABLE in the
> shape you are asking for. If the best possible answer cannot be said in the
> reply, the question is wrong and no amount of prompt work will fix it.

Cheap to apply and it would have caught all three: an outfit spanning 26 scenes
cannot be expressed as an answer about scene 4; a full roster cannot be
expressed as a subtraction the model performs; a boundary at the edge of a
window cannot be expressed as a position inside it.

**The fix is always the same shape — widen or change the unit, never tune the
prompt.** Ask for the look per span, ask for the whole list and subtract in
code, ask for changes across the character's ENTIRE appearance sequence and let
the spans fall out of the answer.

### A model that cannot take temperature 0 needs N runs before a result counts

`gpt-5-nano` rejects `temperature: 0` — the parameter is not supported and the
sampling temperature is fixed at 1. That is recorded in the adapter, and its
consequence was not.

The span-split detector returned **1 split, then 0, then 0** on byte-identical
input. The first run was read as a result. It was a sample.

> On this model, a detector's output is a draw, not a measurement. Run it N
> times and report the distribution — a single run is evidence of nothing, and
> a single run that agrees with your hypothesis is worse than nothing.

This compounds with everything else in this section: a rule whose firing rate
you are measuring, a comparison between two prompt versions, an A/B on a
threshold — all of them need the repeat count stated alongside the number.
`gpt-4.1-nano` accepts `temperature: 0` and is the option when LESS variance is
worth more than the cost. **Less, not none** — it was run here at temperature 0
on identical inputs minutes apart and differed on every metric. See the
correction under the 26.4% entry below; do not read this paragraph as a
reproducibility guarantee, because that is exactly how it would be read.

**Second instance, and it was on a panel: A REFUSAL IS ALSO A DRAW.** Four
costume looks out of 35 were refused by the content validator and shown as
`4 not costed`. Re-asked — same prompt, same span, same model, no code
change — **all four came back compliant**. The panel had been reporting a
sampling outcome as a property of the material.

The check that separates the two explanations is worth copying, because "the
model answered differently" and "the rule changed underneath us" produce the
same screen:

> Run the CURRENT validator over the SUPERSEDED answers. If it still refuses
> them, the ANSWER changed. If it accepts them, the RULE changed and the
> refusals were never real.

Run here, it was four of five still refused — the answers changed — and the
fifth accepted, which is the parenthetical-stripping fix in the entry above,
visible as its own artefact. Both facts came out of one query.

The consequence for the UI is that a refusal count is not a stable number to
put in front of a director. `Re-ask` is the cheapest response to one — four
calls, $0.0005 — and it is a better first move than reading the screenplay.

### THE GRAND TOTAL'S SPREAD IS 26%, AND THAT DECIDES HOW IT CAN BE SHOWN

The entry above measured the instrument on four spans. This measures it on the
whole thing. **Three complete look runs, same script, same prompt, same model,
nothing changed between them:**

| run | grand total | costumes costed | refused | garments |
|---|---|---|---|---|
| 1 | ₹8,59,625 | 28 | 7 | 175 |
| 2 | ₹10,25,570 | 34 | 1 | 196 |
| 3 | ₹7,90,050 | 31 | 4 | 165 |

`(max − min) / mean = 26.4%`. **34 of the 35 costumes produced a different
figure between runs**, and individual spans moved by more than the whole
budget's spread — one went ₹6,670 → ₹53,360 → ₹6,670, an eightfold swing on
byte-identical input.

**What produces it.** Not one thing, which is why it is this large. Item COUNT
varies (165–196 garments), each item is priced by a `complexity` the model also
draws, and a refusal takes a whole costume to zero. The three compound: a
refused span is a 100% error on that line, and there were between one and seven
of them.

**What it means for the product, stated plainly:**

> A single run is not a number we can print. If a producer runs this twice they
> get two answers a quarter apart, and no caveat rescues that — a caveat
> explains a number, it does not make one reproducible.

So the honest presentations are, in order of preference:

1. **N draws and a stated range.** "₹7.9L–₹10.3L across 3 runs" is true, and it
   is the kind of thing a producer already understands from a quote.
2. **Never a single figure to four significant digits.** `₹8,19,490` claims a
   precision of one rupee on a quantity that moves by two lakh. Round to what
   the measurement supports and the number stops overclaiming for free.

**AND NOT `temperature: 0`. IT IS NOT A FIX AND IT WAS ALREADY TESTED HERE.**

The obvious move from the entry above is "use a model that accepts
`temperature: 0`", and `gpt-4.1-nano` does. **It was run on this project at
temperature 0, on identical inputs, minutes apart, and it differed on every
metric.** Temperature 0 selects the highest-probability token at each step; it
does not make a distributed floating-point pipeline deterministic, and batching,
kernel selection and hardware scheduling all vary underneath it.

> `temperature: 0` is a VARIANCE REDUCTION to be measured like any other. It is
> never a reproducibility guarantee, and a design that assumes it is has an
> unmeasured instrument at its centre with a label saying the opposite.

Written down here rather than in the adapter because the adapter is not where
somebody reaches for it. The failure mode is a future decision — "switch models
and the spread problem goes away" — made without re-measuring, and it would be
made in exactly this document.

If it is tried, the bar is the same as everything else in this section: N runs,
report the spread, compare it against the 26.4% above. A smaller spread is a
result worth having. A claim of no spread is not a result at all.

**The general shape, because it is not about money.** Every number this system
derives from a model is a draw, and a number's SPREAD has to be measured before
its VALUE is presented. A single run tells you the instrument produced an
answer; it does not tell you the answer is a property of the input. Measuring
spread costs N times one run — here, three runs of the whole script for
$0.0141 — and it is the cheapest thing in this document relative to what it
prevents.

The refusal count is a component of this and the entry above deals with it.
The other components — item count and complexity drift — are unaddressed and
should not be assumed smaller.

### A POLICY BAKED INTO A DETECTOR STOPS IT DETECTING

Two instances now, in unrelated parts of the system, so it is a pattern rather
than an anecdote.

**Instance 1 — v3's presence prompt.** The instruction *"INVENTING IS WORSE THAN
DECLINING"* was correct as a statement about consequences. Put inside the
extraction prompt, it suppressed delta extraction to near-silence: the model
stopped reporting non-speaking presence at all rather than reporting it and
being wrong. Recall collapsed and the cause looked like model weakness.

**Instance 2 — the span-split call.** Its rule 4 read *"if you are unsure, say
one outfit"*, justified by the asymmetry that a wrong split invents a costume
the production does not have while a missed split leaves one a director can
add. Given that instruction the model answered ONE OUTFIT **16 times out of
16** — including on a span whose own look-call note says the character
*"transition[s] to sleepwear as the scenes progress"*. The detector could see
the change and had been told not to say so.

**In both cases the asymmetry was RIGHT and in the WRONG PLACE.**

> A prior belongs downstream, where evidence becomes action — not upstream,
> where it decides what may be seen. Baked into the detector it does not make
> the system cautious; it makes the system blind, and then the caution is
> indistinguishable from an absence of evidence.

**The fix has the same shape both times, and it is the shape of everything else
here:** detect neutrally, then apply the policy at the point of consequence. A
detected costume change becomes a SUGGESTION a human confirms; nothing in the
costing moves until they do. That is the parser proposing and a person
disposing, one layer along.

**How to spot it before it costs a run.** Read the prompt and ask: *does any
sentence here tell the model what to conclude, rather than what to look at?* An
instruction naming an outcome — decline, one outfit, prefer fewer — is a policy.
An instruction naming evidence — "quote the words that told you" — is not.

#### Corollary: trust what LEAKS OUT of a task over what comes back from asking

From the same run, and it is the more useful half.

| | confidence | was it right |
|---|---|---|
| split call, asked directly "is this one outfit?" | **0.55 – 0.62** | **no** — missed every change |
| look call, asked to describe the outfit | **0.18 – 0.48** | **yes** — and its free-text note named the change |

The confident answer came from the question carrying a prior. The unconfident
one came from a task with no opinion about the outcome, and the evidence fell
out of it as a side effect — an aside in a `notes` field nobody had asked to
read.

> When a prompt carries a prior, a by-product of a neutral task is better
> evidence than a direct answer to a loaded question.

Practically: mine the outputs you already have before adding a call. The
sleepwear transition was sitting in a stored `notes` column through two runs and
one wrong conclusion, at a cost of zero.

### A SELF-REPORTED CONFIDENCE IS NOT A MEASUREMENT — REPLACE IT WITH AGREEMENT

Three separate times in this project a number called "confidence" has turned
out not to measure what its name promised:

| where | what it actually measured |
|---|---|
| the split detector's score | how well the answer fitted the window it was given, not whether a change occurred |
| the mood confidence | the mood — and it was read, by me, as being about the costume brief printed beside it |
| the look's `confidence` | whatever the model felt about its own output, on a scale nobody calibrated |

Every one is the same shape. **A model asked to score itself is the instrument
reporting on its own accuracy, which is the one thing an instrument cannot do.**
The number is well-formed, it varies plausibly between 0 and 1, and nothing
about it announces that it is not evidence.

**The replacement is a count of something we did.** Ask N times and record what
the answers had in common:

- a garment named in 5 of 5 draws and one named in 1 of 5 are different objects,
  and the difference is arithmetic rather than assertion
- `agreement` = the mean support ratio over a costume's garments — 1.0 means
  every draw described the same outfit, 0.2 with five draws means almost nothing
  was named twice
- it cannot flatter itself, because the model is never asked about it

**The three uses this buys, in ascending order of value:**

1. **A range.** The cheap one. Cost each draw whole and report low–high.
2. **Committed versus contingent.** A garment with minority support is a maybe
   the model produced on one occasion, and it leaves the committed total for the
   same reason an explicit `if worn` does.
3. **The modal tier.** `complexity` is drawn too, and the rate card spreads 3x
   across tiers — so a single draw lets the model set a PRICE through a
   classification, silently. Taking the mode removes that for no extra calls.

The third is the one worth noticing: it costs nothing beyond draws already
taken, and without it the largest single lever on the number is a field nobody
was watching.

**The general rule.** When a model reports a confidence, treat it as free text.
If a number has to carry weight, compute it from repeated calls — and if the
budget will not stretch to repeats, show no confidence at all rather than one
that cannot be checked.

### MEASURED: AGREEMENT BUYS 26.4% -> 17.2%, AND THE INSTRUMENT IS PARTLY BROKEN

Three complete FIVE-DRAW runs, same script, same prompt, same model, $0.0675:

| run | committed core | costed | committed garments | contingent | in-run range |
|---|---|---|---|---|---|
| 1 | ₹4,84,725 | 30 | 105 | 352 (₹17,22,240) | ₹9,66,115–₹11,06,760 |
| 2 | ₹5,78,910 | 31 | 123 | 357 (₹17,12,350) | ₹9,59,215–₹12,18,310 |
| 3 | ₹5,79,140 | 31 | 117 | 355 (₹16,91,305) | ₹9,34,030–₹11,34,935 |

**Committed-core spread 17.2%**, against 26.4% for a single draw. Real, and not
enough — a producer running it twice still gets answers a sixth apart.

**The unexpected result is which figure is STABLE.** The contingent union moved
1.8% across the three runs while the committed core moved 17.2%. The SET of
garments the model might name is reproducible; which members of it clear a
majority on any given run is not. That is the opposite of the assumption the
majority rule was built on.

**And the majority rule is measuring the wrong thing.** 65% of distinct garments
were named in exactly 1 of 5 draws. Nothing in a wardrobe behaves that way — it
is the firing-rate tell again, and the cause is the KEY:

```
"Trousers in a neutral tone (slacks)"      -> tone      vs  "trousers" -> trousers
"Jacket or blazer in a dark, classic cut"  -> cut       vs  "suit jacket" -> jacket
"Watch or minimal jewelry"                 -> jewelry   vs  "Watch (discreet)" -> watch
```

`garmentKey` takes the last word. That is right for `wool overcoat` and wrong
for every descriptive phrase, so **the support count has partly been measuring
whether two draws ended their sentence the same way** — the third instance of
the description-variance pattern in this document.

**How much of it is the key was measured, not guessed.** Re-aggregating the
stored draws under a candidate key (first vocabulary word, substring-matched, so
`necktie` and `tie` land together):

| | distinct | named once | committed | median agreement |
|---|---|---|---|---|
| shipped, last word | 517 | 335 (64.8%) | 23.4% | 0.38 |
| candidate | 412 | 212 (51.5%) | 33.0% | 0.45 |

So roughly **a third of the singletons were our key and two thirds are the
model**. Fixing the key is worth doing and does not rescue the approach: even
with it, half of every outfit is named once in five draws.

**What that means, stated plainly.** The model does not agree with itself about
what a character wears. It agrees on about a third of an outfit. Agreement
cannot stabilise a total when there is not much agreement to harvest, and no
threshold tuning changes that — the same conclusion as `garment_shift`, reached
the same way, and for the same underlying reason.

**Do not read the 17.2% as the floor for this approach.** It is a measurement
taken with an instrument shown, in the same breath, to be miscounting. The
honest statement is: a five-draw committed core moves 17.2% with a key that is
partly wrong, and nobody has yet measured what it moves with a key that is
right.

### RE-MEASURED AFTER THE KEY SPLIT: 8.9%, AND HALF AN OUTFIT

The 17.2% above was taken with an instrument that was miscounting. One function
served both the validator's duplicate check and the aggregator's support count,
and those questions have **opposite error tolerances** — a false merge refuses
paid-for work in one and invents disagreement in the other. Held together, the
strict rule won.

Split into `garmentKey` (unchanged, strict) and `aggregationKey` (first
alternative, then the LAST garment noun in it, then synonyms folded). Three more
five-draw runs, $0.0669:

| | old key | split key |
|---|---|---|
| committed-core spread | 17.2% | **8.9%** |
| committed core | ₹4.85L / ₹5.79L / ₹5.79L | ₹7.14L / ₹6.54L / ₹6.56L |
| costumes costed | 30 / 31 / 31 | 34 / 33 / 33 |
| named once in five | 65.3% | **49.3%** |
| median agreement | 0.38 | **0.50** |
| contingent, as a multiple of the core | 3.1x | 1.8x |

**The spread test passes and the reliability test does not, and both are true
for the same reason.** The committed core is stable BECAUSE it discards the
disputed half. Only garments three of five draws agree on reach it —
**4.2 garments per costume, out of 12.2 the model names across the five draws.**
An outfit head to foot with accessories is about eight.

> The committed core is a stable estimate of roughly half a costume. That is not
> the same thing as a stable estimate of the wardrobe, and the difference is
> invisible in the spread figure — which is exactly why the spread figure must
> never be quoted on its own.

**The inversion also reversed.** Under the old key the contingent union was the
stable figure (1.8%) and the core moved 17.2%. Under the split key the core
moves 8.9% and the union moves 15.4%. That is what should happen — the union was
stable before because it was absorbing nearly everything, so its membership
barely changed. A quantity that is stable because it contains all the noise is
not a stable measurement, and it looked like one for a whole round of analysis.

**And a caution against reading 8.9% as the answer.** Three runs give a spread,
not a confidence interval; the true spread could be wider and three draws cannot
say by how much. What the number does support is a decision about which product
this is, which is what it was taken for.

### STABILITY IS NOT ACCURACY

The strongest thing this feature taught, and it was learned by getting it wrong
in both directions inside one week.

> A quantity can be reproducible because it ABSORBS everything disputed, or
> because it DISCARDS everything disputed. Neither makes it accurate.

Both happened here, on the same script, in opposite directions:

| | spread across 3 runs | why it was stable |
|---|---|---|
| the contingent union | **1.8%** | it contained all the noise — every garment any draw named, so its membership barely moved |
| the committed core | **8.9%** | it excluded all the noise — only garments a majority agreed on, so the disputed half never entered |

Neither is an accurate wardrobe. The union is about 1.5 outfits per costume; the
core is about half of one. **A round of analysis was spent treating the union's
1.8% as a finding** — "the set of garments the model might name is reproducible"
— when the correct reading was that a bucket wide enough to catch everything
does not move when the contents shuffle.

**Reproducibility is a necessary property of a measurement and never a
sufficient one.** The question a spread figure answers is "would I get this
number again". It is silent on "is this number the thing I wanted", and the two
get conflated precisely when the spread comes back reassuring.

The diagnostic that separates them is COVERAGE, and it has to be quoted
alongside: the core is stable at 8.9% and covers **4.2 garments of the ~8 in an
outfit**. Stability without coverage is a claim about the instrument dressed as
a claim about the world.

**AND THREE RUNS ARE NOT A CONFIDENCE INTERVAL.** Every spread in this document
is `(max − min) / mean` over three samples. That is a lower bound on the
dispersion and nothing more — three draws cannot say how much wider the true
spread is, and the smallest of them is the most likely to be an underestimate.
Quote them as "moved by at least X% across three runs", never as "±X%". The
figures were taken to choose between designs, which they can support; they
cannot support a tolerance printed next to money.

### THE MONEY LEFT THE MODEL: STRUCTURE x RATES, AND THE TOTAL IS IDENTICAL

The conclusion of everything above. The committed core is stable to 8.9% and
covers 4.2 garments of the ~8 in an outfit, so costing from it understates the
wardrobe by about half — **always, in one direction**. A systematic error is
worse than a noisy one: it does not average out across a production and nothing
on the screen announces it.

So the total is no longer derived from the itemisation at all.

| | source | property |
|---|---|---|
| how many costumes, for whom, worn in which scenes | the parser | exact |
| which characters are principal | the production, once | entered |
| cost per costume by tier | the production | theirs |
| the itemisation | the model | **description only** |

**THE TIER COMES FROM THE CAST, NOT FROM THE COSTUME.** Production cost attaches
to a character's standing: a lead's sixth costume, worn in two scenes, still gets
the fittings, the duplicates and the continuity discipline of a lead's costume.
Tiering on the costume's own extent inverts that — it would make a lead's brief
costume incidental and a lingering background character principal. Extent varies
with the story; budget varies with the cast list.

**SCENES, NOT EIGHTHS.** Eighths measure screen time better and are NULL on an
added scene and `estimated` on some parsed ones. An estimated denominator inside
the money path is the thing this redesign exists to remove. Revisit when eighths
are measured everywhere.

**TWO BOUNDARIES ARE DERIVED AND ONE IS ASKED FOR.** Measured on the real
script, scenes per character came out as

    53, 14, 10, 9, 9, 7, 5, 4, 4, 4, 3x6, 2x3, 1x11

— one gap, between the lead and everyone else, and a smooth tail below it.
`incidental` is a real break (speaks in exactly one scene: 11 of 30 characters,
37% of the cast). A principal/supporting boundary under the lead is **not**
there to be found, so it is entered by the production rather than invented on
their behalf. Thresholds are derived, never chosen — and when a threshold is
genuinely not derivable, the honest move is to ask rather than to pick one and
document the pick.

**THE RESULT, which is the only question left:**

```
run 1  total 10,32,700  subtotal 8,98,000  buffer 1,34,700  costumes 35
run 2  total 10,32,700  subtotal 8,98,000  buffer 1,34,700  costumes 35
run 3  total 10,32,700  subtotal 8,98,000  buffer 1,34,700  costumes 35

IDENTICAL across 3 runs
```

Not 8.9%, not 1.8%. Identical, to the rupee, with no model call in the
derivation — the check runs for free and can be run on every change.

**AND EXACTLY REPRODUCIBLE IS NOT EXACTLY ACCURATE.** The figure is a count
times rates a production entered as round numbers. It is auditable and it is the
same every time; it is not correct to the rupee and the panel must not imply it
is. That is why the headline still rounds to two significant figures — for a
different reason than before, and the old justification was replaced rather than
left standing.

**What the model still does**, and it is not a demotion: the costume brief a
designer reads, the garment list with its support counts, and the worklist of
costumes the script barely describes. "Named in 5 of 5" is real information
about what a script specifies, and it is worth showing precisely because it no
longer moves a number.

### AN EXACT COUNT IS A PARSER TEST — and it found a live defect

The production summary counts locations exactly. On its first run against a
real script the alias check flagged a pair that were obviously not aliases, and
the reason turned out to be in the parser rather than in the summary.

**The defect.** A scene heading separates its segments with `' - '`, spaces on
BOTH sides. That rule is right and its reasoning is recorded where it lives:
splitting on a bare hyphen shreds hyphenated proper nouns — `NIZAMUDDIN-BASTI
CLINIC` becomes two locations that do not exist.

What it does not handle is a writer who omits a space:

```
  ... - LATER     9 scenes    timeOfDayRaw = LATER, location clean
  ... -LATER      2 scenes    LATER stays INSIDE the location
```

**The same marker, written two ways, produces two different parses — and the
nine spaced cases prove which one is right.** No guessing was needed about the
convention; the parser's own behaviour on the majority is the specification.

**What it costs.** The location string carries a continuation marker, so the
premises count is inflated; and `timeOfDayRaw` is absent on those scenes, so
the "states no time of day" figure is wrong by the same number. Both are small
here. Neither would have been noticed.

**THE REUSABLE PART.** Nothing was looking for this. There is no parser test for
"a dash with a missing space", and there would not have been one, because
nobody writes a test for an input shape they have not seen. What surfaced it was
a feature that COUNTED SOMETHING EXACTLY and then showed its working — the
alias check exists to prompt a human, and the prompt it produced was about the
parser.

> An exact count over parser output is a parser test that nobody had to write.
> A feature that reports a number AND the evidence behind it will find defects
> that no unit test was aimed at — which is an argument for showing the working
> on every derived figure, not only where a user asked for it.

**Not fixed here.** The change belongs in `packages/screenplay-parser` and the
plausible rule — split on a dash with whitespace on AT LEAST ONE side — needs
checking against the hyphenated-proper-noun case that motivated the current
rule. Proposed, not merged.

### A score that answers a different question than its name suggests

More evidence made an answer worse, and the obvious reading of that is wrong.

**The measurement.** The per-scene cap on look extraction was raised from 1200
to 3000 characters, cutting dropped text from 39,316 to 10,873. On the longest
span — one character across 26 scenes — the result went backwards:

| | cap 1200 | cap 3000 |
|---|---|---|
| confidence | 0.35 | **0.18** |
| items | 8 | **10** (the ceiling) |
| character of the items | specific | hedged — `jacket or outer layer (if worn for scenes outside)`, `scarf or headwear (if mentioned in any scene)` |

**The wrong conclusion is "more context is worse".** It is not. More context
exposed that the QUESTION was wrong. The model's own note gave it away: *"a man
in a shirt and boxer shorts, transitioning to sleepwear as the scenes
progress"*. That span contains a costume CHANGE. It was asked to describe one
outfit across scenes that hold more than one, and with thin evidence it could
answer thinly; with full evidence it could see the contradiction and had
nowhere to put it, so it padded to the cap with conditionals.

**The hazard, stated generally:**

> `confidence` was read as a description-quality score — "how well did I answer"
> — for two whole runs. It is not. It is the model's report on how well the
> QUESTION fits the material it was given. Those coincide only while the
> premise is sound, and they diverge exactly when something is wrong, which is
> the moment the number matters.

This is the denominator hazard (§4) in another costume. A rate without its
denominator and a score without its question are the same defect: a number
whose meaning is carried outside the number, in a name, and the name is wrong.

**What to do about it.** Two things, and the first is cheap:

1. **Say what a score is a score OF, at the point it is stored.** Not in a
   variable name. `confidence` here means *how well one-outfit fits these
   scenes*, and once that is written down, 0.18 across 26 scenes reads as "your
   span is wrong" rather than "the model was vague".
2. **Then use it as a CONTROL SIGNAL rather than a label.** A low score is an
   instruction to ask a different question, not a caveat to display. The fix
   that followed this entry does exactly that: low confidence triggers a second,
   closed question — *is this one outfit or more, and where does it change* —
   on three spans rather than thirty-five.

**And the discipline that nearly went wrong here.** The instinct on seeing the
regression was to revert the cap. That would have changed two things at once —
the cap and the span defect it revealed — and produced another uninterpretable
result, the same failure as the three prompt rewrites recorded above. The cap
stays at 3000 until spans are coherent; if it still hurts then, it reverts then.

### Two errors of opposite sign can make a wrong number look right

The most dangerous result this project has produced, because nothing about it
looked wrong. A wardrobe estimate of **₹7,36,575** against a ₹40,00,000 film
budget is entirely plausible — roughly 18% of wardrobe on a period-inflected
feature. It passed a sanity check. It was wrong twice.

**The sequence, all three figures against the same rate card:**

| | total | what changed |
|---|---|---|
| as first produced | **₹7,36,575** | 52 costumes, per-scene garment union |
| after the roster fix | **₹4,05,605** | 13 invented characters removed — **−45%** |
| after the unit fix | **₹8,48,700** | outfits asked for whole — **+109%** |

Thirteen phantom characters INFLATED it. Every real costume being described by
a 1.45-item sample of an outfit DEFLATED it. The two errors were independent,
had opposite signs, and partially cancelled — so the product landed in the
range a reader would accept, and neither fault was visible from the total.

Note also that the two corrections cannot be applied in either order and read
sensibly on the way: fixing only the roster would have made the estimate look
*worse* (₹4,05,605 is implausibly low), which is a real risk of reverting a
correct fix because the number moved the wrong way.

**The moral, and it generalises past budgets:**

> A number that survives a sanity check has not been verified. It has only
> failed to look wrong.

**What to do instead.** Verify the INPUTS to a figure, separately, against
something that is not the figure:

- Count the entities and compare against an independently known count. 35
  costume labels against a 30-cue parser roster is a defect visible without any
  money in the picture at all.
- Check the distribution, not the total. `max items per costume = 18` is absurd
  on its face; `mean 2.69` is absurd in the other direction. Neither is visible
  in a sum.
- Change one thing and re-measure. Both faults here were found by changing one
  input and watching the total move by an amount that made no sense.

A plausible total is the weakest evidence available, and it is the one everybody
reaches for first.

### The parser is ground truth for CAST, exactly as it is for boundaries

Recorded beside the above because it is where those 13 phantoms came from, and
because the principle is already settled elsewhere in this document.

Costume spans were keyed on the `character` field of the model's garment list.
On the real script that field returned **35 distinct labels against a parser
roster of 30**:

- full names where the cue is a first name — `STEVEN SCHWIMMER` for `STEVEN`
- descriptions — `THE MAN IN THE CUTAWAY`, `THE SAME MAN -- THE PLAYWRIGHT …`
- placeholders — `(NOT PROVIDED)`, `(UNNAMED)`, `-`, `MATT...`

Thirteen matched no cue in the script. Every one became a person with a costume
and a cost.

Keying on the parser's roster instead admitted **none**, and the character count
became exactly the roster: 30.

**Who is in a scene is a parsed fact with a corpus behind it.** It is the same
class of fact as where a scene starts, and the governing rule already covers it:
scene boundaries, scene numbers, page ranges and the speaking roster are never
the LLM's job. Letting a model's free text define the cast is letting it find
scenes, one layer along — and it is harder to notice, because a fabricated
character does not produce a missing scene, it produces an extra line item that
looks like every other line item.

**So: a model may DESCRIBE an entity the parser found. It may not CREATE one.**
Where a model returns an identifier, reconcile it against the parser's set and
drop what does not match — counting the drops, never silently.

### AN IMAGE CANNOT DECLINE TO ASSERT

The rule above — a model may describe what the parser found, not create it —
holds because prose can be vague. **A rendered image cannot be.**

Prose can say *a shirt*. A rendered shirt has a colour, a neckline, a fabric,
a cut and a hem whether or not the script named any of them. Measured on the
first twenty-image spike: a garment entry naming a t-shirt with no colour came
back **purple**; an entry naming underwear with no material came back **red
satin with lace**. Neither attribute exists anywhere in the source.

**This is not a prompt defect and cannot be fixed by prompting**, because the
medium requires the commitment. There is no image of an unspecified colour. A
model instructed to leave colour unstated will still emit pixels, and those
pixels will be some colour, and a costume department will read it as the answer.

**Every guard this project has built for "unspecified is not zero" has to be
rethought for a medium where unspecified is UNRENDERABLE.** `mood_declined`,
CANNOT ESTIMATE, `eighths: null`, UNKNOWN page counts — all of them work by
withholding. Withholding is not available here. The picture is drawn or it is
not, and if it is drawn it has committed.

**And an image is more assertive than the prose that produced it**, which
inverts the usual risk. A costume brief saying "a t-shirt" is read as a
placeholder; a photograph of a purple t-shirt is read as a decision. The
failure is the same one as the prototype's `Projects 12` — a confident value
where the truth is UNKNOWN — and it is materially harder to argue with, because
it does not look like a claim. It looks like a photograph.

### THE FIRST ANSWER TO IT WAS WRONG, AND THE WAY IT WAS WRONG IS THE LESSON

**The proposal:** make the generated image a **silhouette reference, not a
colour reference** — shape, cut, length, layering — with colour, fabric and
finish moving to the palette and swatch tools where a person picks them.
Costume departments already keep those as two boards, so it was not a workaround
invented for a model's limitation; it was the division the discipline uses.

**It was tested rather than argued about, and it does not hold.**

> **It proposed DISCARDING SCRIPT-DERIVED INFORMATION in order to avoid
> INVENTING information.** That is a bad trade, and this codebase already knew
> better — it is the same trade as rendering `0` for a count nobody measured,
> refused three separate times under "unspecified is never zero".

**9 of 20 garment entries state a colour, material or pattern.** "Dark burgundy
blazer." "Black leather belt." "Aloha shirt in a bold print." **That text came
out of the screenplay.** A neutral render throws it away: across the six
garments tested, four specified colour or material and the neutral treatment
lost it in every one — the leather jacket lost its leather, the black belt lost
black, the bold-print shirt came back plain.

**THE RULE THAT REPLACES IT:**

> The distinction is not **colour versus shape**. It is **SPECIFIED versus
> UNSPECIFIED** — the same distinction this codebase draws everywhere else.
>
> Render every attribute the entry STATES. Render nothing it does not. Where an
> attribute is unstated and the medium demands one anyway, the image must SAY
> the renderer chose it.

The third clause is the unsolved part, and it is a UI problem rather than a
prompting one — see below.

### AND THE INDUSTRY'S OWN ARTEFACT MADE IT WORSE

The counterintuitive half, and the reason the second treatment was worth the
money. The **technical flat** — the black-and-white CAD line drawing a wardrobe
department already uses for construction — was the strongest candidate going in.
It predates generative models. It asserts nothing about cloth *by construction*
rather than by instruction. It should have been the answer.

Measured, it has two faults and the second one is disqualifying:

1. **It drifts to a category archetype.** A gathered midi skirt came back as a
   denim A-line mini. Plain carpenter trousers came back as six-pocket cargos.
   The flats are drawings of the CATEGORY, not of the item.
2. **It moved invention from colour into CONSTRUCTION** — inventing pockets,
   topstitching and seam lines the entry never mentioned. **That is where a
   shape reference is supposed to be authoritative.** Reaching for the artefact
   whose entire purpose is construction relocated the invention into the one
   place it does most harm.

**One thing it got right, and it is the behaviour the whole feature wants.**
Asked for a garment whose entry SPECIFIED a bold print, the flat **kept the
print as line art** — the stated attribute held, nothing unstated asserted. That
is the only output across both spikes that did both, and it is the target.

**Whether the spikes support any of this is a measurement, not an argument** —
both are written up in `docs/image-providers.md` with the images.

### ADDING A FIELD INVITES THE MODEL TO FILL IT

The extraction was given two new fields so the garment list could serve as an
image prompt: `worn` (layering the script states) and `alternatives` (a choice
the script offers). Both are **empty for most garments** — that is the expected
answer and the whole point.

**The model filled them anyway.** First run, on the real scripts:

| | rate |
|---|---|
| garments returning a `worn` value | **82%** |
| garments returning `alternatives` | **36%** |

And the content was not script material. `worn` came back as **anatomy** —
"around the waist" for a belt, "on the feet" for boots, "on the torso" for a
jacket — facts about what a garment IS, not about what the script said.
`alternatives` came back as invented substitutes — work boots offering "dress
shoes" and "sneakers" — and one returned the literal string **"none"** as an
alternative garment.

**This is the image finding arriving in a text field.** Strict-mode JSON schema
has no "absent": every property is `required`, so the model must emit
something, and a plausible value beats an empty one every time. The same
pressure that makes an image commit to a colour makes a required string commit
to a value.

**THE COUNTER IS TO MAKE THE EMPTY ANSWER THE CHEAP ONE.** Say what does NOT
count, by example, and say that empty is normal. After one revision — naming
anatomy as wrong, naming "none" as not a garment, and stating "MOST GARMENTS
HAVE NONE":

| | before | after |
|---|---|---|
| `worn` populated | 82% | **8%** |
| `alternatives` populated | 36% | **18%**, 13% after removing degenerates |

**Context is fixed. Disjunctions are not.** `worn` at 8% is plausible and its
content is mostly real layering. `alternatives` at 13% is still mostly the
model offering substitutes it finds reasonable, and **no filter can tell an
invented substitute from an offered one** — that needs the screenplay.

**So the budget does NOT gate on it.** The first reason given for that was
wrong, and the right one is much stronger.

**The wrong reason: "84% of costumes would be excluded, and most of that is
noise."** Both halves fail on inspection.

- The 84% is **arithmetic, not noise**. A costume holds **13.1 garments** on
  average and 13% of garments carry an alternative, so a costume carries **1.68**
  of them on average. *Perfect* extraction at that garment rate still puts most
  costumes over the threshold. 76 of 90 is what an all-or-nothing costume rule
  does to a per-garment property, and the degenerate filter barely moved it —
  **79 → 76 costumes**, 88% → 84%.
- And the rate is beside the point anyway, because of the next paragraph.

**THE RIGHT REASON: THE TOTAL DOES NOT DEPEND ON GARMENTS.**

Since the budget restructure, a costume costs `tierFor(costume) × rate`. The
tier comes from the parser's cast structure. `estimate.ts` says it in the code:

> *"A costume used to leave the total when the model had not described it … because
> the garments WERE the price. They are not any more … The whole family of 'not
> costed' reasons therefore disappears from the money, which is the point."*

**An unresolved garment choice cannot move the total by one paisa.** Gating on
it is not a stricter answer or a more honest one — it is abstention on a
question the total never asked.

**And it would have undone the restructure.** Measured against the seeded rate
card: excluding those 76 costumes drops the wardrobe budget to **16% of its
true value.** A `choice_not_made` entry in the excluding branch of `NotCosted`
reintroduces exactly the failure that branch was emptied to remove — a costume
reading as free because a model did not describe it well enough.

> **THE RULE:** before withholding a figure over disputed data, check whether
> the figure depends on that data. Abstention looks like rigour and is only
> rigour when the disputed input actually feeds the output.

Same family as **STABILITY IS NOT ACCURACY** — a quantity can be indifferent to
the thing being argued about, and that indifference is a fact about the
quantity rather than a licence to argue louder.

**AND THE NEAR-MISS HAS A GENERAL FORM. THIS IS ITS FOURTH APPEARANCE.**

> **A restructure that empties a mechanism leaves the mechanism behind, and the
> next feature refills it.**

The not-costed branch existed when garments were the price. After the
restructure it was **vestigial** — still compiling, still exported, still
looking like the obvious home for "this costume cannot be costed" — and
`choice_not_made` would have refilled it with exactly the failure it was
emptied to remove.

| the change | what it emptied | what refilled it, or nearly |
|---|---|---|
| the operation log (0009/0010) | `scenes.origin`, `merged_from`, `user_overrides` | dropped in 0010 *precisely because* a column named `merged_from` beside a working merge is "not inert — it is an invitation" |
| per-costume asking | the per-scene garment union | **survived as a fallback** and produced the wrong unit in silence — §9 |
| the budget restructure | the excluding branch of `NotCosted` | **`choice_not_made`, this week** |
| hand-written migrations | `drizzle-kit generate` as a drift detector | `schema.ts` drifted twelve columns while the generator "still worked" |

**When a change removes the REASON for something, the thing is now a trap** —
for the next person, and for you in a week. The empty branch is more dangerous
than a full one, because it costs nothing to look at and it fits.

The remedy is not vigilance. It is to **delete what the change made pointless
in the same commit that makes it pointless**, which is what 0010 did and what
the other three did not.

So: the slots are listed where a person can resolve them, the total stays
computable, and `choice_not_made` stays in the `NotCosted` union for a caller
that reports rather than one that excludes.

### THE SCHEMA THE MODEL SEES WAS NOT THE SCHEMA ANYBODY EDITED

Found by spending $0.0574 on a run that returned none of the new fields.

There were **TWO** look schemas. A Zod `lookSchema` in `packages/llm/src/look.ts`
— exported, documented, **used by nothing** — and a hand-written JSON schema
inside `apps/api/src/budget/looks.ts`, which is the one the provider actually
enforces.

The new fields were added to the Zod copy. The prompt beside it was updated to
ask for them. The enforced schema still said
`required: ['item','complexity','sourcing']` with `additionalProperties: false`,
so **the model was structurally forbidden from obeying an instruction it had
been given** — and there is no error for that. Valid output, correct shape,
wrong shape, nothing raised.

> **A schema and the prompt that describes it must be readable in one place.**
> Two copies do not drift slowly; they drift the first time somebody edits one,
> and the edit that finds out is the one that spends money.

Same family as `schema.ts` drifting from the database, and as the two
representations of scene identity. One copy now, in `look.ts`, beside the
prompt; `looks.ts` imports it and the dead Zod schema is gone.

### A rule that looks like it detects change but detects DESCRIPTION VARIANCE

Named because it will recur, and because it is invisible in every way a rule
normally announces itself: it does not throw, it produces well-formed output,
and the output is wrong in a direction that looks like thoroughness.

**The instance.** Costume spans were split when a scene's garment list shared no
item with the running span's. On the real 112-scene script it fired on **77 of
78** comparisons — 99% — and produced 138 costumes from 112 scenes.

It was not measuring what it appeared to. The model names a **mean of 1.45
garments per scene** out of a whole outfit, so two scenes describing the same
look name different pieces of it: `sleep mask`, then `casual shirt`, then
`collared shirt with blazer`. **Item equality measured the model's COVERAGE, not
the character's WARDROBE.** Every individual answer was defensible. The
comparison between them was not.

**The shape, stated generally:**

> When a rule compares two model outputs and treats a difference as a change in
> the WORLD, ask first whether the difference is a change in the DESCRIPTION.
> A model given a partial view produces a partial answer, and two partial
> answers about one thing differ almost always.

**How to tell them apart before shipping.** The diagnostic is one query and it
is the same one every time: *how often does this rule fire, as a fraction of its
opportunities?* A change-detector that fires on 99% of comparisons is not
detecting change — nothing in a screenplay happens 99% of the time. A rule whose
firing rate is close to 0% or close to 100% is describing its own input, not the
document. Measure the rate on real material before the rule is load-bearing.

**The fix was not a better comparator — it was a different unit.** Nothing about
a 1.45-item sample of an outfit can be made to carry that weight. Spans are now
derived without garments at all, and the model is asked ONCE PER SPAN for the
whole outfit. Same lesson as batch size: when the unit is wrong, tuning the
comparison is rearranging the error.

**Two further measurements from the same episode**, both worth keeping:

- **The model's free text must not define a key.** Spans were keyed on the
  garment's `character` field. It returned 35 distinct labels against a parser
  roster of 30 — full names where the cue is a first name, descriptions
  (`THE MAN IN THE CUTAWAY`), and placeholders (`(NOT PROVIDED)`, `-`).
  Thirteen invented people were being budgeted for. Who is in a scene is a
  PARSED fact; letting a model name the cast is letting it find scenes, one
  layer along.
- **A guard's false positives cost as much as its misses when it refuses paid
  work.** The new outfit-duplicate rule took the last word of an item as its
  head noun, so `pocket square (subtle color)` and `dress shirt (light color)`
  both reduced to `color)` and it rejected a perfectly good answer that had
  already been paid for. Parentheticals are stripped now. A validator that
  throws away good runs is one somebody switches off.

### A REJECTED APPROACH THAT SURVIVES AS A FALLBACK

The per-scene garment union was removed as the primary unit for producing an
outfit — it made an eighteen-item "outfit" out of a 29-scene span, and the entry
above records why. It **remained as the no-look fallback**: a costume with no
look was costed on the union instead.

A fallback runs precisely when the main path failed, so a rejected method hides
in the one place least likely to be inspected. Nobody demonstrating the feature
takes the degraded branch; nobody reviewing the diff reads the `else`; and the
output it produces is a number, not an error, so nothing announces it. Here it
was worse than dormant — the branch it sat behind was the COMMON one, because
most costumes have no look until somebody pays for one.

**When an approach is rejected, delete it everywhere, including the degraded
path.** If the fallback is worth keeping, then the approach was not rejected and
the entry above is wrong; both cannot be true at once.

The replacement is not a better fallback. It is `[]`, which makes the costume
`not_described` and takes it out of the total by name — see the UNKNOWN-is-never-
zero entry, which is the same rule seen from the other side.

## 10. Eighths: the formula, written down once

Contested twice. Settled here so it is not re-argued.

**A scene's length in eighths is:**

1. **Height is summed PER PAGE.** For each page the scene touches, take the
   first content baseline on that page and the last, and use that extent.
   **Never** one first-to-last measurement across a page boundary.
2. **Each per-page extent gets ONE LINE added.** An extent is the distance
   between baselines, so a one-line scene spans zero points while occupying one
   line of the page.
3. **Normalise against the PAGE** — 55 lines — then `× 8`, round to nearest,
   minimum 1.
4. **Page furniture and title-page lines contribute nothing.** They are printed
   by the page, not written by the author, and nobody shoots them.

Without geometry the numerator is reconstructed from `blankBefore` rather than
measured, and `eighthsSource` says so. The denominator does not change. An
estimate presented as a measurement is a day of shooting nobody costed.

### EIGHTHS MEASURE PAGE, NOT TIME — AND A SONG BREAKS THE ASSUMPTION

Recorded now because it bears on any shoot-time feature, and because the
scenes it breaks on are the ones a production most needs to schedule.

Eighths measure how much PAGE a scene occupies. The whole industry practice of
reading them as time rests on a rough constant — a page is about a minute — and
that constant holds for dialogue and action because both are written at roughly
the rate they are played.

**A musical number is not.** A song occupies about one line of script and two to
three minutes of screen time. So eighths do not merely mis-measure it, they
mis-measure it by an order of magnitude and **in one direction**: every song is
understated.

The consequence for a future eighths-to-minutes rate is specific and bad. The
rate would be fitted on ordinary scenes, applied uniformly, and be wrong on
exactly the scenes a production schedules and budgets separately — song
sequences are a first-class unit for the productions this is aimed at, not a
footnote. A schedule that is right for 95% of a script and an order of magnitude
short on the musical numbers is worse than no schedule, because the error sits
where the money is.

**What follows.** Any eighths-to-time conversion must exclude, or separately
rate, scenes tagged Music — which is another reason the tagging mechanism comes
before any timing feature. Same shape as the estimated/measured split directly
above: one number covering two populations that behave differently is a number
that hides the thing worth knowing.

The same caution applies more weakly elsewhere — a long silent action sequence
plays longer than its page count too — but the song case is the one with a
measured order of magnitude behind it, so it is the one written down.

### The two things it got wrong, and why each was invisible

**Measuring across the page break.** Between the last baseline of one page and
the first of the next lie a bottom margin and a top margin — about two inches,
thirteen lines. A single measurement across that gap bills all of it to the
scene. Invisible while every fixture page was rendered to exactly 55 lines,
because then the gap is the same on every page and the error is constant.

**Normalising against the content instead of the page.** The denominator was
the vertical extent of the fullest page — first per page, then document-wide.
Both are properties of the CONTENT. A page that stops early inflates every
scene on it, and *a document where no page is completely full is completely
ordinary*: `text-realistic-density` runs 38 to 46 lines a page and its fullest
page is still 9 lines short of a page.

The observed maximum is a **lower bound** for lines-per-page and nothing more.
Deriving the unit from the data is the instinct to resist here — the whole
point of an eighth is that it does not vary between documents, or a strip board
cannot add two of them together.

### A page constant is never derived from the content printed on the page

Fault 2 generalises past eighths and is worth stating on its own.

**Lines per page, the text block height, the page width, the margins a template
declares — these are properties of the PAGE. They must not be inferred from how
much text a document happens to put on it.** The observed maximum is a LOWER
BOUND and nothing more.

The failure is quiet in both directions. Measure the fullest page and a
document where no page is full inflates every figure; measure an average and a
document with one dense page deflates. Neither produces an obviously wrong
number — they produce plausible ones, which is why this survived two
implementations.

The tell is a unit that stops being comparable between documents. An eighth
whose size depends on the document cannot be added to another document's
eighth, and a strip board does nothing but add them together.

Where the page genuinely varies, derive the constant from PAGE geometry — page
height, margins, leading — which the format supplies, and fall back to the
stated convention. Never from the content.

### Confirmation

Ten hand-authored values on `pdf-realistic-density`, unchanged since before any
of this. Under the old code: two wrong by a quarter page. Under the formula
above: **six exact, four within the ±1 tolerance, none wrong** — and the text
estimate and the PDF measurement now return *identical* numbers for all ten,
which they did not before.

Both disputed scenes span a page break, which was the tell. Scene 6 lands
exactly on its hand-authored 6/8; scene 1 comes back 8 against a hand-authored
9, inside tolerance. **The expectations were right and were not edited.**

Known limit: 55 lines is the US Letter / Courier 12 convention, and a document
set to another page or type size is measured against the wrong page. Fix that
by deriving lines-per-page from page height and leading where the format
supplies both — **not** by going back to measuring the content.

### What this says about the corpus

**The hand-authored expectations were more correct than two successive
implementations of the thing they were checking.** They were written once, by
hand, from the source; the code was rewritten twice and was wrong both times,
and the second rewrite was a deliberate fix for the first.

That is the argument for hand-writing expectations, and it is stronger than the
usual one. The usual argument is that generated expectations cannot catch a
regression. This is the other half: a hand-authored expectation is an
INDEPENDENT derivation, and when it disagrees with the code it is genuinely
evidence, not noise. Twice the disagreement was flagged as "the expectation
looks stale" and twice the expectation was right.

Corollary for how to read a failure: an expectation that disagrees by a
consistent, structured amount — here two scenes off by exactly a quarter page,
both spanning page breaks — is describing a systematic fault, not drift. Drift
is scattered and unpatterned. **Look at the shape of the disagreement before
deciding which side is wrong.**

### THE CORPUS IS OVERWHELMINGLY SPEC, AND THE PRODUCT WILL BE SENT SHOOTING SCRIPTS

Measured over all 55 documents that parse — every corpus fixture plus both real
scripts:

| kind | documents |
|---|---|
| **SPEC** — no scene numbers at all | **45** |
| **SHOOTING** — every scene numbered | 8 |
| **MIXED** — some numbered, some not | 2 |

and of the two real scripts, exactly one of each:

| | scenes | numbered | printed page | revision-marked |
|---|---|---|---|---|
| SCRIPT-A | 112 | **112** | 110 | **0** |
| SCRIPT-B | 84 | **0** | 0 | **0** |

**So the shooting-script path is the thin side, and it is the format real client
screenplays arrive in.** A shooting script carries locked scene numbers in both
margins, revision marks, and coloured pages; those are exactly the features 45
of 55 documents cannot exercise. The glossary has said "Most of what we'll get
early on" about spec scripts from the beginning — that is true of the first
drafts and stops being true the moment a production locks.

Three specific holes, all measured rather than supposed:

- **`revisionMarked` is FALSE on all 55 documents.** Not thin — EMPTY. Every
  consumer of it is untested by data: the badge on `SceneCard`, the flag on
  `ScenePanel`, and the merge fix in `apply.ts` that unions it across
  constituents so a later constituent's mark survives. That fix is right and
  nothing proves it.
- **Anything that misbehaves only when scene numbers ARE present has exactly
  one real example.** SCRIPT-A. A defect there is one document away from being
  invisible.
- **The partially-numbered branch has NO real example.** `showNumbers` exists
  because a missing number means something different on a script that numbers
  some scenes than on one that numbers none; both MIXED documents
  (`pdf-left-margin-numbered` 6 of 7, `pdf-shooting-script` 13 of 14) are
  fixtures.

**This is recorded, not fixed, and deliberately so.** Revision marks and
coloured pages are industry conventions with real formatting rules — which
colour follows which, how a revision mark is set in the margin, what an A-page
does to the numbering. This repo's standing rule is not to guess at screenplay
conventions, because a wrong guess there is expensive and invisible. Closing
this needs either a real shooting script to measure, or a session that
establishes the conventions first and builds fixtures from them. Inventing
plausible-looking revision marks tonight would produce a corpus that agrees
with our assumptions and nothing else.

---

## 11. NDA material leaks through OUTPUT, not through inputs

Found 2026-08-17, before a second developer cloned the repo. `.gitignore` was
correct and had always been correct: `test/real/`, `eval/real/`,
`eval/real-labels/` all closed, nothing under them tracked, no key anywhere in
34 commits. **Seven tracked files still carried material from client
screenplays, and one carried it into a scored artefact.**

Every one of them arrived the same way: not by copying a script in, but by
writing something *derived from* a script out — a model prediction persisted as
an eval result, a real cue pasted into a unit test to reproduce a bug, a real
name used as an example in a doc comment.

**The rule.** An ignore rule protects a PATH. NDA material escapes through
CONTENT, and content goes wherever someone found it convenient. So:

> Audit the index and the history for the material itself. Auditing
> `.gitignore` tells you only that the front door is shut.

### The method, because it is reusable

1. **Ground truth from the parse, not from memory.** The cast roster came out of
   the `characters` table and the prose out of `scenes.body` — the real thing,
   not a list of names somebody typed. A hand-written list of what to grep for
   is a list of what you already remembered.
2. **Six-word shingles, not keywords.** Keyword search on names finds names.
   Shared runs of six words find *prose*, which is how the worst of it was
   sitting there: a unit test reproducing a real scene beat almost verbatim.
3. **Separate proper nouns from words.** The first pass flagged 310 files, all
   noise: cues like `HAND`, `ALL` and `MAN` are ordinary English. Filtering the
   roster against the system dictionary, and keeping dictionary words only when
   the character appears in 15+ scenes, took 310 to 6.
4. **Case-insensitively.** The first name pass matched `canonical_name`, which
   is upper case, and therefore missed a line reading
   `"Vesna glances at the driver's name plate"` in a tracked test — prose being
   quieter than a cue is exactly why it survives an audit.
5. **Commit messages are content too.** Seven messages named a client script; a
   `--replace-text` sweep that only rewrites blobs leaves every one of them.
6. **Verify the redaction moved no measurement.** The one scored file was a
   recorded run. Redaction was constrained to prove it: same entry count, same
   ids in the same order, every non-list field byte-identical, every list the
   same length, and the multiset of numbers differing by exactly one token — a
   character's age inside a redacted description. Proved by diffing two parses,
   because reading is how you miss one.

### The dictionary filter was the right call and the wrong stopping point

Step 3 above took 310 flagged files down to 6, which is what made the audit
readable at all. It is also what hid two more findings, both ordinary English
words belonging to characters in 5 and 9 scenes: a quoted brief in this file
naming a real character in a real city, and three real names in commit-message
bodies describing what those briefs said.

**A precision tool was applied to a recall problem.** Filtering noise is how you
get a list a human will actually read; it is not how you decide you are done.
The correct shape is what happened in the end — filter hard for the first pass,
then widen and triage the survivors by hand, because at that point there are few
enough to look at.

What caught them was not a cleverer filter. It was running the verification
**against a fresh clone of the rewritten history rather than against the
checkout**, which reported two survivors and named them. A rewrite that is only
checked at the tip has not been checked.

Second consequence, worth knowing before it surprises somebody: the commit that
made the second round of redactions **disappeared**. `--replace-text` applied the
same substitution to its parent, the two trees became identical, and filter-repo
pruned the now-empty commit. That is correct behaviour and the content is right,
but the reasoning would have been lost with it — which is why it is written here
instead of only in a commit message.

### And the fixture that was fine

`text-supers-at-cue-margin.txt` shares one five-word run with a real script:
`In a corner of the screen`. Everything identifying — names, date, location,
dialogue — is original. **It was left alone**, and `test/corpus/expected/` was
not touched by any of this. A generic stage direction is not NDA material, and
the fixture is the anonymisation working exactly as intended. Redacting it would
have meant editing an expectation to fix a problem that did not exist, which is
the one move this repo does not make.

---

## 11b. What "fast enough" means, and why nobody should optimise past it

Measured 2026-09-01/02, so that a later reader does not spend effort on a
number that is already met sixty times over.

### The parse is not the budget

`scripts/parse-timing.mts`, Apple M3, 8 cores, on a machine running a browser
and a dev stack — an upper bound, not a clean-room figure:

| | p50 | min | max |
|---|---|---|---|
| SCRIPT-A · 85 pages, 112 scenes | **143ms** | 122 | 157 |
| SCRIPT-B · 124 pages, 84 scenes | **168ms** | 154 | 186 |

**The goal was 10 seconds. It is met by roughly 60x.** And one stage owns
almost all of it: **PDF extraction is 91.8%** of the parse. Every rule this
document argues about — margins, classification, title pages, boundary
promotion — is **under 5% combined**. Optimising any of them is optimising
noise.

End to end through the API (storage fetch, parse, persist, HTTP) the p50 is
**~0.93s**, so persistence and transport cost about 5.5x the parse. If parse
time ever becomes a target again, that ratio is the first thing to re-read.

### The LLM leg is the whole budget, and it is bounded by TPM

Read from `x-ratelimit-*` on 2026-09-01: **500 RPM, 200,000 TPM**. At the
measured 1,949 tokens per scene, tokens allow ~102 scenes/min and requests
allow 500 — **tokens bind by roughly five to one**, and a limiter counted in
requests is a proxy for the real constraint (see `pacing.ts`).

One feature is ~218,000 tokens: **1.09 minutes of an entire minute's token
allowance**. So the floor on Tier 1 is about a minute per feature, and it is a
property of the account, not of this code. **Nothing in this repository can go
faster without a higher tier.**

### Why that is the end of it

A minute per feature against a manual scene-by-scene costume breakdown, which
is a day or more of a person's time. Call it **500x** — the exact multiple does
not matter, the order of magnitude does.

**Further speed work needs a reason from a user, not from a benchmark.** The
honest remaining risks are not throughput:

- a minute is fine only if the screen SAYS it is working — see the progress
  count, which is a count and not a percentage and not an estimate;
- a partial failure must be legible, because 109 of 112 presented as complete
  is worse than a slow run.

---

## 12. Merged scene numbering: `9M` is a designer's invention, not a convention

**OPEN. Needs an AD, not a decision from us.** Built as specified so the screen
works; recorded here because shipping it as settled would be the guess this
codebase does not make.

The approved prototype merges scenes 09 and 10 into **`09M`**. That suffix
appears nowhere in the formatting conventions we have checked, and the parser's
whole claim on a costume director's trust is that scene numbers are what the
page says. Three ways real productions handle a combined scene, none of them M:

| convention | looks like | note |
|---|---|---|
| **Range** | `9-10` | Common on a schedule. Reads unambiguously against a call sheet. |
| **Both kept, one OMITTED** | `9` stands, `10 OMITTED` | The locked-number discipline. The slot survives so the sequence has no gap. |
| **First number only** | `9` | Loses the fact that 10 was absorbed, which the breakdown then cannot report. |

`M` was implemented because it is what was approved and because it is
unambiguous in the data — `9M` cannot be mistaken for a parsed number, since the
parser only ever emits what it read. **The question to put to an AD** is not
"which looks best" but: *when a shooting script combines two numbered scenes,
what do the call sheet and the schedule say?* Whatever that answer is, the
breakdown should say the same thing, because cross-referencing it against a call
sheet is the only reason the number is on the card.

Changing it later is cheap by construction: the suffix is computed in
`mergeScenes()` in `apps/api/src/breakdown/apply.ts` from the constituents, and
nothing is stored. The operation log records which scenes were merged, not what
the merged scene is called.

**What is NOT open:** the first constituent's number is kept and nothing is
renumbered. A merge of 9 and 10 leaves 11 as 11. That is settled — see the
domain glossary in `CLAUDE.md`.

### Eighths on a merged scene: summed, and why that is not the same as measured

The merged figure is the **sum of the constituents' eighths**, not a fresh
measurement across the join. §10's rule is the reason: height is summed per page
and never measured across a page gap, and a scene spanning a page break measured
end-to-end bills both margins — about thirteen lines — to itself.

Two known imprecisions, stated rather than buried:

1. **Summing rounded values is not rounding the sum.** Each constituent's
   eighths was already rounded to the nearest eighth with a minimum of 1, so a
   merge of two scenes can differ by an eighth from a single measurement of the
   same extent. On the real 112-scene script, merging scenes 9 and 10 gives
   `0 2/8 + 3 3/8 = 3 5/8`. The error is bounded by half an eighth per
   constituent and it is in the direction of the parts, which are the numbers
   already on the schedule.
2. **The gap between constituents belongs to neither.** The second slugline and
   the blank lines around it sit between the first scene's last baseline and the
   second's first, and no per-scene extent covers them. A merged scene is
   therefore very slightly shorter than the page it occupies.

Neither is worth a re-measurement pass today: the eighths of the parts are what
every department already has, and a merged total that disagrees with the sum of
its own parts would be the harder thing to explain. Revisit if a merged scene's
length is ever used for costing on its own.
