# Moodboards studio build log

Branch `web/moodboards-studio`, worktree `../costume-ai-moodboards-studio`.
Plan: `.moodboards-plan.txt` in the worktree root (excluded from git), copied
from `~/moodboard/Moodboards-Build-Prompts-v2.md`.

Nothing in this log has been pushed. CI has not run on any commit below.

---

## Prompt 1 — Setup, baseline and a map of what exists — DONE

### Environment

- Base: `origin/web/moodboards` at `ab70a7a` ("docs: backfill the real commit
  SHAs into the Phase 57 checkpoint"), fetched 2026-10-24. The branch was
  created with `git worktree add … -b web/moodboards-studio origin/web/moodboards`
  and its upstream was then unset, so a bare `git push` cannot reach
  `web/moodboards`.
- Node v22.22.2 (`engines.node >=20.11`), pnpm 9.15.9 (`packageManager pnpm@9.15.9`),
  Docker 29.5.3.
- Containers: `costume-postgres`, `costume-minio` and `costume-redis` already
  exist on this computer (stopped, owned by the `~/costume-ai` checkout on
  `web/walkthrough-fixes`). They were left alone. This build runs its own
  containers through a compose override that only renames them:
  `mbs-postgres` on 55441 and `mbs-minio` on 59441/59442. Every command below
  ran with `POSTGRES_PORT=55441 MINIO_PORT=59441 E2E_WEB_PORT=3141 E2E_API_PORT=3142`.
- `.env` copied from `.env.example` (not printed).

### Baseline (before any change)

```
pnpm typecheck                          Tasks:    9 successful, 9 total
pnpm --filter @costume/db test          Tests  446 passed (446)
pnpm --filter @costume/api test         Tests  825 passed (825)
pnpm --filter @costume/web test moodboards.spec.ts
                                        22 passed (57.4s)
```

Nothing was red before the build started.

### Running the app once

`pnpm dev` cannot run unchanged in this worktree: `scripts/dev.mts` runs
`docker compose up -d`, and the compose file pins `container_name:
costume-postgres` etc., which the other checkout's stopped containers already
hold. The same steps were run by hand instead (migrate, seed, bucket, API on
3241, `next dev` on 3240, all against `mbs-*`). Then, driven in a real browser:
signed in with the dev login, created a board for a seeded character, uploaded
a PNG, opened it, annotated (Collar: "Change to black and white stripes").
Result: `pins: 1`, `errors: []` (no console or page errors). Nothing broken.

### Map of the existing code

**Tables (0073, 0079, 0081)**

- `moodboards`: subject `character` (character_id) or `costume` (script_id +
  costume_key `c:<char>:<p|m|a>:<hash>`), CHECKs `moodboards_subject_kind_valid`,
  `moodboards_subject_matches_kind`, `moodboards_costume_key_shape`,
  `moodboards_name_present`. RLS enabled and forced, one `FOR ALL` org policy.
- `moodboard_images`: storage_key derived (`orgs/<org>/projects/<project>/<sha256>`),
  content_hash, byte_size (server-observed by HEAD, ≤ 25 MiB), media_type
  (png/jpeg/webp/gif), category (0079, 8 values, default 'other'), note (0079,
  null or 1–500). CHECKs `…_content_hash_shape`, `…_storage_key_shape`,
  `…_key_ends_with_hash`, `…_byte_size_sane`, `…_media_type_valid`,
  `…_category_valid`, `…_note_shape`. Unique index
  `moodboard_images_board_key_unique (moodboard_id, storage_key)`.
- `moodboard_image_annotations` (0081): type (10 values), label (1–120),
  comment (1–1000), x/y `numeric(7,6)` in 0..1, created_by, timestamps.
  Cascade from the image.
- `design_requests`, `design_request_annotations`, `design_request_concepts`
  (0081; concepts "append-only by convention", `GRANT SELECT, INSERT, DELETE`).

**Routes, `apps/api/src/routes/moodboards.ts`** (all take `?projectId=` except
the two project routes; unknown body fields refused)

| Route | Body |
|---|---|
| `POST /v1/projects/:id/moodboards` | `name`, `subjectKind`, `characterId` or `scriptId`+`costumeKey` |
| `PATCH /v1/moodboards/:id` | `name` |
| `GET /v1/projects/:id/moodboards` | — (boards, images with presigned url + annotations, orphan flags) |
| `POST /v1/moodboards/:id/images` | `sha256`, `mediaType`, `filename?`, `category?`, `note?` |
| `PATCH /v1/moodboards/:id/images/:imageId` | `category?`, `note?` |
| `DELETE /v1/moodboards/:id/images/:imageId` | — |
| `POST …/images/:imageId/annotations` | `type`, `label`, `comment`, `x`, `y` |
| `PATCH …/annotations/:annotationId` | any of `type`, `label`, `comment`, `x`+`y` (together) |
| `DELETE …/annotations/:annotationId` | — |

The annotation PATCH **does** accept x and y (sent together).

**Routes, `design-requests.ts`**: `POST /v1/projects/:id/design-requests`
(`moodboardImageId`, `requestedChanges`, `targetKind`, target fields,
`annotationIds`), `GET /v1/projects/:id/design-requests?moodboardImageId=`,
`GET /v1/design-requests/:id`, `GET /v1/design-requests/concepts/:id`,
`PATCH /v1/design-requests/:id`, `POST /v1/design-requests/:id/generate`
(text-to-image through `generateGarmentImage`).

**Web**: `MoodboardsWorkspace.tsx` uploads with sha256 in the browser →
`POST /api/uploads` (presigned PUT) → PUT to MinIO → `POST
/api/moodboards/:id/images` with the digest. A card click opens `DetailPanel`
(an `aside`), whose "Annotate" toggle lets a click on the stage drop a pending
point measured against the **stage div's** box, then a form saves the pin.
Route handlers forward with `apiFetch(session, path + '?projectId=' + session.projectId)`.

**Browser tests**: `seedOrg(label)` inserts org, user, membership, project
through `OWNER_URL` and returns a token; `useSession(context, seeded)` sets the
three cookies. PNGs are built in memory. Characters are seeded directly.

**Images**: `editGarmentImage(prompt, { bytes, filename, contentType })` posts
multipart to `/v1/images/edits` with model `gpt-image-2`, size `1024x1024`,
quality `low`, n 1, one `image`; returns null on a non-OK answer or no data;
costs via `imageCostUsd = (in*5 + out*30)/1e6`. `fake-image.ts`: installed
only when `IMAGE_PROVIDER=fake` and `NODE_ENV` is not production; returns a
256×256 flat PNG whose colour is the prompt's digest, ~prompt/4 input tokens,
196 output tokens, priced through the same function. `estimate.ts` gives
quotes and observes ~1,030 input tokens for a 1024×1024 edit input.
`assertUnderImageCeiling` throws `ImageSpendCeiling` at or over a
costume/script dollar ceiling.

**[v2] map items**

- `Storage` (`apps/api/src/storage.ts`): `presignUpload`, `presignDownload`
  (TTL `DOWNLOAD_URL_TTL_SECONDS = 60`), `get`, `head`, `put`.
- Roles: `owner`, `admin`, `designer`, `viewer` (`org-context.ts` `Membership`).
- No route lists org members; only `GET /v1/orgs/current` (in
  `measurement-specs.ts`).
- Next free migration number: **0085** (highest on every `origin/*` ref is
  `0084_merchandise_bundles.sql`, checked with `git ls-tree` over all refs).

### Findings for the branch owner / Ritik (not fixed here)

1. **Append-only by grant is not enforced.** 0001 sets `ALTER DEFAULT
   PRIVILEGES … GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO costume_app`,
   so a later `GRANT SELECT, INSERT` adds nothing and revokes nothing.
   Checked on the test database:
   `breakdown_operations|DELETE,INSERT,SELECT,UPDATE`,
   `script_parse_events|DELETE,INSERT,SELECT,UPDATE`,
   `rate_cards|DELETE,INSERT,SELECT,UPDATE`,
   `design_request_concepts|DELETE,INSERT,SELECT,UPDATE`.
   This build's append-only table therefore also runs
   `REVOKE UPDATE, DELETE … FROM costume_app` (the 0004 pattern) and tests the
   refusal. The existing tables are left as they are.
2. `design-requests.ts` records provider `'openai'`, model `'gpt-image-2'` for
   every concept, including fake-provider runs.
3. `pnpm dev` fails on a computer where another checkout's `costume-*`
   containers exist (fixed container names in `docker-compose.yml`).
