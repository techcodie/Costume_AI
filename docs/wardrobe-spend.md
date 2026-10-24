# Wardrobe spend — a spec, not an implementation

**Status: AMENDED 2026-09-30, IMPLEMENTING. V1 RECORDS INVOICES ONLY.** This is
a specification for `packages/**`, which is Ritik's area; it is written to be
read and argued with, and the implementation on `feat/wardrobe-spend` is a
proposal rather than something to merge.

### Amendment, 2026-09-30 — what the Gate 0 review found

The first version of this document was written in one sitting and reviewed by
nobody. A review before implementation found a real defect, and it is recorded
here rather than quietly corrected:

> §9 promised a readout — *"commitments outstanding — agreed, not yet
> invoiced"* — that the object model in §2.2 cannot compute. There was no
> settlement link: nothing tied an invoice to the commitment it fulfils or a
> payment to the invoice it settles, and the words `settle` and `fulfil`
> appeared nowhere in the document.
>
> Worse, three kinds in one table with no rule against aggregating them meant
> `SUM(amount_minor)` turned one ₹50,000 coat — recorded as a purchase order,
> then an invoice, then a payment — into ₹1,50,000. The document carried an
> emphatic rule against combining rupees with dollars (§3) and no rule at all
> against combining rupees with the same rupees counted three times.
>
> §2.1's defence of the discriminator was also overstated: *"a consumer that
> does not understand `kind` cannot accidentally render a commitment as money
> spent"* is true of a TypeScript discriminated union and false of the table.
> `SUM(amount_minor)` needs no discriminator.

**The resolution: V1 records invoices only.** `kind` stays as a column so
widening is additive, and a CHECK admits only `'invoice'` — a constraint, not a
comment and not a default. **With one permitted kind there is nothing to sum
across, so the hazard is closed structurally rather than by a rule in prose.**
That is the house move: make the column refuse anything else, so the next writer
cannot reintroduce the problem without reading this.

The "commitments outstanding" readout is **removed**, not deferred behind a
placeholder. A settlement model is genuine accounting design and is out of
scope — §10.

Widening to `commitment` and `payment` is a later migration a person writes
deliberately, the way `element_categories` ships thirteen rows with twelve
disabled and a category is enabled in the commit that builds it.

Every figure below either comes from a command run while writing this, or is
labelled with the file it is carried forward from. Scripts are `SCRIPT-A` and
`SCRIPT-B` throughout.

---

## 1 · The problem, stated exactly

`apps/web/components/BudgetPanel.tsx` opens with the premise this whole
document exists to change:

> Nothing in this system knows what anyone paid — no invoice, no purchase
> order has ever entered it. "Spent so far" is a label we cannot honestly
> print, so there is no code here that could produce one. The envelope carries
> `kind: 'estimate'` in the DATA; this component renders that rather than
> asserting it.

That is correct today and it is the right refusal. There is no table for an
invoice, no column for an amount paid, and therefore no honest way to print
variance. The panel does not print it, which is why nothing on screen is wrong.

**What this makes unanswerable.** Every money question the product can answer
today is a question about a *projection*: the parser's cast structure times the
production's own rates. Not one of these is answerable:

| question | why not |
|---|---|
| What has this production actually paid for wardrobe? | nothing records a payment |
| Is this costume over or under its estimate? | there is no second number to compare |
| Which costumes have been invoiced and which have not? | there is no invoiced/not-invoiced state |
| Did the estimate turn out to be any good? | the estimate is never confronted with an outcome |

**And this is the thing that makes `/budget` a real page.** The Budgeting nav
item carried `href: '/costume'` until 2026-09-06 and was disabled on that date
because two entries pointed at one route — `docs/what-is-built.md` §1: *"Two
names for one place is a promise that there are two places."* An analysis this
week reached the same conclusion again from the other direction: across all four
money-bearing endpoints, every field is already rendered inside `/costume`
except `perScene`, which `BudgetPanel` deliberately refuses. A `/budget` built
today would restate `/costume` under a second heading.

**A recorded payment is the first fact that is not on `/costume` and cannot be.**
`/costume` asks *what should this look be, and what should it cost*. With
payments recorded, `/budget` asks *what did it cost, and where did the estimate
turn out wrong* — a question about outcomes, which the design workspace has no
business answering. §9 states what may then go on that page.

---

## 2 · The object

### 2.1 · Three things, not one, and they are not interchangeable

A production's money moves through three distinct events, and collapsing them is
the commonest way a spend ledger starts lying:

| event | what it asserts | may it move a variance figure? | recordable in V1? |
|---|---|---|---|
| **commitment** (a purchase order) | we have agreed to spend this | **no** — it is an intention | **no** |
| **invoice** | a supplier has billed this | **yes**, as *incurred* | **yes** |
| **payment** | money has left | **yes**, as *paid* | **no** |

**V1 RECORDS ONLY THE MIDDLE ROW.** The three are the same shape — an amount, a
currency, a date, a payee, an attachment, a human — and one table with a `kind`
discriminator is the right long-term structure. But shipping all three at once
ships the double-count with them, because nothing relates a payment to the
invoice it settles (see the amendment note above).

So `kind` exists as a column and **a CHECK admits only `'invoice'`**. One
permitted value means `SUM(amount_minor)` cannot cross kinds, because there are
no other kinds in the table. The hazard is not mitigated, it is absent.

**The discriminator is on the row, exactly as `kind: 'estimate'` is on the budget
envelope.** §1's premise is that the estimate/actual distinction lives in the
data rather than in a label, and this keeps that property — an invoice row is
visibly an actual, and a future commitment row will be visibly not one.

What that defence does **not** buy, and the first version of this document
wrongly claimed it did: protection against aggregation. A discriminated union
protects a TypeScript consumer; it does nothing for `SUM(amount_minor)`. Only
the CHECK does.

### 2.2 · The columns

Names are indicative; the shapes and the constraints are the specification.

```
wardrobe_spend
  id             uuid primary key
  org_id         uuid not null                     -- RLS, as every table here
  script_id      uuid not null
  kind           text not null                     -- V1: 'invoice' ONLY, by CHECK. §2.1
  change_key     text not null                     -- §4. NOT a scenes row uuid
  amount_minor   bigint not null                   -- paise. §2.3
  currency       text not null                     -- '^[A-Z]{3}$'
  payee          text                              -- free text. §10 on vendors
  reference      text                              -- the supplier's own PO/invoice no.
  incurred_on    date not null                     -- the document's date, not now()
  note           text
  supersedes     uuid                              -- §5. null on a first entry
  superseded_by  uuid                              -- §5. null while current
  voided_reason  text                              -- §5. null unless voided
  created_by     uuid not null                     -- §7. NOT NULL, and that is the rule
  created_at     timestamptz not null default now()
```

`created_by uuid REFERENCES users(id)` follows `breakdown_operations` and
`rate_cards`, both of which carry it — but see §7 for why it is `NOT NULL` here
where those are nullable.

### 2.3 · Units: paise, like everything else

`bigint` minor units, as `rate_cards` already does — verified this pass, the
seeded card's `total_budget` is `400000000` (`scripts/seed.mts:100`), which is
₹40,00,000. No floats anywhere near money. The currency is stored per row rather
than assumed, and §3 is why.

### 2.4 · What it attaches to: the costume change, by derived key

A payment attaches to a **costume change** — `change_key` — and not to a
garment, a scene, or a character.

- **Not a garment.** An invoice is rarely itemised to the garment, and forcing
  one would mean inventing an allocation. §10.
- **Not a scene.** A costume is worn across a span; money is not spent per
  scene. `BudgetPanel` already refuses per-scene cost as *"the per-scene
  multiplication this whole model exists to avoid"*.
- **Not a character.** A character has several changes and they are costed
  separately; that is the whole reason `(script_id, character, aggregation_key)`
  was considered and refused in 0064.

**And `change_key` specifically, not `costume_key`.** Migration 0064 establishes
the distinction and it decides this question:

> A LOOK is an answer computed across a specific set of scenes; when the set
> changes the answer no longer describes it, and the look must stop matching.

A look is extent-sensitive *and should be*. **A payment is not.** Money paid for
a coat does not become unpaid because a designer re-cut the span it is worn
across. So a payment keys the way a *choice* keys — on where the change begins:
`c:<character>:<p|m|a>:<hex>`.

0064 measured what the other choice costs, through the real endpoint on a
scratch copy of the dev database:

```
BEFORE   56 spans, 12 choice keys, 109 rows, ORPHANED 0
POST /v1/scripts/:id/operations  kind=costume_split   (accepted, seq 6)
AFTER    57 spans, 12 choice keys, 109 rows, ORPHANED 1 key / 3 rows
```
*(carried forward from `packages/db/migrations/0064_a_choice_belongs_to_a_change.sql`)*

Nothing failed. For attribute choices that was three lost decisions. For money
it would be an invoice that silently stops belonging to anything, on a table
whose entire purpose is to be reconcilable.

---

## 3 · The rule that must not break — TWO KINDS OF MONEY

**This section is why the spec exists.** Everything else is bookkeeping.

The product already holds two quantities that are both called money, both
rendered on `/costume` today, and which are not the same kind of thing:

| | wardrobe cost | model / image API cost |
|---|---|---|
| rendered by | `BudgetPanel` | `SpendMeter` |
| unit | INR **paise**, `bigint` | **USD**, `numeric(12,8)` |
| on screen | `₹…L` / `₹…Cr`, two significant figures | `$${totalUsd.toFixed(4)}` |
| scope | one **script** | the whole **org** |
| source table | derived from `rate_cards` × cast structure | `usage_events` |
| can it be filtered to a production? | yes | **no** — see below |

Verified this pass: `usage_events` has `org_id`, `kind`, `tokens_in`,
`tokens_out`, `cost_usd numeric(12,8)`, `ts` (`packages/db/src/schema.ts:1673`).
**There is no `script_id` and no `project_id`.** `SpendMeter` renders
`$${spend.totalUsd.toFixed(4)}` (`SpendMeter.tsx:99`).

These two already sit on one page. A producer looking at `/costume` can see a
wardrobe figure beside an API figure with nothing on screen saying they are
different currencies at different scopes measuring different things. Both
example magnitudes are real and carried forward: `₹8,48,700` is the worked
total in `BudgetPanel.tsx:14`, and `$0.4408` is the API spend recorded in
`CLAUDE.md` against the first identity sighting.

### 3.1 · The rule

> **Wardrobe spend and API spend may never be added, subtracted, netted,
> compared, or placed in the same total, the same column, the same chart series,
> or the same sentence without both scope labels.**
>
> No endpoint may return one figure derived from both. No component may accept
> them as two arguments to one arithmetic expression. A variance figure is
> computed from `wardrobe_spend` and `rate_cards` **only**, and never touches
> `usage_events`.

The failure this prevents is concrete and expensive: a producer reading AI
charges as drawdown against a ₹40,00,000 wardrobe budget. At today's magnitudes
the API figure is fractions of a dollar against lakhs of rupees, so the error
would be *invisible in the total* while being categorically wrong — which is the
worst version, because nothing looks off.

### 3.2 · Why a label is not enough, and what carries the rule instead

`SpendMeter`'s org-wide label is the right fix for `SpendMeter`, and it is a fix
that lives in copy. Copy typechecks and renders and no test reads it — which is
exactly how `"AI builds the scene-by-scene breakdown"` survived the whole life of
the repo (`docs/what-is-built.md` §7).

So the separation is carried in three places, not one:

1. **In the data.** `wardrobe_spend.currency` is a stored column, not an
   assumption, and `usage_events.cost_usd` stays where it is. A row from either
   table carries its own unit.
2. **In the type.** The variance envelope carries `kind: 'actual'` beside the
   budget envelope's existing `kind: 'estimate'`, and a `scope: 'script'`. A
   consumer must destructure a discriminated union to get a number out.
3. **In a test.** §13 asserts that no response body contains both a paise figure
   and a USD figure.

---

## 4 · Identity — and this is the third sighting, not the first

`change_key` is a derived key. It must be, and the column must refuse anything
else, because this defect has now been found three times in this schema.

| sighting | what was stored | what it cost |
|---|---|---|
| `costume_looks.costume_key` | a hash **over** scene row uuids | 110 stored looks, 56 derived costumes, intersection **zero**; 8,979 garment items and $0.4408 of spend unreachable |
| `costume_looks.scene_keys` | the scene row uuids themselves | **0 of 304** resolved after one re-parse. Nothing failed |
| `measurement_specifications.scene_id` | a bare `scenes.id`, `ON DELETE SET NULL` | a designer's scene link empties on the next re-parse |

*(first two carried forward from `CLAUDE.md`; the third verified this pass at
`packages/db/src/schema.ts:597`, added by migration 0054.)*

**The third is already being fixed** — `fix/spec-scene-identity` carries
`0070_measurement_specification_scene_key.sql`, which moves the column to
`p:<fingerprint>`, marks unresolvable links `u:<old value>` rather than dropping
them, and adds the refusing CHECK. This spec follows that migration's shape
deliberately; it is the current house answer and it should not be re-derived.

### 4.1 · The CHECK that refuses a uuid

```sql
CONSTRAINT "wardrobe_spend_change_key_is_anchored"
  CHECK ("change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$')
```

`change_key` is `NOT NULL`, so this is total and needs no NULL arm — and that
non-nullability is what makes it sound, which `constraints.test.ts` should pin
explicitly rather than leave to be noticed (0064 does exactly this).

The point of the CHECK is not validation. It is that **the next writer cannot
reintroduce a raw uuid without the column refusing it**, which is the only thing
that has ever stopped this class of bug. A uuid contains no `:` and fails the
pattern outright.

Two notes for implementation:

- The existing key-shape CHECKs disagree slightly on hex width —
  `0022_key_shape_follows_the_key.sql` uses `p:[0-9a-f]{16,64}` while 0070 uses
  `p:[0-9a-f]{32}`. Pick whichever the anchor helper actually emits and cite it;
  do not widen the pattern to cover both without checking which is real.
- A `u:` arm is **not** included here. A specification may legitimately name a
  scene that can no longer be resolved; a payment may not be attached to a
  costume that does not exist. See §8.3 for what happens to an orphaned payment
  instead — it is surfaced, not silently re-keyed.

---

## 5 · Append-only, and the evidence on both sides

The schema already contains both answers to this question, and one of them has a
measured cost.

**`costume_looks` is append-only** with `is_current` and a partial unique index
on `(script_id, costume_key) WHERE is_current`
(`0013_costume_looks.sql:52,64`). It therefore has full history.

**`garment_choices` is updated in place.** Its unique index is
`(script_id, change_key, aggregation_key)` since 0064 — note this is
`change_key`, not `costume_key`; the prompt for this spec described the
pre-0064 shape. The consequence is unchanged by that rename and is recorded in
`docs/what-is-built.md` §5:

> 6 of 140 rows have `updated_at > created_at`, and nothing records what they
> used to say.

So *"what was chosen as of last Tuesday"* is unanswerable, permanently, for
those six rows. For a design decision that is a real but tolerable loss.

**For money it is not tolerable, so this table is append-only.** A corrected
invoice does not overwrite; it inserts a new row pointing at the old one:

```
supersedes     uuid  -- the row this corrects
superseded_by  uuid  -- set on the old row when it is corrected
voided_reason  text  -- set when a row is withdrawn rather than corrected
```

A row is **current** when `superseded_by IS NULL AND voided_reason IS NULL`.

### 5.1 · What becomes answerable because of it

- *What did we think we had paid, as of any past date?* — filter on `created_at`.
- *Which invoices were corrected, and by how much?* — the chain is in the table.
- *Who changed this figure and when?* — `created_by` on every row in the chain.
- *Was this withdrawn or superseded?* — different columns, deliberately. A voided
  invoice and a corrected one are different facts to an auditor.

A money record that loses its previous value cannot be reconciled against a
supplier's own ledger, which is the only external check this table will ever get.

---

## 6 · Constraints, and the NULL hole

**Every CHECK touching a nullable column decides the NULL case FIRST, with a
total predicate, or gives NULL its own explicit arm.** `TRUE AND UNKNOWN` is
`UNKNOWN`, `UNKNOWN` is not `FALSE`, and a `CHECK` admits a row unless the
expression is `FALSE` — so the row the constraint exists to refuse goes in, while
the constraint looks correct. This has been caught three times in this schema
(`CLAUDE.md`).

Proposed constraints, each written to be total:

```sql
-- NOT NULL columns: total by construction.
--
-- ONE PERMITTED VALUE, AND THAT IS THE POINT. The column exists so widening is
-- additive; the CHECK exists so nothing can be summed across kinds while no
-- settlement model relates them. A row of any other kind is refused by the
-- database rather than discouraged by a comment.
CONSTRAINT wardrobe_spend_kind_valid
  CHECK (kind = 'invoice')

CONSTRAINT wardrobe_spend_currency_shape
  CHECK (currency ~ '^[A-Z]{3}$')          -- follows rate_cards_currency_shape

-- Zero is legitimate: a donated or borrowed costume is a real entry at 0.
-- Negative is a correction, and a correction is a NEW ROW (§5), never a
-- negative amount — so this refuses the shape that would bypass the chain.
CONSTRAINT wardrobe_spend_amount_non_negative
  CHECK (amount_minor >= 0)

-- NULLABLE COLUMNS, each given an explicit NULL arm.
CONSTRAINT wardrobe_spend_payee_usable
  CHECK (payee IS NULL OR btrim(payee) <> '')

CONSTRAINT wardrobe_spend_reference_usable
  CHECK (reference IS NULL OR btrim(reference) <> '')

CONSTRAINT wardrobe_spend_voided_reason_usable
  CHECK (voided_reason IS NULL OR btrim(voided_reason) <> '')

-- A row cannot be both superseded and voided: they are different facts and a
-- reader must not have to guess which applies. Both arms decide NULL first.
CONSTRAINT wardrobe_spend_not_both_ended
  CHECK (superseded_by IS NULL OR voided_reason IS NULL)

-- A superseding row must not point at itself.
CONSTRAINT wardrobe_spend_supersedes_not_self
  CHECK (supersedes IS NULL OR supersedes <> id)
```

Note the shape of every nullable one: `col IS NULL OR <predicate>`. The `IS NULL`
is total — it never yields `UNKNOWN` — so the whole expression is `TRUE` for an
absent value and is genuinely evaluated for a present one. Writing
`btrim(payee) <> ''` alone would admit a NULL payee through `UNKNOWN`, which is
harmless here and is exactly the habit that was not harmless in 0028, the
operation log, and 0039.

### 6.1 · How each CHECK is tested

**A test that queries `pg_constraint` and finds the row proves nothing.** It
passes against every version of this bug — the constraint existed in all three
prior sightings; it simply did not fire.

The only assertion that means anything is **an INSERT of the offending row that
comes back rejected, naming the constraint that rejected it.** Naming it,
because two rounds have already been lost here to a test tripping a neighbouring
constraint and reporting a pass for the wrong reason.

`packages/db/test/constraints.test.ts` already has the helper —
`expectCheckViolation(name, insert)` asserts a row was refused, that SQLSTATE is
`23514`, and that `constraint_name` equals the name passed. Every constraint
above gets one, plus an accepting case, and the new names are added to that
file's `AUDITED` set so its meta-test stops failing.

---

## 7 · Who enters it — never a model

`docs/architecture.md` §4.4b states the rule this spec inherits:

> A proposal that has never been confirmed must never reach a count.

and

> nothing enters a number without a human behind it

**A model may never originate a figure of money.** Not as a default, not as a
suggestion pre-filled into a field, not as an OCR'd invoice total written
straight to the column, not as an estimate promoted to an actual.

This is stronger than the tagging rule, so it is stated separately rather than
inherited:

- `created_by` is **NOT NULL** on this table, where it is nullable on
  `breakdown_operations` and `rate_cards`. Those tolerate a null author for rows
  that predate attribution. This table has no such rows and never will, so the
  column refuses a write with no human attached, at the database.
- **There is no service account.** If a background job ever needs to write here,
  that is a change to this spec and not a row with a synthetic user id.
- **Extraction is allowed; writing is not.** If a document-reading feature is
  ever built, it may propose an amount into a form field a person then submits.
  The proposal lives outside this table until a human presses the button — the
  same separation `garment_choices` keeps between a proposed and a chosen
  attribute, and `architecture.md`'s *"Storing a proposal is fine; counting it is
  not."*

---

## 8 · What variance may say, and when it must refuse

`/costume` already prints `CANNOT ESTIMATE` rather than a number when no rate
card is set, because a guessed figure is the one a crew gets planned around.
Variance needs the equivalent, and it needs more of them, because variance has
two inputs and either can be missing.

### 8.1 · The four states

| state | condition | what is rendered |
|---|---|---|
| **no estimate** | no rate card, or the budget envelope is `cannot_estimate` | `CANNOT COMPARE` — there is no estimate to vary from. Never `-₹X` |
| **example rates** | `rateCardSource === 'seed'` | the comparison, carrying the existing `EXAMPLE RATES — not this production's` label. A variance against example rates is arithmetic, not a finding |
| **nothing recorded** | no current `wardrobe_spend` rows | `0 of N costumes invoiced` — **never** `spent: 0` |
| **partial** | some changes have rows, others do not | the figure, with its denominator, and the uninvoiced ones named |

### 8.2 · The denominator is not optional

`docs/what-is-built.md` §4 divides a zero into two kinds, and a genuine zero
stays honest **only** while it carries a denominator. `0 of 36 costumes
invoiced` is a true sentence about a job not yet done and goes to 1 the moment
somebody does it — 36 being SCRIPT-B's derived costume spans, carried forward
from `docs/what-is-built.md` §8. `Spent: ₹0` asserts that this production has spent nothing on
wardrobe, which is a claim about the world that this table is not entitled to
make — the ledger's silence is not evidence of a supplier's inactivity.

The denominator is `deriveCostumes(...).length`, **not** a count of stored rows.
§6 of that document settles this: `/stages` reads
`34 of 36 costumes described · 1 described a span that no longer exists`,
because a stored row is not evidence that a costume exists — the spans are what
exist, and a description can outlive its subject. A spend total is a description
in exactly the same sense.

### 8.3 · The orphan line, which must not be silent

A costume split can leave a payment whose `change_key` names a change that no
longer begins anywhere. §4 refuses a `u:` arm, so such a row is not re-keyed and
not hidden: it is **counted and named on the interface**, the way `/stages`
already reports `1 described a span that no longer exists`.

`CLAUDE.md`'s rule decides which of the two treatments applies:

> THROW WHEN CONTINUING PRODUCES A CONFIDENT FALSEHOOD. COUNT WHEN CONTINUING
> PRODUCES A TRUE BUT PARTIAL ANSWER.

An orphaned payment is the second: the total is true about the rows it covers
and partial about the production. So it counts, and the count travels on the
response rather than sitting in a log — **and it is added to nothing.** A
payment nobody can attach is not quietly folded into the total.

### 8.4 · What variance may never do

- Never compare across currencies. If a row's `currency` differs from the rate
  card's, the comparison refuses rather than converting: this system holds no
  exchange rate and inventing one is inventing a number.
- Never show a percentage without both absolute figures beside it. A percentage
  of a seeded example rate reads as a finding about the production.
- Never touch `usage_events`. §3.

---

## 9 · Reachability — name the screen

`docs/architecture.md`'s standing bias is that this project is better at
recording than at showing, and `docs/condition-state.md` §10 is the worked
example: the table, the CHECKs, the price model, the API routes and the grid
marker all shipped, and **nothing on any screen could create a row.** Every
piece was correct; the gap was between them.

So this spec names both screens before anything is built, and neither is
optional:

**Entry — on `/costume`, on the costume detail.** A costume's record is where a
designer already stands when they know what it cost. `CostumeDetail` is the
surface; the entry is a small form — kind, amount, currency, date, payee,
reference — and the list of that change's existing rows beneath it, with their
supersession chain visible.

Entry does **not** go on `/budget`. A person entering an invoice is looking at
one costume, not at the production's totals.

**Read-back — on `/budget`, which this makes a real page.** With payments
recorded, `/budget` finally has something `/costume` does not:

| on `/budget` | why it is not on `/costume` |
|---|---|
| variance per change: estimate, incurred, paid, difference | `/costume` shows one costume; variance is a comparison across the production |
| `N of M costumes invoiced`, and which M−N are not | a worklist about money, not about design |
| *(a commitments-outstanding line was here and is removed — see the 2026-09-30 amendment. It needed a settlement link the object model does not have, and a placeholder row would have been a promise of a figure nobody can compute.)* | |
| the orphan line (§8.3) | a consequence of edits made elsewhere |
| the rate card that the comparison is against, with its version and `source` | `/costume` reaches it through a button; here it is the basis of every figure on the page and must be visible |

And what stays on `/costume`: the estimate itself, the per-costume arithmetic,
the `byTier` donut, the palette, continuity, the costume detail. Those answer
*what should this be and what should it cost*. The split is the one
`CostumeWorkspace`'s own header already draws between pages — a provenance line
as much as a topic line.

**`SpendMeter` does not move to `/budget`.** It is API spend (§3). If it appears
there at all it appears under its own heading, with its org-wide label, visually
separated from every rupee figure on the page — and it is arguably better left
off entirely, since `/budget` is the one page where a reader is primed to add
two numbers together.

The Budgeting nav item gets its `href` **in the same commit that makes the route
real**, never before.

---

## 10 · What is deliberately NOT in this spec

Named so they are not re-proposed as oversights:

- **Spend per production from `usage_events`.** Needs `script_id` on that table
  plus a backfill of rows whose script can now only be guessed at
  (`docs/what-is-built.md` §6). Out of scope, and §3 means this table does not
  need it.
- **Vendors as objects, and the Tailor Network.** `payee` is free text on
  purpose. A vendor table implies contact, rating, history and quoting; that is
  a feature, not a column.
- **A SETTLEMENT MODEL, and this is the one to read before re-proposing
  anything here.** Nothing relates an invoice to a purchase order it fulfils, or
  a payment to an invoice it settles. That is why V1 admits only `'invoice'`
  (§2.1): the three kinds cannot be aggregated safely until something says which
  rows describe the same money, and deciding that is genuine accounting design —
  partial settlement, over-payment, credit notes, and what "outstanding" means
  when a PO is part-invoiced. It is a feature, not a column, and it is not
  smuggled in as a nullable self-FK.
- **Commitments and payments as recordable kinds.** Blocked on the above. The
  `kind` column and its CHECK are the widening point; adding a value is a
  migration a person writes deliberately.
- **Approvals and authorisation workflow.** Who may approve spend above what
  threshold is an org-permissions model this product does not have.
- **Tax.** GST, TDS, inclusive versus exclusive amounts, and per-line tax
  treatment. `amount_minor` is what the document says. Adding tax later is an
  additive change; guessing at it now would put a wrong number in a money
  column.
- **Currency conversion.** No exchange rate exists here. §8.4.
- **Per-garment itemisation of an invoice.** An invoice is rarely itemised to the
  garment and allocating it would be inventing a figure. §2.4.
- **Payment scheduling, ageing, or due dates.** `incurred_on` is a fact about a
  document; a due date is a commitment model.
- **Editing or deleting a row.** §5 — corrections are insertions. There is no
  `UPDATE` path and no `DELETE` path for this table.
- **Any automatic promotion of an estimate to an actual.** §7.

---

## 11 · Migration numbering — do not name a number here

**This spec names no migration number, deliberately.**

Two branches minting the same migration number is a merge disaster that no test
catches: both files exist, both apply in filename order, and the tree that
results depends on which branch merged second.

Measured this pass, across every local branch:

```
main                              0063_garment_identities.sql
origin/main (this worktree)       0064_a_choice_belongs_to_a_change.sql
integration/teacher-demo          0069_reference_persist.sql
audit/product-audit               0069_reference_persist.sql
fix/spec-scene-identity           0070_measurement_specification_scene_key.sql
```

So the ceiling is already **0070** and none of 0065–0070 has reached `main`.

**The rule:** at implementation time, the number is chosen above every unmerged
branch — not above `main`, and not above whatever this document says, which will
be stale by then. The command is:

```
for b in $(git for-each-ref --format='%(refname:short)' refs/heads/); do
  git ls-tree -r --name-only "$b" -- packages/db/migrations/ | grep '\.sql$' | sort | tail -1
done | sort -u | tail -1
```

---

## 12 · The four questions, answered

**Q1 — One table with a `kind`, or three tables? · ANSWERED: one.**
Commitment, invoice and payment share a shape and differ only in what they
claim. Three tables would triplicate §6's constraints and invite a join that
sums across them. The discriminator on the row keeps the estimate/actual
distinction in the data, which is §1's premise.

**Q2 — Append-only or mutable? · ANSWERED: append-only.**
`garment_choices` has the measured cost of the alternative — 6 of 140 rows
changed with nothing recording what they used to say. A money record that cannot
be reconciled against a supplier's ledger has no external check at all.

**Q3 — What does a payment attach to? · ANSWERED: the costume change, by
`change_key`.**
0064 established that a record describing a thing whose extent can be edited
must be keyed on where the thing begins. A look is extent-sensitive and should
be; a payment is not, because re-cutting a span does not unspend money.

**Q4 — Does an invoice ever change the estimate? · ANSWERED: no, and this is
load-bearing.**
The estimate is the parser's cast structure times the production's rates. An
actual is an outcome. Letting an invoice feed back into the estimate would
destroy the only thing variance measures — *how wrong the projection was* — and
would make the estimate unreproducible, which `BudgetPanel` currently guarantees
to the rupee across three consecutive derivations. The two numbers stay
independent forever.

---

## 13 · What is asserted

The claims this spec makes, which a test must eventually prove:

- **No existing figure moves.** The budget envelope is captured before and after
  the migration and every number compared. A production with no
  `wardrobe_spend` rows renders exactly what it renders today.
- **The two kinds of money are never combined.** No response body contains both
  a paise figure and a USD figure; no variance computation reads
  `usage_events`. Asserted by inspecting the response shapes, not by reading
  rendered copy.
- **No response returns a figure summed across `kind`.** In V1 this is true
  because only one kind exists, and the assertion is written anyway so that
  widening the CHECK later fails it rather than passing silently. An INSERT of
  any kind other than `'invoice'` comes back rejected by
  `wardrobe_spend_kind_valid`.
- **Every CHECK refuses its row.** For each constraint in §6, an INSERT that
  violates it comes back rejected with SQLSTATE `23514` and the matching
  `constraint_name` — never a `pg_constraint` existence query.
- **The key column refuses a uuid.** An INSERT with a bare `scenes.id` in
  `change_key` is rejected by `wardrobe_spend_change_key_is_anchored`.
- **A correction does not lose the original.** After superseding a row, the
  original is still readable with its amount intact, and the chain is
  traversable in both directions.
- **A model cannot write a row.** `created_by` is NOT NULL and no code path
  supplies a synthetic user id; asserted by an INSERT with a null author coming
  back rejected.
- **Zero is never printed without a denominator.** A production with no rows
  renders `0 of N costumes invoiced` and no element containing a bare currency
  zero for spend.
- **No rate card refuses rather than compares.** With `cannot_estimate` on the
  budget envelope, the variance surface renders `CANNOT COMPARE` and no numeric
  difference.
- **An orphaned payment is visible and is added to nothing.** After a
  `costume_split` orphans a row, the count appears on the response and the
  total excludes it.
- **A row survives a re-parse.** The identity test that matters: re-parse the
  script, and every `wardrobe_spend` row still resolves to its change. This is
  the assertion the three prior sightings did not have.
