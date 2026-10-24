# Students Workspace — Backend Handoff

Written for Ritik. The Students workspace (`/students`, Phase 41) is a
frontend-only page today: it reuses existing read-only API calls and marks
everything else `SOON` with no fabricated data behind it. This document is
the proposal for what a real student/assignment system would need from
`apps/api` and `packages/db`. **Nothing here has been built.** No role,
table, endpoint, or migration has been added — every item below is a
proposal for the owner of those areas to review, not a change already made.

Repository state at the time of writing: `packages/db/migrations/` highest
file is `0084_merchandise_bundles.sql`; `memberships.role` CHECK constraint
(`packages/db/src/schema.ts`) allows exactly `'owner' | 'admin' | 'designer'
| 'viewer'`.

**Since then (branch `web/student-moodboards`):** the Students workspace has
its own moodboard, **study boards**, in `0085_study_boards.sql`. That migration
also needs Ritik's review. It is NOT any part of the assignment system below:
no role, course, assignment, submission or grade was added. A study board is a
`moodboards` row with `subject_kind = 'study'` that carries a brief,
keywords, a palette and sources. When assignments exist, a study board should
gain a foreign key to one. See `docs/students-moodboards.md`. The next free
migration number is therefore **0086**, not 0085 as Section 6 says.

## 1. Existing capabilities that can be reused as-is

- **Org isolation (RLS).** `apps/api/src/org-context.ts`'s `withOrgContext()`
  sets `app.current_org` transaction-locally via `set_config(..., true)` and
  then looks up the caller's `memberships` row through that *same*
  RLS-scoped transaction, so a forged org id finds no membership and 403s —
  there is no separate authorization check that could disagree with the
  database's own policy. Any new student-facing table that lives under an
  org gets this for free by following the same pattern (an `org_id` column
  and an RLS policy referencing it), with no new mechanism to invent.
- **Membership as the authorization primitive.** The only thing any route
  currently branches on is *whether a membership row exists*, not its
  `role` value — `GET /v1/projects` returns `role: membership.role`
  (`apps/api/src/routes/projects.ts:370`) purely for the client to display,
  and no route inspects it to permit or deny an action. This matters for
  Section 4: adding a role has essentially no server-side authorization
  logic to audit today, because there isn't any keyed on role yet.
- **Cursor pagination.** `GET /v1/projects`'s `(created_at, id)` keyset
  pagination (`apps/api/src/routes/projects.ts`) is the established list
  pattern and is directly reusable for an assignment or submission list.
- **Presigned upload, already built and reused five times.** `POST
  /v1/projects/:id/uploads` takes `{ sha256 }` and returns a presigned URL
  plus the storage key `storageKeyFor` derives from it; the API never
  touches the uploaded bytes. A resource route (e.g. `moodboards.ts`) then
  takes `{ sha256, mediaType }` — never a client-supplied storage key — and
  re-derives the same key server-side, confirming existence with
  `storage.head()` rather than re-reading the file
  (`apps/api/src/routes/moodboards.ts:1-26`). The same five-file pattern
  appears in `measurement-specs.ts`, `costumes.ts`, `design-requests.ts`,
  and `merchandise.ts`. A "student submits files" endpoint is this exact
  shape, not a new mechanism.
- **The project resource itself**, read-only, is real: `GET /v1/projects`
  lists; `PATCH /v1/projects/:id` renames. Scene Studio's existing
  script-upload flow (`apps/web/components/SceneStudio.tsx`) is the one
  genuinely real "start something" path the Students page already links to.

## 2. Missing capabilities required for a real student workspace

None of the following exist in `packages/db` or `apps/api` today:

- **Per-user identity reachable by the frontend.** `Session` in
  `apps/web/lib/api.ts` is `{ token, orgId, projectId }` only. There is no
  `GET /v1/me` and no name/email exposed anywhere in the frontend
  codebase — the Students page's "Welcome back" (never a fabricated name)
  exists specifically because of this gap.
  **Proposal**: a per-user identity needs to exist and be exposed before
  any assignment can be meaningfully "mine" or any feedback attributed.
- **Project creation.** `apps/api/src/routes/projects.ts` has no create and
  no delete route by design — the session pins exactly one production.
  **Proposal**: a student "starting a new project" for an assignment is
  blocked on a project-creation endpoint and a session model that supports
  more than one project per org, neither of which exists.
- **A student role.** Not in the `memberships.role` CHECK constraint, and
  not in the `Membership` interface in `org-context.ts` (the role enum is
  hardcoded in both places — any addition touches both).
- **Courses / cohorts.** No table groups users or projects into a class.
- **Assignments.** No table for an instructor-authored assignment
  (instructions, deadline, status, publication state).
- **Submissions.** No table linking a student's work (a file, or a
  reference to an existing project/script) to an assignment.
- **Feedback / grades.** No table for instructor review output.

## 3. Dependencies and suggested implementation order

Each later item is blocked on the one(s) above it:

1. **Per-user identity** (`GET /v1/me` or equivalent) — nothing below this
   can attribute an action to a person without it.
2. **Student role** — a schema CHECK change plus the `Membership`
   interface update; cheap on its own precisely because (per Section 1)
   no route currently branches server-side on role, so this step is mostly
   additive rather than a re-audit of existing authorization.
3. **Project creation** — needed before "a student starts an assignment"
   can mean anything beyond pointing at the one pinned project. This is
   the biggest existing gap: Section 1 already applies to a project once
   it exists; creating one does not exist at all.
4. **Courses/cohorts** — groups users and (optionally) projects; needed
   before an assignment can be scoped to "this class" rather than "this
   org."
5. **Assignments** (instructor-authored, with a publish/draft state) —
   depends on courses existing so an assignment has somewhere to belong.
6. **Submissions** — depends on both assignments (what is being submitted
   against) and project creation or the presigned-upload pattern (what is
   being submitted).
7. **Feedback/grades** — depends on submissions existing to attach to.

## 4. Authentication, authorization, organization isolation, and session implications

- **Adding the role is two hardcoded locations, not one.** The CHECK
  constraint in `packages/db/src/schema.ts:93-97` and the `Membership`
  interface in `apps/api/src/org-context.ts` both enumerate
  `'owner' | 'admin' | 'designer' | 'viewer'` independently; a new role
  needs both changed together or the TypeScript type and the database
  constraint silently disagree.
- **RLS policy for every new table.** Any new table (courses, assignments,
  submissions, feedback) needs the same `org_id` + RLS-policy pattern every
  existing table uses, applied from the migration that creates it — not
  added later. `withOrgContext()` requires no new code to support this; it
  already scopes every query through the same transaction-local GUC.
- **Project-scoping is the specific failure class this repo has already
  spent effort closing** (see `docs/parser-design.md` and this repo's own
  history of project-isolation fixes). A submission or assignment table
  must be checked against `project_id` the same way existing resources
  are, from the first migration — this is the single highest-risk area in
  any new table here, based on precedent in this codebase.
- **Session model is a real blocker, not a minor detail.** `Session`
  pins one `orgId` + one `projectId`. A student plausibly works across
  multiple assignments that may span multiple projects once project
  creation exists; the session model as it stands cannot represent that,
  and this needs a design decision before submissions are buildable, not
  only before assignments are.
- **No existing route currently discriminates by `role`** (Section 1) —
  so introducing role-gated behavior (e.g., "only `owner`/`admin` can
  publish an assignment") is new authorization logic to write and test
  from scratch, not an extension of an existing pattern.

## 5. Required API operations and minimum data shapes (proposals)

All of the following are proposals; none exist.

- `GET /v1/me` → `{ userId, name, email }` minimum, to give the frontend
  any identity to render.
- `POST /v1/projects` → `{ title, productionHouse? }` returns the created
  project; currently has no equivalent at all.
- `GET /v1/courses`, `POST /v1/courses` → `{ id, name, orgId }` minimum.
- `GET /v1/courses/:id/assignments`, `POST /v1/courses/:id/assignments` →
  an assignment needs at minimum `{ id, courseId, title, instructions,
  dueAt, publishedAt | null }` — `publishedAt` distinct from created so a
  draft is never visible to students, mirroring this repo's existing
  "declined vs. not analysed" distinction-by-design philosophy
  (`mood_declined` in the glossary) rather than collapsing "not yet
  published" into "doesn't exist."
- `POST /v1/assignments/:id/submissions` → `{ sha256, mediaType }` for a
  file (reusing the existing presigned-upload pattern exactly) **or**
  `{ projectId }` to reference an existing project/script — both forms
  need to be representable since the brief itself asks for "files or an
  existing project reference."
- `GET /v1/assignments/:id/submissions` (instructor view) and `POST
  /v1/submissions/:id/feedback` → `{ body, gradeValue? }` minimum.

## 6. Required tests and migration considerations

- **Migration numbering**: sequential, next is `0085_...`, per existing
  convention.
- **CHECK constraints on nullable columns must put `IS NOT NULL` first**
  (CLAUDE.md's standing rule) — e.g. a `publishedAt IS NOT NULL AND ...`
  guard if any publish-state CHECK is added, not a bare comparison that
  goes `UNKNOWN` on `NULL` and admits the row anyway.
- **RLS/org-isolation test**: every existing resource has a project- or
  org-isolation test proving a second org's membership cannot read or
  write another org's row; any new table needs the equivalent, asserting
  the *refusal* (an insert/read that comes back rejected naming the
  constraint), not merely that a policy exists.
- **A fresh-org test, not only a warm one** — this repo's own standing
  rule: seed/first-use logic (e.g., a default course or a lazily-created
  identity row) must be tested against a newly created org, since two
  prior real defects here were invisible against a warm database.
- **Positional-identity care**: an assignment list, submission list, or
  feedback list must be addressed by id, never by array index or "most
  recent" — the same rule already governing scenes and costumes in this
  codebase.

## 7. Items requiring Ritik's approval or implementation

Everything in this document touches his owned areas and needs his review
before any of it is built:

- Any change to `packages/db/src/schema.ts` (new tables, the role CHECK
  constraint) and any new migration.
- Any change to `apps/api/src/org-context.ts` (the `Membership` interface)
  or any new route under `apps/api/src/routes/`.
- The session-model redesign implied by Section 4 (supporting more than
  one project per session) — this is a shared-surface decision, not a
  single endpoint.
- The decision of whether "student" becomes a `memberships.role` value at
  all, versus a separate mechanism — this document takes no position
  beyond noting the two hardcoded locations that would need to change
  together.

No code in `apps/api` or `packages/db` was changed to produce this
document; it is inspection and proposal only.

## 8. End-to-end academic workflow: current support status

The workflow a real academic feature implies — professor publishes an
assignment, student finds and works on it, student submits, professor
reviews, student sees feedback — mapped against what exists today. A
frontend screen representing a step is **not** treated as the step being
supported; support means a real data path exists end to end.

| Step | Status | Why |
|---|---|---|
| 1. Professor creates an assignment | **Blocked** | No assignment table, no instructor-authoring route. Nothing in `apps/api` or `packages/db` represents this. |
| 2. Professor publishes it (visible to students) | **Blocked** | Depends on step 1 existing; a publish/draft distinction does not exist because the assignment concept does not exist. |
| 3. Student sees the assignment appear | **Partially supported (UI only)** | `StudentAssignments.tsx` renders real, clickable status filters (`all`/`not-started`/`in-progress`/`submitted`) against a real but always-empty dataset — the filtering mechanism is real, the data behind it is not. Every count is honestly `0`, never fabricated. |
| 4. Student opens assignment instructions | **Blocked** | No assignment has instructions to open; there is no detail route or page for one. |
| 5a. Student works on it via **Script** | **Supported** | Routes to the real Scene Studio upload flow (`apps/web/components/SceneStudio.tsx`) — a genuine, working script-upload-and-parse path. This is the one real path among the four "start something new" options. |
| 5b. Student works on it via **Project / Scene / Idea Pool** | **Blocked, explicitly marked SOON** | These three render as disabled (`aria-disabled="true"`, no `href`) in `students-start-new`, matching `Sidebar.tsx`'s existing convention for unbuilt items. No project-creation route exists (Section 2), so none of these three can be made real without it first. Keep this distinct from 5a: Script is the only one of the four with a real backend destination today. |
| 6. Student submits (files, or a reference to an existing project) | **Blocked** | No submission table or route. The presigned-upload *mechanism* this would need already exists and is reused five times elsewhere (Section 1), but nothing links an upload to an assignment today. |
| 7. Professor reviews the submission | **Blocked** | No submission exists to review, and no instructor-review route exists. |
| 8. Student receives feedback/grade | **Blocked** | No feedback/grade table or route. `StudentNav.tsx`'s "Instructor Feedback" item is marked `SOON` for exactly this reason. |

**Summary**: only step 5a has a real backend path today. Steps 3 is a real
UI mechanism operating on honestly-empty data. Every other step is fully
blocked on the missing capabilities in Section 2, in the dependency order
given in Section 3.
