# CLAUDE.md — Costume AI

Claude Code reads this file automatically on every prompt, so none of it needs repeating in individual prompts.

**Two people work in this repo.** This file used to be written in the first person, where every "I" meant the repo owner. It no longer is, because a second developer's Claude Code would read those as being about whoever was typing. Rules are now marked:

- **[EVERYONE]** — applies to whoever is at the keyboard. Most rules are these.
- **[OWNER]** — a rule about **Ritik (@SE7EN2028)** specifically, by name. If you are not Ritik, these still tell you the shape of the project, but the authority named in them is his and not yours.

Where a rule says "ask", it means ask **the human in your session**, unless it names Ritik explicitly — then it means Ritik, and a message in your session is not a substitute.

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
| `packages/**` — parser, LLM, db schema and migrations | **Ritik** | Changes here are his call. Read them freely; propose, don't merge. |
| Scene Studio: `apps/web/app/scene/`, `apps/web/components/SceneStudio.tsx`, `SceneCard`, `SceneStrip`, `ScenePanel` | **Ritik** | Same. |
| `apps/api/**` | **Ritik**, but a new endpoint for a new page is a normal request | Ask before changing an existing route's shape. |
| Every other page in `design/` | **the second developer** | Yours end to end: route, components, styling, tests. |
| `docs/parser-design.md`, `test/corpus/**` | **Ritik** | See the corpus rule below. |

**Shared surfaces — a change to either needs saying out loud first, not a note in the PR after the fact:**

1. **`apps/web/lib/tokens.ts`** and its mirrored `:root` block in `apps/web/app/globals.css`. Adding a token is usually fine. Changing what an existing one means is not a solo decision — it moves every screen at once.
2. **`apps/web/components/`**. Adding a component is fine. Changing the props or behaviour of one somebody else renders is not.

`apps/web/components/Sidebar.tsx` is shared by definition — it is how a new page becomes reachable. Flip an item from disabled to enabled in the same commit that makes the route real, never before.

---

## Standing rules

### [EVERYONE]

- **Never modify files under `test/corpus/expected/`** without **both**: (a) Ritik has explicitly said the expected output is wrong, and (b) the change lands with an entry in `packages/screenplay-parser/test/corpus/CHANGELOG.md` saying what moved and why. That directory is the source of truth; making a test pass by editing its expectation is the one unforgivable move here. A silent expectation edit is indistinguishable from a fixed bug in the diff and permanently so in the history. The same applies to `packages/llm/test/eval/` and its CHANGELOG.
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
- **A task is not complete until CI is green on the pushed commit.** Local green is not green. The remote pipeline differs from the local suite in exactly the ways that matter: absent services, absent optional dependencies, absent gitignored fixtures, a cold dependency install. If CI cannot be read at all (no `gh` auth, an API that 404s), say so explicitly and name what would unblock it. Never infer a result, and never describe unverified work as done.
- **A test that stands down when a dependency is missing is worse than no test.** It reports success while verifying nothing, and the report is what people act on. No `skip`, `skipIf`, or `runIf` on a missing key, service, or file — fail loudly with a message naming what is needed and how to start it. Where a conditional legitimately reduces what a run checked, PRINT that it did, with the count.
- **When the human in your session asserts something about the state of the disk — a file edited, a key present, a service running, a commit pushed — VERIFY IT before relying on it.** Check by name, not by trust, and say what you found.

  Nobody is in a position to observe your disk from a chat window. A stated fact about it is a reported *intention*, and an intention that did not land looks identical to one that did. It has already happened twice in one session here: a key was said to be added when the `.env` was untouched, and a push was said to have landed when `origin/main` was four commits behind. Neither was a lie and neither had an exotic cause. **Treat claims about the environment as hypotheses with a high prior, not as observations.** Claims about intent, priorities and what someone wants are different — those they *are* in a position to know, and they are not what this rule is about.

  Verification costs one command and it never costs a key.
- Never add a dependency without saying why in your summary. Prefer zero-dependency implementations for anything in `packages/screenplay-parser/src/`.
- TypeScript strict mode, no `any`, no non-null assertions (`!`). If types get awkward, that's usually the design telling you something.
- Every function that implements a screenplay-format rule gets a comment citing the rule (e.g. `// Scene numbers may be suffixed A-Z on inserted scenes: 47, 47A, 47B`).
- When you finish a task, run the verification command in the prompt and paste real output. Do not claim something passes without running it.
- If you're unsure about a screenplay formatting convention, say so and ask. Don't guess at industry conventions — wrong guesses here are expensive and invisible.
- **Never render an invented number, and never render a placeholder that looks like data.** A count is a claim. The prototype's `Projects 12` and its stock-photo scene cards are the failure mode; `apps/web/README.md` has the full list.

### [OWNER] — rules about Ritik specifically

- **NEVER PUSH unless Ritik explicitly says to.** Commit freely — as often as the work warrants. Pushing is his. `git push` is not a step taken on your own initiative, ever, including when everything is green and the work is obviously finished.

  **How this and the CI rule resolve, because they otherwise read as a contradiction:** the completion bar spans his approval rather than competing with it.

  1. Do the work. Commit it. Verify locally and report — say plainly that it is committed, not pushed, and that CI has therefore not run.
  2. **Stop.** Waiting is the correct end state for that turn, not an unfinished one. Do not push to satisfy the CI rule; the CI rule does not authorise a push.
  3. When he says push: push, wait for the run, read the result, paste it. Until that is green the task is still in progress — the bar is unchanged, it just starts after the go-ahead.

  **If you are not Ritik:** push your own branch freely — that is what branches are for, and it is what makes CI run at all. What you never do on your own initiative is push to `main`, and branch protection should make that impossible anyway. Never force-push a branch someone else has reviewed.
- Commits in this repo are authored solely by `SE7EN2028` on Ritik's machine. **Do not append `Co-Authored-By: Claude`** to any commit here.
- Ritik's local Postgres lives on **5433**, so he runs `POSTGRES_PORT=5433 pnpm dev`. That is his machine, not a project requirement. Do not put it in a script or a README as though it were.

---

## Branches and pull requests

**Nobody commits to `main` directly any more, including Ritik.** Every piece of work gets a branch off `main` named `<area>/<short-description>` — `web/characters-page`, `parser/super-demotion`, `docs/second-dev-onboarding` — pushed to the fork and opened as a pull request into `main`. CI must be green on the PR head before merge, and a PR that touches a shared surface (`apps/web/lib/tokens.ts`, `apps/web/globals.css`, `apps/web/components/`, anything under `packages/`) needs Ritik's review specifically; a PR confined to one unbuilt page does not, though it still needs green CI. Squash-merge, keep the branch name in the commit subject's scope, and delete the branch after merge. This convention exists because straight-to-`main` worked for one person and silently stops working for two: the first time two people push unrelated work to the same branch, the loser of the race discovers it as a conflict in something they never touched.

### Branch protection — settings for Ritik to click

Claude does not change GitHub settings. On **github.com/techcodie/Costume_AI → Settings → Branches → Add branch ruleset** (or *Add rule* on the classic UI), targeting `main`:

| Setting | Value | Why |
|---|---|---|
| Require a pull request before merging | ✅ on | The whole point. |
| Required approvals | **1** | Two people; anything higher deadlocks. |
| Dismiss stale approvals when new commits are pushed | ✅ on | An approval of a diff that no longer exists is not an approval. |
| Require status checks to pass | ✅ on | Then select **both** `ci.yml` jobs by name — `full install` and `slim install (no optional deps)`. An unselected check is advisory only, and the slim job is the one that catches a missing optional dependency. |
| Require branches to be up to date before merging | ✅ on | Stops "green on stale base" merges. |
| Require conversation resolution before merging | ✅ on | Cheap; stops review comments being merged past. |
| Block force pushes | ✅ on | |
| Restrict deletions | ✅ on | |
| Require linear history | ✅ on | Matches squash-merge. |
| Include administrators / *Do not allow bypassing* | ✅ on | Optional, and the one worth thinking about — with it on, the rules apply to you too, which is the point of writing them down. |
| Allow squash merging only | Settings → General → Pull Requests: squash ✅, merge commit ❌, rebase ❌ | One convention, not three. |

Leave "Require signed commits" off unless both machines already have signing configured; it fails confusingly and is not what this is protecting against.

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
  parser-design.md        Methods, scars, and what is parked and why. §3 §4 §7 §9 are load-bearing.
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
| **Declined mood** | The model looked and said none of the seven apply. Stored as `mood_declined`, deliberately distinct from "not analysed". ~25% of real scenes. |
