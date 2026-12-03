# CLAUDE.md — Costume AI

Claude Code reads this file automatically on every prompt, so none of it needs repeating in individual prompts.

**One person works in this repo: techcodie (@techcodie), the repo owner.** From 2026-12-04 Ritik (@SE7EN2028) — who wrote most of this file and owned the parser, the API and Scene Studio — no longer works on the project. Every area, decision and authority this file used to give him is techcodie's. Work that used to be parked "for Ritik's review" or "Ritik's call" is now done, in its own revertable commit, with the decision stated in the message; those phrases in older commits, comments and migrations are history, not a reason to wait. Rules are marked:

- **[EVERYONE]** — applies to whoever is at the keyboard. Most rules are these.
- **[OWNER]** — a rule about the owner, techcodie, specifically.

Where a rule says "ask", it means ask **the human in your session**.

---

## What we're building

An AI-assisted script breakdown and costume design platform for film/TV pre-production. Full product spec lives in `docs/architecture.md` — read it when a task touches system design.

**One page is built: Scene Studio, at `/scene`.** Everything else in the product is designed and unbuilt. The approved prototype is committed at `design/` with a README naming every page and its status; `apps/web/README.md` is the frontend briefing.

## The one rule that governs everything

**The parser is the product. The LLM is a garnish.**

If a parsing problem looks like it could be solved by asking a model, that is the wrong instinct — solve it with a deterministic rule. Scene boundaries, scene numbers, page ranges, and speaking-character extraction are **never** the LLM's job. A costume director who finds one missing scene stops trusting the tool permanently.

The LLM's only job is mood, costume briefs, and alias resolution. Non-speaking character presence was attempted and is **parked** with evidence — see `docs/parser-design.md` §7. Do not restart it, and do not build UI that assumes it.

This rule binds a page as hard as it binds the parser. A screen that presents a deterministic breakdown as "AI-generated" makes the same claim the prototype made, and the prototype was wrong about it.

---

## Who owns what

| Area | Owner | Rule |
|---|---|---|
| `packages/**` — parser, LLM, db schema and migrations | **techcodie** (was Ritik's) | Change it when the work needs it, in its own commit, and say in the message what moved and why — the parser is the product. |
| Scene Studio: `apps/web/app/scene/`, `apps/web/components/SceneStudio.tsx`, `SceneCard`, `SceneStrip`, `ScenePanel` | **techcodie** (was Ritik's) | Same. |
| `apps/api/**` | **techcodie** (was Ritik's) | A change to an existing route's shape says so in its commit message; a client that reads it changes in the same commit. |
| Body simulation: `apps/web/components/MeasurementCanvas.tsx`, `apps/web/tests/body-simulation.spec.ts`, mannequin and measurement points | **techcodie**, and he is **active there** | Report and stop. Do not fix, refactor, or re-run its tests as a diagnostic. **Read it freely** — an exact report needs the real line. The absent-owner tiebreak does not apply; see the standing rule. |
| Every page in `design/` | **techcodie** | End to end: route, components, styling, tests. |
| `docs/parser-design.md`, `test/corpus/**` | **techcodie** (was Ritik's) | See the corpus rule below. |

**Shared surfaces — every screen depends on them, so a change to either is named in its commit message, not discovered in the diff:**

1. **`apps/web/lib/tokens.ts`** and its mirrored `:root` block in `apps/web/app/globals.css`. Adding a token is usually fine. Changing what an existing one means is not a solo decision — it moves every screen at once.
2. **`apps/web/components/`**. Adding a component is fine. Changing the props or behaviour of one somebody else renders is not.

`apps/web/components/Sidebar.tsx` is shared by definition — it is how a new page becomes reachable. Flip an item from disabled to enabled in the same commit that makes the route real, never before.

---

## Standing rules

### [EVERYONE]

- **Never modify files under `test/corpus/expected/`** without **both**: (a) the owner, techcodie, has explicitly said the expected output is wrong (Ritik held this authority until 2026-12-04; a general instruction to take over his work is not such a statement), and (b) the change lands with an entry in `packages/screenplay-parser/test/corpus/CHANGELOG.md` saying what moved and why. That directory is the source of truth; making a test pass by editing its expectation is the one unforgivable move here. A silent expectation edit is indistinguishable from a fixed bug in the diff and permanently so in the history. The same applies to `packages/llm/test/eval/` and its CHANGELOG.
- **Never commit a real screenplay.** `packages/screenplay-parser/test/real/` and `packages/llm/test/eval/real*/` are for client scripts held under NDA. They are gitignored, they live outside the tree at `~/costume-scripts/`, and they are read where they live — never copied in. Leaking one is a breach of contract, not a ticket. **Never add a negation to `.gitignore` to commit a script file**; the answer is no. Shareable fixtures go in `test/corpus/` and are anonymised first. When reporting on real material, use `--redact`.
- **A script leaks through PROSE, not just through files — and nothing automated catches that.** "Don't commit a screenplay" is a rule about files. It is not the rule that gets broken. On 2026-08-17 an audit of all 34 commits found material from the test screenplays in seven tracked places, and **not one of them was a script file**:

  | where | what was in it |
  |---|---|
  | seven **commit messages** | two script titles, a real date, three character names |
  | a **unit test** (`supers.test.ts`) | a scene beat reproduced near-verbatim — the date, two cues, the protagonist, a line of dialogue |
  | **code comments** (`classify.ts`, `pseudonymise.ts`) | a protagonist, and a real proper noun used as the example of the bug it fixed |
  | a **migration comment** (`0006`) | the other script's protagonist, as the JSON example |
  | **CLI help text** (`moods.mts`, `label-moods.mts`) | a real title, in a `--script` usage example |
  | a **persisted eval result** | model output describing wardrobe and action, scene by scene |

  Every one arrived the same way: not by copying a script in, but by writing something *derived from* one out, at the moment it was most convenient — reproducing a bug, illustrating a shape, reporting a measurement.

  **So the rule is not only about files.** Real script material — titles, character names, dialogue, action lines, slugs, dates, settings — must not appear in a commit message, a code comment, a test fixture or test name, CLI help or usage text, a migration comment, a doc, or a persisted result. Use the anonymised corpus vocabulary (`VESNA`, `DRAGUTIN MILOSAVLJEVIC`, `NOVEMBER 3, 1991`) or a placeholder (`SCRIPT-A`, `<name>`), and use `--redact` when reporting.

  **THE DECOY SUITE DOES NOT COVER THIS AND CANNOT.** The planted decoys test one thing: whether a *file* dropped in a *directory* gets staged. Green decoys mean the directories are closed. They say nothing about a name in a commit message, and no ignore rule ever could — `.gitignore` matches paths, and this material has no path. Do not read a green decoy run as "no script material in the repo"; it is not measuring that.

  **And this is why it still matters now that the pressure is off.** The two scripts audited turned out to be publicly available, so nothing here was a contract breach. **The gap that let it happen is unchanged.** Real client screenplays under NDA are the actual product of this system — the first one arrives and every one of those seven habits is still there, still convenient, and still invisible to the decoys. The audit method is `docs/parser-design.md` §11: ground truth from the parse rather than from memory, six-word shingles rather than keyword search, and commit messages searched as content. Run it before a client script has been anywhere near this repo, not after.
- **Never print, echo, `cat` or log a key value.** Check for a variable by NAME. When you must identify a key, redact to the last four characters.
- **NEVER ADDRESS A ROW BY POSITION. ADDRESS IT BY IDENTITY.** A list you did
  not sort is a list somebody else sorts, and the day they change the order
  your code keeps working and starts being wrong.

  This has now been found twice, on unrelated surfaces, and neither looked like
  the other at the time:

  | where | the positional assumption | what it cost |
  |---|---|---|
  | CI | "my run is the top row" | a wrong green: run 27 was read off a row belonging to another commit |
  | the costume table | "the API's array index is the row index" | a test seeded one costume and clicked a different one |

  The second was found by a test failing for a confusing reason, which is luck.
  Nothing announces this class: the code is correct until an ordering somewhere
  else changes, and then it is silently correct-looking and wrong.

  So: **match on the thing itself.** A commit SHA, not a row number. A costume
  key, not `nth(i)`. A scene fingerprint, not a scenes-table index. If the only
  handle you have is a position, get an identity first — and if a surface makes
  that impossible, that is the bug.

  **A THIRD SHAPE: A LIST KEYED BY ITS OWN MUTABLE CONTENT.** Same rule, and it
  does not look like the other two.

  A palette editor keyed its rows `${i}-${hex ?? word}`. For a row with no hex —
  every row of a palette proposed from the script, and every row added by hand —
  the key WAS the word being typed. One keystroke changed the key, React
  unmounted the row and mounted a new one, and the input lost focus. The second
  character went nowhere.

  Two things worth carrying from it:

  - **It bit only some rows.** An image-extracted row keyed on its hex, which
    does not change while you type. So it looked intermittent, and "works for
    me" was true for whoever had reached it the other way.
  - **A test that types ONE character passes against it.** Verified by
    reverting the key: the field held `"o"` of `"oxblood"`. Any test of a text
    field must type more than one character, or it asserts nothing about the
    thing most likely to be broken.

  The fix is the fix everywhere else: **mint an identity that does not change
  when the content does.** A client-side row id, never stored, is not a
  duplicate of the database key — the database key is `(palette, word)`, which
  is correct there precisely because a stored word is not being typed.

  The tell is any of `[0]`, `.first()`, `nth(`, `top of the list`, `most
  recent`, an index carried from one query to another where the thing being
  indexed is free to reorder, **or a React `key` built from a field the user
  can edit**.

  **A FOURTH SHAPE, AND IT FAILS THE OTHER WAY ROUND: A TEST THAT MATCHES ON
  SCRIPT TEXT.** The three above are production code that keeps working and
  starts being wrong. This one is a *test*, and its symptom is the inverse —
  **it fails on CORRECT data**. That matters because the reflex when a test
  goes red is to suspect the code, and here the code is fine.

  Both sightings came from writing the book, minutes apart:

  | the assertion | why it looked right | why it is wrong |
  |---|---|---|
  | `page N must not contain the first line of page N+1` | a line should not be on two pages | the line was `ALEXEI`. A **character cue recurs** — it is on both pages legitimately, and the book was correct |
  | find the open scene by its rendered **slug** | a slug names the scene | `INT. WAR ROOM - DAY` appears twice in one fixture. The match can land on the wrong scene, so it passes while the page shows something else |

  Note the two fail differently and neither is safe: the first goes red on
  correct data, the second goes **green on wrong data**. Same root cause.

  **A screenplay is the worst possible source of identities.** Cues repeat by
  design — that is what a cue IS. Sluglines repeat whenever a story returns to
  a location. Dialogue repeats. Transitions are a closed set of about six
  strings. So *no* span of script text identifies anything, and the more
  natural the assertion reads in English, the more likely it is one of these.

  **Assert on identity, or on a count.** A scene id, a `data-scene`
  attribute, a `p:`/`m:`/`a:` key. Where no identity is to hand, a **count**
  is usually the honest form of the same claim: "page N renders the number of
  lines the parser put on it" catches lines moving across a break and cannot
  be fooled by the script repeating itself. Add the attribute if the DOM does
  not expose one — that is a smaller change than an assertion nobody can
  trust.

  **A FIFTH SHAPE: THE RULE APPLIES TO WHAT THE USER READS, NOT ONLY TO WHAT
  THE CODE MATCHES ON.** The four above are about matching. This one is about
  RENDERING, and it slipped through precisely because the matching half was
  done well.

  `resolve()` in `apps/api/src/breakdown/apply.ts` carries an explicit comment
  refusing a positional fallback, with the reason: a wrong merge looks exactly
  like an intended one. Correct, and written down. Meanwhile SIX UI SITES
  render

  ```
  displayNumber ?? `#${index + 1}`
  ```

  and **a spec script never has a `displayNumber`** — the parser refuses to
  fabricate one, by design and correctly. So on the scripts this product
  expects to receive first, THE LABEL A USER READS *IS* THE POSITION, and
  `index` was being carried through the edit layer untouched:

  | edit | indices | what a user read |
  |---|---|---|
  | one `add` | `[0, 1, 1, 2]` | two different scenes both labelled **#2** |
  | one `merge` | `[0, 1, 3]` | three scenes labelled **#1 #2 #4** |

  Nothing was matching on `index`, so every rule about identity was satisfied
  and the defect was invisible from the code that owns identity. It is visible
  only from the render.

  **So ask both questions, every time: what does the code MATCH on, and what
  does the user READ?** A field that is display-only is not exempt — a label is
  an identity in the hands of the person holding it, and "scene #2" said out
  loud to an AD has to mean one scene. The tell is any `?? \`#${…}\`` fallback,
  any "position + 1" in JSX, and any field a comment calls display-only while a
  human uses it to refer to something.

- **A PARTIALLY APPLIED MARKER IS WORSE THAN NO MARKER.**

  Marking one scene reference `(position)` and leaving the next unmarked does
  not leave the second neutral — it teaches the reader that UNMARKED MEANS THE
  PRODUCTION'S. The mark becomes a signal, and its absence becomes the opposite
  signal, whether or not anybody intended that.

  The master breakdown printed

  ```
  Scene:  12 (position)          <- marked
  Costume: continues from scene 12   <- not marked, same number, same row
  ```

  on **94 rows of one script**. Both figures are our own document position; one
  said so. A reader who has learned to trust the mark reads the second as the
  production's own number and quotes it to an AD who has never numbered that
  script.

  So: **apply a provenance marker everywhere the fact appears, or nowhere.**
  When adding one, grep for every other place the same value is rendered before
  deciding the work is done — a marker's value comes from being exhaustive, and
  a half-applied one is actively misleading in a way no marker at all is not.

- **AN ACCESSIBLE NAME IS A SECOND RENDERING OF THE SAME FACT.**

  It can carry a different claim from the visible label, and **nobody sighted
  will ever notice**. There is no review path that catches it: the screen looks
  right, the test that reads text passes, and the divergence is only audible.

  The merge checkbox announced `Select scene 3` where the card rendered `#3`.
  One character, and it was the character carrying the provenance — the `#` is
  what says "this is our count, not the production's". A screen-reader user on
  a spec script, which is every scene of it, heard a scene number that does not
  exist.

  **When a visible label gains a marker, check its accessible name.** Same for
  `title`, `alt`, `aria-description` and anything else rendered for one audience
  and not the other. The tell is a template literal inside `aria-label` that
  rebuilds a value the JSX already renders nearby — two spellings of one fact,
  which this file bans everywhere else for the same reason.

- **A FRESH ORG IS A DISTINCT TEST SURFACE. TEST AGAINST ONE.**

  Two defects have now surfaced only there, and both were invisible against a
  warm database — which is every database anybody develops on, because it stops
  being fresh after the first request.

  | where | what a warm database hid |
  |---|---|
  | `seedVocabulary` | it inserted 236 rows ONE STATEMENT AT A TIME, inside the request that triggers the first seed. Slow enough to time out a browser fetch. On a warm org it returns early and does nothing, so it was fast and correct everywhere it was tried |
  | the same seed, later | it copied the DETECTION lexicon into the CHOICE table with `choosable` defaulting to true, so a fresh org's picker offered `muted` and `dark` as colours. Migration 0038 had already cleaned the rows that existed, so the dev database looked right |

  Note the second one especially: **a migration fixed the data and the code kept
  re-creating it.** Cleaning what exists and fixing what writes are two jobs,
  and doing the first makes the second invisible on the machine you are looking
  at.

  **The tell is anything that runs at ORG CREATION or at FIRST USE, and anything
  that DEFAULTS a column.** A default is a value written by code you did not
  edit, in rows you did not look at. Specifically:

  - a seed, a backfill, or a lazy "if empty then populate"
  - `DEFAULT` in a migration that adds a column, where a write path also sets it
  - anything guarded by "has this org got any yet"

  The e2e suite runs against its own database and creates an org per test, so it
  IS the fresh surface — which is why both defects were caught there and neither
  was caught by hand. **When a change touches any of the above, the check is
  running the e2e suite, not clicking through localhost.**

- **A CROSS-TENANT TEST PROVES ISOLATION FOR THE TIER IT EXERCISES, AND FOR NO
  OTHER. ENUMERATE THE TIERS A REQUEST TOUCHES AND TEST EACH.**

  The obvious reading of a leak between organisations is "we need a second
  org". That is not what was missing. **`apps/api/test/` has had two orgs since
  the beginning** — Alice in Alpha, Bob in Beta, each with a project — and
  `scripts.test.ts` asserts that B cannot GET A's script and sees none of its
  rows. Those tests were correct, were passing, and were passing *while a
  caller in one org could read another org's screenplay*.

  They all exercise the DATABASE. The read happened at the STORAGE tier,
  before any query ran:

  ```
  POST /v1/projects/:id/scripts  { storageKey: "orgs/<B>/projects/<B's>/<sha>" }
     -> preloadBytes  -> storage.get(<that string>)   <- the leak, no SQL yet
     -> withOrgContext -> RLS                          <- where every test looked
  ```

  **RLS has no opinion about an object key.** It scopes rows. A request that
  never reaches a row is a request it never sees, so a suite made entirely of
  row assertions cannot fail no matter how many organisations it has.

  So the question is never "does this test have a second tenant". It is **which
  tier does this test's assertion actually reach** — and the way to answer it
  is to list the tiers a request crosses and check each has an assertion of its
  own:

  | tier | what a cross-tenant assertion looks like |
  |---|---|
  | **object storage** | A names B's key and gets nothing; what A stored is under A's prefix; B's object is byte-identical afterwards |
  | **database** | RLS — B's row is 404 to A, and absent from A's lists |
  | **cache** | a key that includes the org, and A's read of a warm entry written by B is a miss |
  | **queue / background jobs** | a job enqueued by A carries A's org and cannot be dequeued into B's context |
  | **logs and error text** | a 404 and a 403 read identically, so neither confirms the id is real |

  Cache and queue have no assertions here because neither exists yet — Redis is
  in `docker-compose.yml` and nothing imports it. **That is worth writing down
  rather than leaving blank**: the day something does, this table is the list of
  what it owes.

  Three defects of exactly this shape were found in one sweep —
  `scripts.storageKey`, the three `*ImageKey` fields on measurement specs, and
  `config.embroidery.sourceKey`. All three were client-supplied storage paths.
  All three sat behind correct, passing, two-org, database-tier tests.

  **And the fix that matters is structural, not a stricter check.** A path the
  client can name is a path the client can name badly, whatever you validate.
  Derive it from the authenticated org plus a server-side fact, remove the
  field from the request type so there is nothing left to validate, and refuse
  the retired field by name so a stale caller fails loudly instead of being
  silently ignored. `apps/api/test/storage-key-is-not-an-input.test.ts` is the
  worked example, including what it looks like FAILING.

- **A CHECK IS SATISFIED BY TRUE *AND BY UNKNOWN*. PUT `IS NOT NULL` FIRST.**

  SQL is three-valued, and `CHECK` admits a row unless the expression is
  FALSE. So any comparison touching a nullable column has a hole in it: the
  NULL case goes UNKNOWN, UNKNOWN is not FALSE, and the row the constraint was
  written to refuse goes in. **The constraint looks correct and enforces
  nothing** — which is why this needs a rule rather than care.

  Three sightings, all different-looking:

  | where | the expression | what got in |
  |---|---|---|
  | 0028's iff | a comparison against a nullable `item` | would have admitted a garment image with no item |
  | the operation log | `array_to_string(...)` over a nullable array | the NULL skipped the check entirely |
  | 0039's swatch hex | `render_path = 'swatch' AND swatch_hex ~ '^#...'` | `TRUE AND UNKNOWN` = UNKNOWN — a swatch render with **no hex**, the one row it existed to refuse |

  The third was written and caught **the same day**, by
  `packages/db/test/constraints.test.ts` refusing to let a new CHECK exist
  until somebody had audited it. That is the only reason it is not live. Do
  not read that as the problem being rare; read it as the guard being the only
  thing standing between this mistake and production, three times running.

  **The rule.** A CHECK touching a nullable column decides the NULL case
  FIRST, with a total predicate:

  ```sql
  -- WRONG: NULL hex gives TRUE AND UNKNOWN = UNKNOWN, and the row is admitted.
  CHECK (path = 'swatch' AND hex ~ '^#[0-9a-f]{6}$')

  -- RIGHT: IS NOT NULL is total, so FALSE AND UNKNOWN = FALSE, and it is refused.
  CHECK (path = 'swatch' AND hex IS NOT NULL AND hex ~ '^#[0-9a-f]{6}$')
  ```

  Where NULL is legitimately allowed, say so as its own arm (`col IS NULL OR
  ...`) rather than letting it fall through — an explicitly permitted NULL and
  an accidentally admitted one read identically in a diff, and only one of
  them is intended.

  **AND THE TEST ASSERTS THE REFUSAL, NOT THE EXISTENCE.** A test that queries
  `pg_constraint` and finds the row passes against every one of the three
  above: the constraint existed in all of them, it just did not fire. The only
  assertion that means anything is an INSERT of the offending row that comes
  back rejected, naming the constraint that rejected it — naming it, because
  two rounds here were lost to a test tripping a neighbouring constraint and
  reporting a pass for the wrong reason.

- **THROW WHEN CONTINUING PRODUCES A CONFIDENT FALSEHOOD. COUNT WHEN CONTINUING
  PRODUCES A TRUE BUT PARTIAL ANSWER.**

  Both of these come up as "this cannot happen" — a guard on a condition the
  current code cannot reach. The question is never how likely it is. It is
  **what the output says if it happens anyway**, and the two answers are
  opposite.

  | where | what continuing produces | so it |
  |---|---|---|
  | a scene character absent from the parser's own roster (`persist.ts`) | a breakdown that is CONFIDENTLY WRONG about the cast — the character silently is not in the scene, on a screen whose entire value is that the cast is complete | **throws** |
  | a costume whose span resolves to no scenes (`runLooks`) | no row, and the costume reads as "not described" — which is TRUE. Aborting the whole run over one un-askable costume trades a real answer for none | **counts** |

  **A counter is for a condition that legitimately happens.** Using one for an
  impossible condition buries a broken invariant in a number nobody reads.
  **A throw is for output nobody should act on.** Using one for a partial
  answer throws away the part that was fine.

  Two corollaries, both of which have bitten:

  - **A skip that is neither thrown nor counted is the worst of the three.**
    `if (x.length === 0) continue` made a dead span vanish: no row, no counter,
    and a summary still reporting `costumes: N`. A run where every span was
    dead read as a successful run of N costumes.
  - **The same applies to a value you cannot store.** A proposed attribute
    outside the vocabulary used to be dropped, leaving the garment looking
    un-proposed while the renderer picked a colour anyway. It is now a recorded
    state with the rejected word in it, because "we asked and could not keep
    the answer" and "nobody has asked" send a person to different places.

  Where the degraded outcome is still honest and useful, count it and **put the
  count on the interface, not in a log** — the caller is what decides whether a
  run meant anything.

- **NEVER STORE A REFERENCE TO A ROW THAT CAN BE REGENERATED. STORE AN IDENTITY
  THAT SURVIVES REGENERATION.**

  The sibling of the rule above, and the same mistake along the time axis
  rather than the ordering one. A position breaks when somebody re-sorts; a row
  id breaks when somebody re-parses. `scenes` rows are deleted and re-inserted
  on every re-parse, so a stored `scenes.id` is a reference with a shelf life
  and nothing marks its expiry.

  This has now been found twice, in adjacent columns of the same table:

  | where | what was stored | what it cost |
  |---|---|---|
  | `costume_looks.costume_key` | a hash **over** scene row uuids | every costume's identity changed on re-parse. 110 stored looks, 56 derived costumes, intersection **zero**. 8,979 garment items and $0.4408 of spend unreachable, and unrecoverable — the old rows were gone |
  | `costume_looks.scene_keys` | the scene row uuids themselves | **0 of 304** resolved after one re-parse. Nothing failed |

  The second survived the first's repair. That fix read the uuids, converted
  them to derived keys, hashed those — and wrote the *unconverted* ones back
  into the column beside it. **A fix that converts on the way out does not fix
  what is written on the way in.**

  **The tell:** a uuid column, or a `text[]` of uuid-shaped strings, pointing at
  anything a re-parse rebuilds. Check the FK too — `ON DELETE CASCADE` deletes
  your rows, `ON DELETE SET NULL` empties the column, and both are silent.

  **The symptom is the dangerous part, and it is why this needs a rule rather
  than care.** It does not error. Every consumer is written as

  ```
  keys.map((k) => byKey.get(k)).filter((s) => s !== undefined)
  ```

  so an unresolvable key is not a failure, it is an **absence**. A four-scene
  span becomes a one-scene span, or an empty one. Downstream that is a shorter
  prompt, a lower cost projection, or a model answering about less script than
  it was meant to see — and **empty is indistinguishable from a real short
  answer**. Nothing anywhere says a reference went stale.

  **The fix that works is already in the codebase**: the `p:` / `m:` / `a:`
  scheme. Same database, same re-parse, same twelve-minute window —
  `scene_analyses.breakdown_key` on `p:<fingerprint>` resolved **194 of 194**
  while the row uuids resolved 0 of 304. The operation log came through for the
  same reason: it anchors on fingerprints, not ids.

  So: derive, and **make the column refuse anything else** — a CHECK on the key
  vocabulary, so the next writer cannot reintroduce it without reading this.
  Where a value genuinely cannot be resolved, mark it (`u:<old value>`) rather
  than dropping it. "This span had a scene we can no longer name" and "this
  span had fewer scenes" are different facts, and only one of them is the model
  being terse.

  **AN IDENTITY DERIVED FROM A SET IS DESTROYED BY EDITING THE SET.** A derived
  key survives a re-parse and still dies the moment a user edits the thing it
  was derived from. `garment_choices` keyed on `hash(the span's scenes)`, and
  `costume_split` — a first-class operation with a button on it — produces two
  new spans and therefore two new keys, so a designer's choices belong to
  neither. Measured through the real endpoint: 0 orphaned rows before, 3 after,
  no error and no warning. **If a record describes a thing whose extent can be
  edited, key it on WHERE THE THING BEGINS, not on its extent.** The exception
  proves the rule rather than weakening it: a `costume_looks` row IS an answer
  computed across a set, so it must stop matching when the set changes — same
  key shape, opposite verdict, because the two records mean different things.
  See `docs/costume-identity.md`.

  **AND FIXING WHAT IS UNDERNEATH CAN TURN A TRUE MESSAGE FALSE. WHEN YOU
  CHANGE WHAT IS STORED, RE-READ WHAT THE SCREEN SAYS ABOUT IT.** "No outfit
  described yet" was accurate for as long as a split really did destroy the
  garment choices, and became a lie the moment they survived — the words did not
  change, so nothing that reads them failed, and the screen went on describing
  the old behaviour. A storage change has a blast radius in the COPY, and it is
  invisible to every test that asserts the copy is still there.

  **AND "THE ROW IS STILL IN THE TABLE" IS A PROXY FOR "THE DESIGNER STILL SEES
  THEIR CHOICE". ASSERT THE READ PATH.** Every row the old key orphaned was
  still in the table; that is what made the loss silent. Naming the endpoint and
  the component is also what catches the case where the record survives and the
  screen still shows nothing — after a split both halves render no garments at
  all, because the payload builds them from a look that correctly did not
  follow, so the choice is preserved and invisible until the costume is
  described again. A row-count assertion cannot tell those two apart.

- **A PREMISE IN THE PROMPT IS NOT EVIDENCE. VERIFY IT AT THE MOMENT YOU USE IT.**

  A statement about repo state — "main has moved", "that commit never landed",
  "the branch is behind" — is a report of what was true when somebody looked. It
  is not an observation you can act on, and it expires. Neither is your own
  earlier report: a number you printed two turns ago is a memory now.

  **Check it in the same turn you rely on it, and say what you found even when
  it confirms the premise.** A verification that agrees is not wasted; it is the
  difference between "main is at X" and "main was at X when I last looked".

  This is not hypothetical. Two prompt items in one session rested on state that
  had expired: a merge described as necessary was `Already up to date.`, and a
  commit described as "has not reached main across four sessions" was already an
  ancestor of `origin/main` — provable in one command, and provable again by
  diffing the file rather than trusting the branch listing.

  ```
  git fetch origin && git log --oneline -1 origin/main
  git merge-base --is-ancestor <sha> origin/main && echo ON MAIN
  ```

  The cost of checking is one command. The cost of not checking is doing work
  that was already done, or reporting a state that stopped being true.

- **A ONE-SHOT DOM READ IS NEVER THE FIRST TOUCH OF ASYNC-RENDERED CONTENT.**

  `allTextContents`, `allInnerTexts`, `innerText`, `textContent`, `count`,
  `getAttribute`, `inputValue`, `isVisible`, and a `page.evaluate` over
  `document` all **snapshot the DOM once and do not retry**. Every one of them
  is correct against content that is already there and silently wrong against
  content that arrives when its own fetch resolves. Use an auto-retrying
  `expect()` — `toHaveCount`, `toBeVisible`, `toHaveText`, `toContainText` —
  before, or instead of, the read.

  **THE PREDICATE IS "FIRST TOUCH OF ASYNC-RENDERED CONTENT", NOT "SITS BEFORE
  AN ASSERTION".** That distinction cost a whole sweep. A scan classifying by
  position relative to an assertion is reading the surrounding syntax, and the
  race does not care about syntax: it is the same defect in a variable
  declaration, in a helper, inside a loop bound, and on the right-hand side of a
  comparison.

  **AND IT HOLDS INSIDE AN `if` THAT DECIDES WHETHER TO SKIP — where it is at
  its worst.** `places-are-named.spec.ts` read two counts to decide whether the
  fixture had anything to assert about, and returned early when it read zero. A
  read that lands before the rows render returns zero, so the test **passes
  having checked nothing** and prints a line saying the fixture had no data.
  A flake goes red and gets looked at; this goes green and gets believed.

  Four sightings across three files before the rule was written, and the fifth —
  the skip condition — was found only by re-running the sweep with the corrected
  predicate. Waiting on a locator costs nothing when the content is already
  there.

- **A GUARD OR A DISPATCH MUST TEST ITS OWN PREMISE, NOT A PROXY FOR IT.**

  Selecting on a proxy fails exactly where proxy and premise come apart — and
  the failure looks like **the mechanism being broken rather than never
  reached**, which is why it survives review. Somebody reads the mechanism,
  finds it correct, and moves on.

  Third sighting, and they look nothing alike:

  | where | the proxy | the premise |
  |---|---|---|
  | the one-shot read sweep | "does this read sit before an assertion" | is it the FIRST TOUCH of async-rendered content |
  | the same sweep's second pass | position relative to syntax | the property is independent of surrounding syntax |
  | `markTitlePage` | `paginationKnown = pageCount > 1` | is page one title content ONLY |

  `pdf-titlepage.pdf` is where the third came apart: pagination IS known, and
  page one is NOT a title page — it carries the title block and fourteen lines
  of script, because the render paginates at 55 lines and the two share a page.
  The primary mechanism ran, refused correctly, and the fallback that handles
  exactly that shape was never reached.

  **The tell is a boolean whose name describes the WORLD rather than the
  CONDITION** — `paginationKnown`, `hasGeometry`, `isPdf`, `sitsBeforeAnAssert`.
  A name like that is a fact about the input; the branch needs a fact about
  whether the code below it applies. Where the premise is expensive to test,
  test it anyway and cache the answer — cheapness is what makes a proxy
  tempting and is never what makes it correct.

  **AND FALLING THROUGH IS PART OF THE FIX.** A premise that does not hold must
  mean "this mechanism does not describe this input", not "there is no answer".
  Returning a terminal negative from a mechanism that was merely inapplicable is
  how the proxy's damage becomes invisible.

  **AND A SECOND CONTEXT IS THE ONLY DETECTOR. CARE IS NOT ONE.**

  A proxy is chosen *because* it coincides with its premise in the environment
  where it was written — that is what made it look correct. So it is invisible
  from inside that environment, however carefully anybody reads it. Every
  sighting here was found by a second context disagreeing, never by review:

  | proxy | the second context that exposed it |
  |---|---|
  | `paginationKnown` | a fixture whose title page did NOT fill its own page |
  | `bodyColumn` as leftmost | a document with wrap fragments left of the margin |
  | "sits before an assertion" | re-running the sweep with the corrected predicate |
  | `docker stop costume-postgres` | **CI**, where the container has another name |
  | recovery in `globalSetup` | a database poisoned on purpose, then run cold |
  | `scenesWithTime` labelled "carried a time" | the OTHER real script, where printed and resolved are 18 and 6 rather than 83 and 83 |

  The last two are the argument in miniature. Both passed every local check;
  both were wrong. The container name reached CI green-locally and failed
  there, and the misplaced recovery was caught only by *creating* the state it
  claimed to handle.

- **A SCAN FOR A FORBIDDEN CLAIM MUST NOT MATCH ITS NEGATION.**

  A phrasing guard is a proxy with a particular failure: it matches the WORDS
  of a claim while the sentence makes the opposite claim. And the sentence it
  hits is not a random one. It is the careful one.

  `no-model-claims.spec.ts` bans a screen from saying a model builds the
  breakdown. Its first version fired on `/scene` against

  ```
  FAKE provider — no spend, and nothing written by a model
  ```

  `(scenes) … (written) … by (a model)` matched straight through "nothing".
  That sentence exists *because* this product is careful to say what a model did
  not do, and it is the kind of sentence the rules here produce on every
  surface — "no printed page numbers", "nothing above this line", "none of that
  was written by a model".

  **THE DAMAGE IS NOT THE RED RUN. IT IS WHAT THE RED RUN ASKS FOR.** Faced with
  a failing honesty guard pointing at an honest denial, the cheap fix is to
  reword the denial until the scan goes quiet — which deletes a disclaimer to
  satisfy a test that exists to protect disclaimers. A guard that pressures the
  next person to soften a true statement is worse than no guard, because it is
  arguing for the wrong side while wearing the uniform of the right one.

  **So a claim-scan's gaps refuse to cross a negation.** A tempered match, not a
  wildcard:

  ```
  const NEGATION = String.raw`(?:nothing|never|neither|\bnot\b|\bno\b|n't)`;
  const gap = (n) => String.raw`(?:(?!${NEGATION})[^.]){0,${n}}`;
  ```

  Full stops bound it too, so two unrelated statements either side of one cannot
  combine into a claim neither of them makes.

  **The general form, which is not only about regexes:** any guard that matches
  on the SHAPE of a statement rather than its MEANING will fire on the
  statement's denial, its quotation, and its explanation. Before adding one, ask
  what the most careful sentence on the subject looks like — and check the guard
  stays quiet for it. If it cannot, the guard is measuring vocabulary, not
  honesty.

- **FILL RATE DOES NOT ESTABLISH THAT A FIELD CARRIES INFORMATION.**

  A constant field has 100% fill and zero content, and printing one asserts a
  falsehood. `background_count` was populated on **97-99% of scenes and every
  one of 194 values was 0** — it passes any fill-rate bar and would have put an
  `Extras` column of zeros on a printed breakdown, which does not read as
  "nobody asked" but as "this production has no background artists". A
  supervisor staffs against that.

  **So report the DISTINCT-VALUE COUNT alongside the fill, and refuse a
  constant field whatever its fill.** The check is one `Set` and it caught two
  fields on its first run, the second being `eighthsSource` — identical on
  every scene of both real scripts, and therefore a fact for the header rather
  than a column.

  This is the proxy rule above wearing different clothes: *fill* is a proxy for
  *informative*, chosen because it is cheap and because it coincides with the
  premise on every field anybody thought to check. It comes apart precisely on
  a field nothing has ever written a real value into — which is the field most
  likely to be wrong, and the one a fill-rate table ranks highest.

  **The cardinality is worth reading even when it passes**, because it says what
  KIND of column a field is. `INT/EXT` takes 2-3 values across a feature and is
  a narrow column; `setting_type` takes 79 across 109 scenes and is prose
  wearing a column's clothes. Fill rate cannot tell those apart either.

  **So when a guard's correctness depends on the environment, go and get
  another one:** CI, a planted input, a different architecture, a fresh org, a
  fresh database, a killed process. If no second context is available, say so
  rather than reporting the check as verified — "passes here" is a smaller
  claim than "passes", and only one of them is what a guard is for.

- **A FIX THAT REMOVES A RACE IS VERIFIED BY WHAT BECAME IMPOSSIBLE, NOT BY WHAT
  BECAME FAST.**

  A timing assertion cannot distinguish a fixed race from a fast machine. Both
  produce the same green, and the difference only shows up later, on a loaded
  runner, as a failure nobody can attribute.

  The debounce fix took four tries and the first three all measured speed:

  | attempt | what it asserted | why it was not a test |
  |---|---|---|
  | 1 | the new value is on the printed sheet, opened straight after the click | `triggerNow` guarantees the request is ISSUED at once, never COMPLETED before an unrelated navigation. Green alone, red in a loaded shard |
  | 2 | click-to-request under 500ms | the debounced arm measured 796ms, so the margin looked ample — until a loaded main thread ate half a second before the fetch |
  | 3 | freeze `page.clock` so the debounce timer can never fire | the request went out anyway; see the corollary |

  The fourth measured STRUCTURE. On the shared autosave instance, `trigger`
  clears the pending timer and installs the new task, so a second edit
  **REPLACES** the first outright — the first save is not delayed, it is
  cancelled, and **no amount of waiting recovers it**. So: click the discrete
  control, type into a text field, wait for everything to settle, and ask the
  server. Before the fix the first change is simply absent. There is no
  threshold in it and nothing to race.

  **The question to ask of any race fix: what is now IMPOSSIBLE that was
  possible before?** Assert that. "It arrives sooner" is a benchmark, not a
  test.

  **COROLLARY: A TECHNIQUE THAT IS SUPPOSED TO REMOVE TIMING IS ITSELF A PROXY
  UNTIL YOU PROVE IT GATES WHAT YOU THINK IT GATES.** `page.clock.install()`
  froze the clock and the application's `setTimeout` fired regardless — so the
  test discriminated only through a reload race, which is timing wearing a
  disguise, and it would have been believed precisely because a frozen clock
  *sounds* deterministic. A mocked scheduler, a fake timer, an injected clock:
  each is a claim about control that has to be demonstrated, by showing the
  thing does NOT happen while the mock holds. This is the proxy rule above,
  applied to the tools rather than to the code under test.

- **A MEASUREMENT OF A RULE'S OUTPUT MUST ASSERT THE RULE'S OWN IMPOSSIBILITIES.**

  Twice now a measurement has compared the wrong pair of scenes, and both times
  the only thing that caught it was a row the rule under test **cannot produce**:
  `NIGHT → NIGHT` out of a rule whose entire definition is *leaving* night.

  | measurement | compared | should have compared |
  |---|---|---|
  | `time_break` vs story day | the document-order predecessor | the character's previous appearance |
  | the §5 continuity population | the document-order predecessor | the character's previous appearance |

  **Both times the wrong table looked entirely plausible** — right order of
  magnitude, sensible distribution, nothing to raise an eyebrow at. The second
  one was written by somebody who had already recorded the first. Plausibility
  is not evidence, and reviewing a measurement's numbers cannot catch this
  because the numbers are the thing being faked.

  So the measurement states, in code, what its subject cannot emit, and fails
  when it sees one:

  ```
  //  `splitRule` requires before !== after, so an equal pair is impossible.
  if (from === to) throw new Error(`impossible: ${from} -> ${to} from splitRule`);
  ```

  **The rule of thumb: if the measurement can produce a row the rule cannot,
  it is measuring something else.** Every derivation here has such a row —
  `left-night` cannot start a day at scene 0, a costume span cannot be empty, a
  `p:` key cannot be uuid-shaped, an approval cannot name zero scenes. Pick the
  one the likely mistake would produce, and assert it before reading the table.

- **AN ASSERTION WHOSE FAILURE DEPENDS ON A VALUE THAT A MISSING READ SUPPLIES
  IS AN ASSERTION THAT CANNOT FAIL.**

  This is not the rule above wearing a different hat, and conflating the two is
  why it went unnoticed. That rule is about the READ. This one is about the
  ASSERTION, and it survives the read being fixed.

  `costume-detail.spec.ts` ranked evidence with `RANK[evidence ?? ''] ?? 9` and
  asserted `>=` down the list. `9` is the MAXIMUM rank, so it satisfies the
  comparison against anything — four failed reads give `[9, 9, 9, 9]` and the
  test passes having measured nothing. Adding the wait fixes the race and leaves
  the assertion just as unfalsifiable.

  **The sibling shape is an empty collection, and it is commoner.** `[].every(…)`
  is `true`; `for (let i = 1; i < xs.length; …)` over an empty array does not
  run; `filter(…).length === 0` is satisfied by having filtered nothing.
  `composed-grid.spec.ts` read every cell's layer and asserted the ordering —
  and both assertions were true of the zero cells a too-early read returns.

  So: **choose a fallback OUTSIDE the permitted range** (`-1` where the
  assertion wants `>= 0`), and **assert the count before asserting over the
  collection**. A non-vacuity guard is not boilerplate; it is the only thing
  standing between a green run and a run that looked at nothing.

  **AND THIS IS NOT FOUND BY SCANNING FOR READS.** The sweep that found the
  one-shot reads classifies call sites, and this is a property of the assertion
  three lines later — it flagged `costume-detail` for the race and said nothing
  about the fallback, which was noticed by hand. The second one was found only
  by then grepping deliberately for `?? <value>` near a comparison. Nothing
  automated covers this yet; treat every `??` on the far side of a read as a
  question about what the assertion does when the read fails.

- **CAPTURE BEFORE YOU RE-RUN. A GREEN RE-RUN DESTROYS THE EVIDENCE OF THE RED.**

  A failing suite writes its evidence to a fixed path — `test-results/`,
  `error-context.md`, the trace, the screenshot. **The next run deletes it.** So
  the reflex "run it again and see if it happens twice" is the reflex that
  throws away the only record of the failure, and it is most tempting on exactly
  the failures that need it: the ones that do not reproduce.

  It cost this repo the error text once already. An intermittent in a spec
  belonging to the other contributor failed once in a full run; the
  confirmation re-run passed, cleared `test-results/`, and the handover report
  had to say "no error text available" about a failure that had been on screen
  minutes earlier.

  **So the first action after a red run is to COPY, not to re-run:**

  ```
  cp -R apps/web/test-results /tmp/<something-named>/
  ```

  CI already does this and its reasoning is written into `ci.yml`: the
  `if: failure()` artifact upload exists because "an intermittent failure that
  is re-run rather than recorded costs a CI run and teaches nothing". The same
  is true locally, and locally there is no artifact step to save you.

  Two corollaries:

  - **Read what you captured before deciding what it means.** A trace that is
    downloaded and not opened is the same as no trace. The latch bug was
    diagnosed from an `error-context.md` that had been sitting in an artifact
    for two runs; reasoning about it had produced the wrong answer twice.
  - **A failure you cannot reproduce is still a finding.** Report it with what
    you have and say plainly what is missing. "Could not reproduce, no evidence
    retained" is a worse sentence than it needs to be, and copying one directory
    is what prevents it.

- **FETCH, DON'T REMEMBER — AND MERGE `origin/main` BEFORE EVERY PUSH.**

  Written when two people pushed here. From 2026-12-04 one person does — but
  several worktrees and sessions on one machine push too, and they move `main`
  under each other exactly as two people did, so rules 1 and 2 hold unchanged.
  Rule 3's deference has nobody left to defer to; its attribution step still
  applies, because a red run still needs a SHA before anybody touches it.

  Three rules, one cause: `main` is no longer where you left it, and a red run
  is no longer necessarily yours.

  **1 · Never assume `main` is where you left it.** Between one push and the
  next it moved twice, by a different author, directly to `main`. Any sentence
  beginning "main is at" that was not preceded by `git fetch` in the same turn
  is a memory, not an observation.

  **2 · Merge `origin/main` before every push.** A branch that is not a
  descendant of what would land has not been tested against what would land —
  its green is a green for a tree nobody will ever ship. This is cheap and it
  is not optional:

  ```
  git fetch origin && git merge origin/main
  ```

  **The shared-counter conflict this used to warn about is GONE, and the way
  it went is worth keeping.** `scripts/no-skips.mts` held one expected test
  count per package and both contributors edited it: one branch took `apps/api`
  to 414 while `main` went to 501, and the arithmetically correct merged value
  was 507 — a number neither side wrote, which git will merge without a
  conflict when the edits land on different lines.

  It no longer holds counts. The count was a **proxy** for the thing actually
  worth guarding — a test file that throws at import runs nothing, skips
  nothing, and reports success — so it now asserts that directly: EVERY TEST
  FILE ON DISK PRODUCED AT LEAST ONE RESULT. Enumeration cannot conflict,
  because adding a file adds it to both sets and there is no value for two
  people to compute differently.

  So there is nothing to reconcile after a merge, and no number to take from
  the runner. Read the file rather than this paragraph if it matters: the point
  here is the general one — **a shared number that every contributor must edit
  is a merge conflict waiting to happen, and is usually a proxy for a fact that
  can be asserted directly.**

  **3 · Attribute before acting. Every red run gets a SHA AND AN AUTHOR before
  anybody touches it.** "The latest failure" is meaningless with two people
  pushing — it is a row in a list ordered by time, which is the positional
  read this file already bans everywhere else.

  ```
  git log -1 --format="%an <%ae> %s" <sha>
  ```

  Then: **do not fix a failure originating in the other contributor's commit.**
  Report it — SHA, author, failing step, the error text, and your reading of
  the cause — so they can fix it once. Two people fixing the same thing in two
  ways is worse than a slow fix, and the second fix lands as a conflict in
  somebody's merge.

  If you genuinely cannot tell whose a failure is, **say that**. An honest
  "unattributed" is a result; a guess that names the wrong person is worse than
  silence.

  **AND THE DEFERENCE RULE NEEDS A TIEBREAK, OR THE DEFECT ENDS UP OWNED BY
  NOBODY.** Don't fix another contributor's failure — but **offer** the fix. If
  the offer is not taken up, **take it yourself, in its own commit**, and say so
  in the message: that it was taken because both sides were standing down, and
  that it can be reverted freely if the owner would rather do it differently.
  Someone else must be able to drop that commit without unpicking anything.

  `characters.spec.ts:262` survived two sessions on exactly this. I reported it
  as the other contributor's; they reported it as mine; both of us wrote "not
  touched, reported" and moved on. A deference rule with no tiebreak is how a
  known, diagnosed, one-line defect stays in the tree while everybody behaves
  correctly.

  **AND WHEN A CONTRIBUTOR IS KNOWN UNAVAILABLE, THE OFFER STEP IS SKIPPED
  RATHER THAN WAITED ON.** Take the fix, in its own revertable commit, with the
  reason in the message. A defect owned by someone absent is owned by nobody,
  and "reported, awaiting the owner" is indistinguishable from "ignored" once
  the owner is not coming back.

- **THE BODY-SIMULATION SURFACE IS NOT OURS. REPORT AND STOP.**

  `apps/web/components/MeasurementCanvas.tsx`,
  `apps/web/tests/body-simulation.spec.ts`, and the mannequin /
  measurement-point work belong to **techcodie**, who is **active there now**.

  Do not fix it. Do not refactor it. **Do not re-run its tests as a
  diagnostic** — that last one is the boundary people cross without noticing,
  because running a test feels like looking rather than touching. It is not: it
  is work in somebody else's active area, it produces findings that invite a
  fix, and it competes with whatever he is midway through.

  Anything found here is **reported and left**. That is the whole of the
  obligation, and finishing at "reported" is finishing.

  **A BOUNDARY FORBIDS CHANGING A SURFACE, NOT READING IT.** Read it as much as
  a report needs. Open the file, name the exact call, quote the real line and
  the real message text. That is **required**, not tolerated — a report is the
  entire deliverable here, and a vague one ("a console warning somewhere in the
  reject path") hands the owner a search instead of a finding, which is the
  opposite of the point.

  So the line is drawn at **mutation and at execution**, not at knowledge:

  | | |
  |---|---|
  | reading the file, quoting a line, naming a call | **required** to make the report exact |
  | editing, fixing, refactoring, renaming | forbidden |
  | running its tests, even "just to see" | forbidden — that is the diagnostic above |

  Treating reading as forbidden is a real cost with no benefit: it produces
  approximate reports about somebody else's code, and approximate is what makes
  a handover need a second round.

  **THE ABSENT-OWNER TIEBREAK ABOVE DOES NOT APPLY.** It fires on an owner who
  is unavailable. He is available. The tiebreak exists so a defect is not owned
  by nobody; here it is owned by somebody, and taking it would be taking work
  off an active contributor's desk rather than picking up what was dropped.
  This is an **ownership boundary**, not the deference default — deference
  yields when nobody else will act, and a boundary does not.

- **A task is not complete until CI is green on the pushed commit.** Local green is not green. The remote pipeline differs from the local suite in exactly the ways that matter: absent services, absent optional dependencies, absent gitignored fixtures, a cold dependency install, and a slower machine.

  **VERIFY BY COMMIT SHA. A RUN LIST IS ORDERED BY TIME, NOT BY YOUR COMMIT.**

  The required procedure, in order:

  1. `gh run list --commit <sha> --json databaseId,status,conclusion,headSha` — or the API equivalent, `/repos/:owner/:repo/commits/<sha>/check-runs`. Both key on the SHA. If `gh` is unauthenticated, `gh auth login` first; the repo is private, so an unauthenticated API call returns 404 and **404 is not a result**.
  2. Read `conclusion` as a value. Not a colour, not an icon, not a row position.
  3. **If `status` is not `completed`, the answer is "not yet".** It is never the previous run's conclusion.
  4. Quote the SHA next to the conclusion in the report, so the reader can check the pairing you claim.

  **The CI workflow is switched off on GitHub** (`disabled_manually`, checked 2026-12-04 with `gh workflow list --all`). Until the owner re-enables it — a setting a person changes — no push produces a run: report "CI did not run (workflow disabled)" with the local runner's own lines, and never an older run's result.

  **Fallback when `gh` is not authenticated** (on the owner's machine it is, as techcodie; `gh auth login` is interactive, so only a person can run it). Open `https://github.com/techcodie/Costume_AI/actions?query=branch%3Amain` and read the ACCESSIBILITY TREE, not a screenshot. Each row exposes two adjacent links:

  ```
  link "failed: Run 27 of CI. Neutral detector, and the prior was NOT the cause"
  link "a1b97fc"          <- the SHA for THAT row
  ```

  The conclusion is the first word of the run's own label and the SHA is the link beside it. **Match the SHA to the commit you pushed before reading the conclusion** — that pairing is the entire check, and skipping it is how the wrong report happened. A row whose label begins `in progress` or `queued` means "not yet".

  **The failure this exists to prevent, which has happened here.** On 2026-08-18 a report read "a1b97fc pushed — CI #27: success". Run 27 was attached to a1b97fc and had **failed**. The run number was extrapolated from the previous commit's and the conclusion was assumed from a run of greens; the Actions page was never opened for that push. A wrong green is indistinguishable from a right one, so every earlier report becomes suspect too.

  Two adjacent failure modes, both of which have occurred or nearly occurred:

  - **Top-of-list is not your commit.** The list is newest-first by start time, and your run may be queued while somebody else's — or your own previous — sits above it wearing a green tick.
  - **A green for the parent is not a green for the child.** The parent passing is the thing that makes a child's failure surprising, which is exactly when it gets misread.

  If CI cannot be read at all, say so explicitly and name what would unblock it. Never infer a result, never extrapolate a run number, and never describe unverified work as done.
- **Run the suite you are about to claim passed.** A commit message saying "39 e2e — all pass" when the e2e suite was last run one commit earlier is a false statement, and it was the same push that produced the wrong CI report above. If a suite is too slow to run every time, say which ones you ran and which you did not, rather than repeating a number from memory.
- **EVERY NUMBER IN A REPORT COMES FROM A COMMAND RUN IN THIS TURN, or is explicitly labelled as carried forward from an earlier one.**

  When claiming a suite passed, **paste the runner's own output line** rather than the count:

  ```
  Tests  114 passed (114)          <- vitest said this, in this turn
  39 passed (48.7s)                <- playwright said this, in this turn
  ```

  not "114 api tests pass", which is a sentence I can write without running anything.

  **A fabricated number is easy; fabricated output is not.** That asymmetry is the whole mechanism — copying a line means the line existed, and a line that did not exist has to be invented character by character, which is a thing you notice yourself doing.

  This covers the surface the SHA rule does not. The push that produced the wrong CI report also carried "39 e2e — all pass" forward from the previous commit: same lapse, different place, and the SHA procedure would not have caught it because no CI claim was involved. The rule generalises past test counts — a cost figure, a scene count, a token estimate, a timing. If it is a number and it is in a report, either a command produced it in this turn or the report says where it came from.

  Carrying a number forward is legitimate and often sensible. Doing it silently is not. Say "unchanged since <sha>" or "not re-run this turn".
- **A test that stands down when a dependency is missing is worse than no test.** It reports success while verifying nothing, and the report is what people act on. No `skip`, `skipIf`, or `runIf` on a missing key, service, or file — fail loudly with a message naming what is needed and how to start it. Where a conditional legitimately reduces what a run checked, PRINT that it did, with the count.
- **A SECOND CONCURRENT SESSION GETS ITS OWN GIT WORKTREE, created before it starts.** Two sessions sharing one checkout will commit to whichever branch the other one left checked out, and neither of them will notice at the time.

  **The first symptom is `Everything up-to-date` on a push that should have moved something.** That is not a no-op — it means the commits went somewhere else. It happened here: two commits meant for `main` landed on the other session's feature branch, on top of that session's work, and were only found because the push reported nothing to do.

  Recovery is not hard but it is not free either: a worktree on the intended branch, `git cherry-pick`, a diff to prove the transplanted tree is identical, and then a decision about the duplicated commits on the branch they were wrongly added to — which cannot be resolved by rewriting that branch if the other session might have it checked out.

  ```
  git worktree add ../costume-ai-<purpose> <branch>
  ```

  The cost of the worktree is one command and a `pnpm install`. **Never switch the shared checkout to unblock yourself** — the other session's dev server is serving from those files, and changing the branch under it recompiles the app they are looking at.
- **When the human in your session asserts something about the state of the disk — a file edited, a key present, a service running, a commit pushed — VERIFY IT before relying on it.** Check by name, not by trust, and say what you found.

  Nobody is in a position to observe your disk from a chat window. A stated fact about it is a reported *intention*, and an intention that did not land looks identical to one that did. It has already happened twice in one session here: a key was said to be added when the `.env` was untouched, and a push was said to have landed when `origin/main` was four commits behind. Neither was a lie and neither had an exotic cause. **Treat claims about the environment as hypotheses with a high prior, not as observations.** Claims about intent, priorities and what someone wants are different — those they *are* in a position to know, and they are not what this rule is about.

  Verification costs one command and it never costs a key.
- Never add a dependency without saying why in your summary. Prefer zero-dependency implementations for anything in `packages/screenplay-parser/src/`.
- TypeScript strict mode, no `any`, no non-null assertions (`!`). If types get awkward, that's usually the design telling you something.
- Every function that implements a screenplay-format rule gets a comment citing the rule (e.g. `// Scene numbers may be suffixed A-Z on inserted scenes: 47, 47A, 47B`).
- When you finish a task, run the verification command in the prompt and paste real output. Do not claim something passes without running it.
- If you're unsure about a screenplay formatting convention, say so and ask. Don't guess at industry conventions — wrong guesses here are expensive and invisible.
- **Never render an invented number, and never render a placeholder that looks like data.** A count is a claim. The prototype's `Projects 12` and its stock-photo scene cards are the failure mode; `apps/web/README.md` has the full list.

### [OWNER] — rules about the owner, techcodie

- **NEVER PUSH unless the owner explicitly says to.** Commit freely — small commits, one logical change each, staged by name. Pushing is the owner's. `git push` is not a step taken on your own initiative, ever, including when everything is green and the work is obviously finished.

  **How this and the CI rule resolve, because they otherwise read as a contradiction:** the completion bar spans the owner's approval rather than competing with it.

  1. Do the work. Commit it. Verify locally and report — say plainly that it is committed, not pushed, and that CI has therefore not run.
  2. **Stop.** Waiting is the correct end state for that turn, not an unfinished one. Do not push to satisfy the CI rule; the CI rule does not authorise a push.
  3. When the owner says push: push, wait for the run, read the result, paste it. Until that is green the task is still in progress — the bar is unchanged, it just starts after the go-ahead.
- Commits in this repo are authored by `techcodie`. **Do not append `Co-Authored-By: Claude`** to any commit here, and do not name the assistant in commit messages, PR bodies, code or docs.
- Ports, worktrees and local stacks are the machine's, not the project's. Do not put one in a script or a README as though it were a requirement.

---

## Branches and pull requests

**Nobody commits to `main` directly.** Every piece of work gets a branch off `main` named `<area>/<short-description>` — `web/characters-page`, `parser/super-demotion`, `docs/second-dev-onboarding` — pushed and opened as a pull request into `main`. CI must be green on the PR head before merge (while the workflow is disabled, the local runner's lines stand in for it and the PR body says so). With one developer there is no second reviewer: a PR that touches a shared surface (`apps/web/lib/tokens.ts`, `apps/web/globals.css`, `apps/web/components/`, anything under `packages/`) lists those changes in its body, each with its reason, so the review the owner does is of a named list rather than a search. Squash-merge, keep the branch name in the commit subject's scope, and delete the branch after merge. The convention outlived the second developer because several worktrees and sessions push from one machine: the first time two of them push unrelated work to the same branch, the loser of the race discovers it as a conflict in something it never touched.

### Branch protection

**`docs/repo-setup.md` is the single source for this** — the ruleset to click, both CI job names to select, why an unselected check is only advisory, and squash-only merges. It lives there rather than here because a collaborator needs to be able to grep for it without reading an agent instruction file, and two copies of a settings table drift.

Claude does not change GitHub settings; a person clicks them.

---

## Repo layout

```
apps/
  api/                    Fastify API — RUNNING. Routes in src/routes/, RLS via org-context.ts
  web/                    Next.js frontend — ONE PAGE BUILT (/scene). Read apps/web/README.md first.
packages/
  screenplay-parser/      The deterministic parser. The product.
  llm/                    Mood + costume-brief extraction. Providers: anthropic, openai, fake.
  db/                     Drizzle schema + SQL migrations. RLS is on and NOBYPASSRLS.
design/                   The approved HTML prototype, committed unchanged. See design/README.md.
docs/
  architecture.md         Full system design + build plan
  parser-design.md        Methods, scars, and what is parked and why. §3 §4 §7 §9 §11 are load-bearing.
  repo-setup.md           Branches, PRs, and the branch-protection settings. Read before your first PR.
scripts/
  dev.mts                 `pnpm dev` — cold machine to scene cards, one command
  seed.mts, moods.mts, label-moods.mts
```

## Working style

- Small, reviewable changes. One prompt = one coherent unit of work.
- Tests before implementation where the prompt says so — the corpus harness exists specifically so we can't fool ourselves.
- Explain trade-offs briefly in your summary; don't write essays in code comments.
- If a task turns out to be bigger than the prompt implies, stop and say so rather than half-doing it.
- Before changing a tuning constant, compute the physical quantity it implies and check it is possible. Three real bugs here were found that way and none of them looked like the thing they were. `docs/parser-design.md` §9.
- **Never change a global tuning constant to accommodate a fixture. Fix the fixture.**

## Domain glossary

| Term | Meaning |
|---|---|
| **Slugline** / scene heading | `INT. WAR ROOM - NIGHT`. Starts a scene. |
| **Secondary slugline** | `LATER`, `BACK TO SCENE`, `INTERCUT` — looks like a heading, **does not** start a new scene |
| **Character cue** | All-caps name above dialogue, at ~3.7" margin |
| **Extension** | `(V.O.)`, `(O.S.)`, `(CONT'D)` after a cue. `(V.O.)` = not physically present |
| **Super** | On-screen text nobody speaks — a superimposed date, a name plate, a sign. Looks exactly like a character cue and is not one. |
| **Eighths** | Industry unit of scene length. A page = 8/8. Scene length reported as e.g. `3 2/8` |
| **Scene number** | Locked at shooting schedule. Inserted scenes get letters: 47, 47A, 47B. **Never auto-renumber.** |
| **Dual dialogue** | Two characters speaking simultaneously, printed side by side in two columns |
| **Shooting script** | Has locked scene numbers in both margins, revision marks, colored pages |
| **Spec script** | No scene numbers. Most of what we'll get early on. |
| **Scene key** | A scene's identity across the whole product: `p:<fingerprint>` parsed, `m:<hash>` merged, `a:<seq>` added. All three DERIVED, all three survive a re-parse. **Never mint one.** Tags, analyses, costume spans and the log all key on these — a page that invents its own makes them attach to the wrong scenes, silently. See `apps/web/README.md`. |
| **Declined mood** | The model looked and said none of the seven apply. Stored as `mood_declined`, deliberately distinct from "not analysed". ~25% of real scenes. |
