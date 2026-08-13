-- Idempotency keys, and the uniqueness that makes a duplicate upload cheap.
--
-- Two different duplicates, and they need different answers:
--
--   SAME Idempotency-Key   the same REQUEST arriving twice — a double-click, a
--                          retry after a timeout on hotel wifi. Return exactly
--                          what the first one returned, byte for byte.
--
--   SAME sha256            the same FILE arriving again, possibly weeks later
--                          under a different key. Return the existing script
--                          rather than parsing a second time. This one is not
--                          about retries; it is about not billing a customer
--                          twice for the same breakdown.
--
-- Neither can be an application-level check alone. "SELECT then INSERT" has a
-- window, and two clicks 40ms apart land inside it — which is precisely the
-- scenario this exists for. Both are unique INDEXES, so the database is what
-- refuses, and the handler treats the conflict as the expected path rather
-- than an error.

CREATE TABLE "idempotency_keys" (
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "key" text NOT NULL,
  -- Hash of the request the key was first used with. A client that reuses a key
  -- for a DIFFERENT body has a bug, and replaying the old response would hide
  -- it; that case is a 409 rather than a silent wrong answer.
  "request_hash" text NOT NULL,
  "status_code" integer NOT NULL,
  "response" jsonb NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  -- 24h, per architecture.md §5.3. Stored rather than computed so a change to
  -- the window does not retroactively resurrect expired keys.
  "expires_at" timestamp with time zone NOT NULL DEFAULT now() + interval '24 hours',
  CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("org_id", "key")
);--> statement-breakpoint

CREATE INDEX "idempotency_keys_expiry_idx" ON "idempotency_keys" ("expires_at");--> statement-breakpoint

ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "idempotency_keys" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "idempotency_keys_org_isolation" ON "idempotency_keys" FOR ALL
  USING (org_id = app.current_org())
  WITH CHECK (org_id = app.current_org());--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON "idempotency_keys" TO costume_app;--> statement-breakpoint

-- One script per (project, sha256). The de-duplication rule, enforced where it
-- cannot be raced rather than in a handler that checks first and inserts after.
--
-- Scoped to the project, not the org: the same script legitimately appears in
-- two productions, and they are separate breakdowns with separate costume work.
CREATE UNIQUE INDEX "scripts_project_sha256_key" ON "scripts" ("project_id", "sha256");
