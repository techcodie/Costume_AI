# Repo setup — branches, pull requests, and the settings behind them

Written for someone who has not followed how this repo got here. Read it once
before your first pull request; there is nothing surprising in it, but two of
the settings below fail quietly if you get them wrong, and the failure looks
like everything working.

Repository: **github.com/techcodie/Costume_AI**. Two people work in it — Ritik
(@SE7EN2028), who owns the parser, the LLM package, the database and Scene
Studio, and a second developer, who owns every other page. `CLAUDE.md` has the
full ownership table.

---

## The convention, in one paragraph

**Nobody commits to `main` directly, including Ritik.** Every piece of work gets
a branch off `main` named `<area>/<short-description>` — `web/characters-page`,
`parser/super-demotion`, `docs/onboarding` — pushed and opened as a pull request
into `main`. CI must be green on the PR head before it merges. Squash-merge,
keep the area in the commit subject, delete the branch afterwards.

This exists because straight-to-`main` worked for one person and stops working
for two the moment both push unrelated work to the same branch — at which point
the loser of the race discovers it as a conflict in a file they never touched.

**Who has to review what:**

| A PR that touches | Needs |
|---|---|
| `apps/web/lib/tokens.ts`, `apps/web/app/globals.css`, `apps/web/components/`, anything under `packages/` | **Ritik's review specifically.** These move every screen at once. |
| one unbuilt page, and nothing shared | one approval, and green CI |

---

## Two orientation notes

**1. Push your own branches freely.** That is what branches are for, and it is
what makes CI run at all — a branch that never leaves your machine has never
been tested anywhere but your machine, and the remote pipeline differs from your
laptop in exactly the ways that matter (no services running, no optional
dependencies, no gitignored fixtures, a cold install). Push early, push often,
let CI tell you things.

**2. Never push to `main`.** Not when it's a one-line fix, not when CI is green
locally, not when the PR would obviously be approved. The settings below make it
impossible rather than a matter of remembering, which is the point — a rule you
have to remember is a rule that gets skipped at 2am. Also never force-push a
branch someone else has reviewed: their approval refers to commits that would
stop existing.

---

## The settings to click

Claude does not change GitHub settings; a person does. **Settings → Branches →
Add branch ruleset**, targeting `main`.

| Setting | Value | What it does, and why |
|---|---|---|
| Require a pull request before merging | ✅ | The whole point. Work reaches `main` through a PR or not at all. |
| Required approvals | **1** | Two people on the repo. Anything higher cannot be satisfied and deadlocks. |
| Dismiss stale approvals when new commits are pushed | ✅ | An approval of a diff that no longer exists is not an approval. |
| Require status checks to pass | ✅ — **then select both jobs by name** | See below. This is the one that fails quietly. |
| Require branches to be up to date before merging | ✅ | Stops "it was green against an older `main`" merges. |
| Require conversation resolution before merging | ✅ | Cheap; stops review comments being merged past. |
| Block force pushes | ✅ | |
| Restrict deletions | ✅ | |
| Require linear history | ✅ | Matches squash-merge. |
| Do not allow bypassing the above settings | ✅ | With this off, admins skip all of it — so the rules apply only to the person who did not write them. |

Then **Settings → General → Pull Requests**: squash merge ✅, merge commit ❌,
rebase ❌. One convention, not three. Squash is what keeps `main` a readable list
of changes rather than a transcript of how each one was arrived at, and it is why
"Require linear history" above is safe to turn on.

Leave **Require signed commits** off unless both machines already have signing
configured. It fails in a confusing way and is not what any of this is
protecting against.

### The status checks, and why an unselected one is only advisory

Ticking "Require status checks to pass" **does nothing on its own.** You then
have to select the individual checks by name in the box underneath. A check that
runs but is not selected still reports on the PR — green tick, red cross, all of
it — and the merge button stays enabled either way. It looks exactly like a
required check right up until the moment it goes red and somebody merges anyway.

`.github/workflows/ci.yml` runs **two jobs**. Select **both**:

- **`full install`** — the real suite. Postgres, MinIO, the parser corpus, the
  Playwright end-to-end tests against a real build. ~4 minutes.
- **`slim install (no optional deps)`** — the same install with optional
  dependencies absent. ~30 seconds.

The second one exists because a dependency that is only present by accident
works perfectly on the machine where it is present. It catches the import that
succeeds on your laptop, succeeds in the full job because something else pulled
the package in, and fails on a clean install. Skipping it because it is fast and
boring is skipping the only job that tests that specific thing.

If a job is ever renamed in `ci.yml`, the ruleset does **not** follow — it
matches on the name string. A renamed job silently becomes unselected, which is
the same as unprotected. Re-select it in the ruleset in the same change that
renames it.

---

## What CI green actually means here

**A task is not complete until CI is green on the pushed commit.** Local green is
not green, for the reasons in note 1 above. If CI cannot be read at all — no
auth, an API returning 404 — say so and name what would unblock it. Never infer
a result from "it passed locally", and never describe unverified work as done.

Related, and load-bearing: **no `skip`, `skipIf` or `runIf` on a missing key,
service or file.** A test that stands down when a dependency is absent reports
success while verifying nothing, and the report is what people act on. Fail
loudly instead, with a message naming what is missing and how to start it. Where
a conditional legitimately reduces what a run checked, print that it did, with
the count.

---

## History was rewritten once, on 2026-08-17

If you cloned before that date, your clone's `main` shares only its root commit
with the current one. Re-clone; do not try to merge or rebase across the
rewrite.

An audit found material from the test screenplays in seven tracked places — none
of them a script file — and it was redacted and purged with `git filter-repo`.
The scripts turned out to be publicly available, so nothing was a contract
breach, but the habit that put it there is worth knowing about before you write
your first commit message: see the `[EVERYONE]` rules in `CLAUDE.md` on what must
not appear in commit messages, comments, test names, CLI help or migration
examples, and `docs/parser-design.md` §11 for how it was found.
