# Merchandise listing persistence — backend handoff for Ritik

**Status: not implemented. No `apps/api/**` or `packages/db/**` file has been
touched for this.** This document is a proposal for review, not a change made
on your behalf — the same discipline migration `0080_merchandise.sql`'s own
header already states for the tables it sits beside ("a proposal nobody
merges today, not a change made on his behalf without saying so").

No documented approval for this specific work exists anywhere in
`docs/ai-context/` as of this writing (checked: the only "Ritik approval"
mentions on record are for unrelated earlier work — the Phase 42 students
-workspace handoff and a pre-ownership-split merchandise route change). A
Phase 51/52 prompt asking for this is not Ritik's approval; only Ritik's own
sign-off is.

## Why this exists

Phase 50 built a real "Prepare for sale" panel inside
`apps/web/components/MerchandiseCustomizer.tsx`, honestly persisted to
per-device `localStorage` because no listing/price/hashtag concept exists
anywhere in the schema or API. Phase 51 re-verified that local persistence
stays correctly scoped per design under its URL-sync fix and wrote a first
sketch of this contract. This document is that sketch made concrete and
implementation-ready: exact table, exact routes, exact validation, exact
test list — so it can be reviewed and acted on directly rather than
re-derived.

## 1. The table

One new table, `merchandise_listings` — one row per design, not a history.
Modelled directly on `merchandise_designs` (`packages/db/migrations/0080_merchandise.sql`)
for FK/RLS/CHECK conventions, including this schema's own standing rule that
a `CHECK` touching a nullable column must put `IS NOT NULL` first (a bare
`selling_price <= mrp` would admit a NULL `selling_price` as `UNKNOWN`, not
`FALSE` — see `CLAUDE.md`'s own worked example of exactly this mistake).

```sql
-- packages/db/migrations/0085_merchandise_listings.sql  (next free number as
-- of this worktree's HEAD -- confirm against main before assigning, in case
-- another migration has landed there since)

CREATE TABLE "merchandise_listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	-- One listing per design. A design that already has one is an UPDATE
	-- (PUT), never a second row -- enforced by the unique index below, not
	-- only by convention.
	"design_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"mrp" numeric(10, 2) NOT NULL,
	"selling_price" numeric(10, 2) NOT NULL,
	"hashtags" text[] DEFAULT '{}' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchandise_listings_name_present" CHECK (length(btrim("name")) > 0 and length("name") <= 120),
	CONSTRAINT "merchandise_listings_description_shape" CHECK (
	  "description" is null or length("description") <= 2000
	),
	-- NULL-first: both columns are NOT NULL already, but the ordering is kept
	-- explicit and total on purpose -- this is the shape the rest of this
	-- schema requires of every CHECK on a nullable column, and matching it
	-- here even where redundant keeps the pattern readable by eye rather
	-- than by exception.
	CONSTRAINT "merchandise_listings_prices_positive" CHECK (
	  "mrp" IS NOT NULL AND "mrp" > 0 AND "selling_price" IS NOT NULL AND "selling_price" > 0
	),
	CONSTRAINT "merchandise_listings_price_not_above_mrp" CHECK (
	  "selling_price" IS NOT NULL AND "mrp" IS NOT NULL AND "selling_price" <= "mrp"
	)
);--> statement-breakpoint

ALTER TABLE "merchandise_listings" ADD CONSTRAINT "merchandise_listings_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- CASCADE, not SET NULL and not RESTRICT: a listing describes a design and
-- has no meaning once that design is gone -- unlike merchandise_designs'
-- OWN print_source FK (SET NULL, because a design survives its print
-- reference being deleted), a listing does NOT survive its design being
-- deleted. This is the one place in this proposal where the deliberate
-- choice differs from the FK pattern immediately next to it in the schema,
-- so it is called out explicitly rather than copied by habit.
ALTER TABLE "merchandise_listings" ADD CONSTRAINT "merchandise_listings_design_id_fk"
  FOREIGN KEY ("design_id") REFERENCES "public"."merchandise_designs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchandise_listings" ADD CONSTRAINT "merchandise_listings_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE UNIQUE INDEX "merchandise_listings_design_unique" ON "merchandise_listings" USING btree ("design_id");--> statement-breakpoint
CREATE INDEX "merchandise_listings_org_idx" ON "merchandise_listings" USING btree ("org_id");--> statement-breakpoint

ALTER TABLE "merchandise_listings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "merchandise_listings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "merchandise_listings_org_isolation" ON "merchandise_listings";--> statement-breakpoint
CREATE POLICY "merchandise_listings_org_isolation" ON "merchandise_listings" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());
```

**Rollback**: a bare `DROP TABLE "merchandise_listings";` — the table has no
downstream dependents (nothing else would reference it), so there is nothing
else to unwind. No data migration is needed either direction: existing
drafts stay in `localStorage` until a client opts into syncing them (see
§5), so rolling this migration back loses nothing a user has not already got
a local copy of.

**Drizzle schema** (`packages/db/src/schema.ts`, placed immediately after
`merchandiseDesigns` at line 2100, same file, same conventions):

```ts
export const merchandiseListings = pgTable('merchandise_listings', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => orgs.id, { onDelete: 'cascade' }),
  designId: uuid('design_id').notNull()
    .references(() => merchandiseDesigns.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  mrp: numeric('mrp', { precision: 10, scale: 2 }).notNull(),
  sellingPrice: numeric('selling_price', { precision: 10, scale: 2 }).notNull(),
  hashtags: text('hashtags').array().notNull().default(sql`'{}'::text[]`),
  createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt,
  updatedAt,
});
```

(`numeric` and `createdAt`/`updatedAt` helpers are already imported/defined
near the top of `schema.ts` for other tables — reused, not reintroduced.)

## 2. Routes

Added to `apps/api/src/routes/merchandise.ts` as a new
`registerMerchandiseListings(app, orgRoute)` sub-registrar, wired into
`registerMerchandise` exactly where `registerMerchandiseBundles(app, orgRoute)`
already is (line 1343) — same file, same pattern, not a new route module.

Every route is **project-scoped, not only org-scoped**, matching the
identical pattern `resolveDesign`/`requireProjectId` already establish for
`GET`/`PATCH`/`DELETE /v1/merchandise/designs/:id` (lines 850–877 of the same
file) — a listing inherits its design's project boundary rather than
re-deriving a weaker one. `requireProjectId` is reused as-is, not
reimplemented.

```
GET  /v1/merchandise/designs/:id/listing?projectId=<uuid>
PUT  /v1/merchandise/designs/:id/listing?projectId=<uuid>
GET  /v1/merchandise/listings?projectId=<uuid>&cursor=&limit=
```

### `GET /v1/merchandise/designs/:id/listing`

- `projectId` missing/not a uuid → `400 { error: 'projectId query parameter is required and must be a uuid' }`
  (identical message to the existing three design routes, for consistency).
- `resolveDesign(tx, id, projectId)` returns `null` (design does not exist,
  or exists in a different project) → `404 { error: 'design not found' }`
  — never distinguishes "wrong project" from "does not exist", same
  information-boundary discipline `resolvePrintSourceInput` already applies.
- Design exists but has no listing row yet → `404 { error: 'listing not found' }`
  (a *different* 404 body, so a client can tell "nothing to show yet" apart
  from "the design itself is gone" without a second round trip).
- Otherwise → `200` with the row, shaped:
  ```ts
  interface MerchandiseListingShape {
    id: string; designId: string; name: string; description: string | null;
    mrp: string; sellingPrice: string; hashtags: string[];
    createdAt: string; updatedAt: string;
  }
  ```
  (`mrp`/`sellingPrice` as strings — same reason `postgres`'s own `numeric`
  decoding is left as text throughout this codebase: a float round-trip on
  money is a correctness bug waiting to happen, and the frontend's own
  `ListingDraft.mrp`/`.price` are already strings, so no conversion is
  needed either side of the wire.)

### `PUT /v1/merchandise/designs/:id/listing`

Upsert — creates the row if absent, replaces it if present (the unique index
on `design_id` makes "replace" the only possible second write, structurally,
not only by route logic).

- Same `projectId`/design-resolution checks as `GET` above.
- Body: `{ name: string; description?: string | null; mrp: string; sellingPrice: string; hashtags?: string[] }`.
- Validation, in order, each returning `400` with a message naming the
  field (never a generic "invalid request" — matching this codebase's own
  `sleevePlacementError`/`resolvePrintSourceInput` style of specific,
  actionable error text):
  - `name` missing, blank, or over 120 chars → `'name is required and must be 120 characters or fewer'`
  - `mrp`/`sellingPrice` missing, non-numeric, or not matching
    `/^\d+(\.\d{1,2})?$/` → `'mrp must be a positive number with at most two decimal places'`
    (and the equivalent for `sellingPrice`) — the **exact same regex** the
    frontend's own `validateListingPrices` already enforces
    (`MerchandiseCustomizer.tsx:338`), so the server never accepts something
    the client's own form would have blocked, and a client that bypasses the
    UI gets refused for the identical reason.
  - `mrp <= 0` or `sellingPrice <= 0` → `'mrp and sellingPrice must be greater than zero'`
  - `mrp`/`sellingPrice` over `999999.99` → `'mrp and sellingPrice must be 999999.99 or less'`
    (the frontend's own `MAX_LISTING_PRICE`, reused as the server-side
    ceiling too — the one business rule this whole feature asserts, per
    Phase 50's own explicit scope: no margin/commission formula invented).
  - `sellingPrice > mrp` → `'sellingPrice cannot be greater than mrp'`
  - `hashtags`, if present, must be a `string[]`; non-string entries →
    `'hashtags must be an array of strings'`.
- On success: `200` with the same `MerchandiseListingShape` as `GET`.
- `created_by` is set from `membership.userId` on insert, left unchanged on
  update (an edit does not change who first listed it).

### `GET /v1/merchandise/listings` (list)

- `projectId` required, same as above.
- Cursor-paginated (`cursor`/`limit`), the same convention this codebase
  already uses elsewhere (referenced directly in the Phase 42 students
  -workspace handoff as an existing, reusable pattern — not invented fresh
  here).
- Returns listings for designs whose product's collection belongs to the
  given project, joined the same three-table way `resolveDesign` already
  joins (`merchandise_listings` → `merchandise_designs` → `merchandise_products`
  → `merchandise_collections.project_id`).
- Exists for a future "My Listings" view; this phase's own frontend does not
  need it yet (the customizer already has the design in scope), so its
  response shape beyond the fields above is explicitly left for whoever
  builds that view to finalize.

## 3. Auth, ownership, org isolation

- Every route runs inside `orgRoute(...)`, so RLS's own `org_id =
  app.current_org()` policy is the base boundary, identical to every other
  merchandise route.
- No session (`orgRoute`'s own auth layer) → `401`, before any route body
  runs — not something this feature adds, the existing wrapper already does
  it.
- Cross-project access (a `projectId` for a project the caller's membership
  does not belong to, or a design that resolves to a different project) →
  `404`, never `403` — the existing `resolveDesign` convention, which
  intentionally reads identically to "does not exist" so a caller learns
  nothing about what lives in a project they cannot see.
- Cross-**org** access is impossible to express at all: RLS's `FORCE ROW
  LEVEL SECURITY` means a listing row in another org is invisible to the
  query planner before this route's own logic ever runs, same guarantee
  every other table in this schema already has.

## 4. Required tests

New file, `apps/api/test/merchandise-listings.test.ts`, following the
existing `apps/api/test/merchandise*.test.ts` fixtures (real Postgres, real
RLS, a seeded org/project/design per test, no mocks — same discipline this
codebase enforces everywhere per its own "a test that stands down when a
dependency is missing is worse than no test" rule). Minimum scenarios:

1. **Unauthorized** — no bearer token → `401` on `GET`, `PUT`, and the list
   route, each asserted separately (three real requests, not one assumed to
   generalize).
2. **Cross-project** — a design seeded in project A, a `projectId` query
   param for project B (same org) → `404`, and the response body does not
   leak the design's real name/existence.
3. **Cross-org** — a listing seeded under org A, requested with a session
   token for org B → `404` (RLS), proven by actually attempting the read
   with a genuinely different org's token, not by asserting the policy
   exists (this schema's own standing rule: "the test asserts the refusal,
   not the existence").
4. **Invalid price** — each of: missing `mrp`, non-numeric `sellingPrice`,
   `sellingPrice: '0'`, `sellingPrice` exceeding `mrp`, more than two decimal
   places, a value over `999999.99` → six separate `400`s, each asserted to
   name the correct field in its error message (not just a 400 status —
   this schema's own "a check is satisfied by true and unknown" lesson
   applies equally to a vague test: a 400 for the wrong reason would still
   turn this test green).
5. **Missing design** — `PUT` against a random (non-existent) `design_id`
   → `404 { error: 'design not found' }`, and no row is written (query the
   table directly to confirm zero rows, not only the response code).
6. **Update behaviour** — `PUT` twice against the same `design_id` with
   different bodies → one row (`select count(*)`), the second body's values
   persisted, `updated_at` strictly greater than the first write's, `id`
   unchanged across both writes (proves it is an update, not a second
   insert that happens to pass the unique-index constraint by luck).
7. **Cascade** — seed a listing, delete its source design via the existing
   `DELETE /v1/merchandise/designs/:id` route, confirm the listing row is
   gone (`select count(*) = 0`) — proves the FK's `ON DELETE CASCADE`
   fires for real, not only that the constraint exists in `pg_constraint`.

## 5. Frontend contract this would replace

Everything below is already written and working against `localStorage`; the
backend would let it swap targets with no UI redesign, all in
`apps/web/components/MerchandiseCustomizer.tsx`:

- **`ListingDraft`** (line 237) is already shaped almost identically to
  `MerchandiseListingShape` above (`name`/`description`/`mrp`/`price`
  → `sellingPrice`/`hashtags`/`savedAt` → `updatedAt`) — the rename from
  `price` to `sellingPrice` and `savedAt` to `updatedAt` is the only shape
  change a real integration would need.
- **Load point**: the `useEffect` at line 1394, which currently calls
  `readListingDraft(loadedDesignId)` synchronously from `localStorage`,
  becomes an async `GET /v1/merchandise/designs/:id/listing` — needs a
  loading state (none exists today, since a synchronous local read never
  had one) and must apply the same staleness guard Phase 51 already built
  for `buildPlanFor`'s embroidery fetch (a `loadGenerationRef`-style token,
  reused rather than re-invented) so switching designs quickly cannot let a
  slower design-A listing fetch overwrite a faster design-B one.
- **Save point**: `saveListing` (line 1481) currently writes synchronously
  via `writeListingDraft`; becomes an async `PUT`, needs its own
  loading/success/error state distinct from the existing
  `merchandise-design-save-error`/`-success` pair (a listing save failing
  must never be reported through the *design* save's own status text — two
  different operations, two different status surfaces, matching this
  codebase's own instinct to keep "the user asked a narrow question" and
  "the server sent back a specific answer to it" aligned one-to-one rather
  than funnelled through a shared banner).
- **The honesty labels do not change.** "Draft saved on this device... Not
  yet synced to your account" becomes the true statement again only once
  this ships — until then, that sentence stays exactly as written, and must
  not be edited to imply sync exists before it does.
- **`downloadProductSheet`** (line 1495) needs no change at all: it already
  reads from component state (`listingName`/`listingMrp`/etc.), which would
  be populated from the server response the same way it is populated from
  `localStorage` today — the product sheet itself has no dependency on
  where the data came from.

## 6. Explicitly not decided here

Per this feature's own Phase 50/51 scope boundary, unchanged by this
document:

- Whether a listing is **design-level** (this proposal) or **product-level**
  — chosen here because the "Prepare for sale" panel is already gated on
  `loadedDesignId`, so a design-level table needs no new identifier the UI
  does not already have in scope. A product-level model is a real
  alternative and a genuine product decision, not a technical one.
- Any **payment, publish-to-store, wishlist, or commission** mechanism —
  still entirely out of scope, as Phase 50's own checkpoint already states.
- **AI-generated** descriptions/hashtags or **trend-aware** hashtags — both
  still require capabilities (`packages/llm` exposed over a browser-callable
  route, and a trend-data source) that do not exist in this codebase today,
  unrelated to whether this table ships.

## Next step

Ritik reviews this document. If approved, the suggested order is: migration
+ Drizzle schema → routes + `apps/api` tests (§2, §4) → frontend integration
(§5) as its own follow-up phase, so the backend lands and is tested on its
own before the frontend is pointed at it.
