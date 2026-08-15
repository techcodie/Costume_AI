# CLAUDE.md — Costume AI

Drop this file at the repo root. Claude Code reads it automatically on every prompt, so none of it needs repeating in individual prompts.

---

## What we're building

An AI-assisted script breakdown and costume design platform for film/TV pre-production. Full product spec lives in `docs/architecture.md` — read it when a task touches system design.

**Current focus: the Scene Generator only.** Specifically the deterministic screenplay parser. Nothing else is in scope until the parser is green against the corpus.

## The one rule that governs everything

**The parser is the product. The LLM is a garnish.**

If a parsing problem looks like it could be solved by asking a model, that is the wrong instinct — solve it with a deterministic rule. Scene boundaries, scene numbers, page ranges, and speaking-character extraction are **never** the LLM's job. A costume director who finds one missing scene stops trusting the tool permanently.

The LLM's only job (later, not now) is mood, costume briefs, non-speaking character presence, and alias resolution.

## Standing rules

- **Never modify files under `test/corpus/expected/`** unless I explicitly say the expected output is wrong. That directory is the source of truth; making a test pass by editing its expectation is the one unforgivable move here.
- Never add a dependency without saying why in your summary. Prefer zero-dependency implementations for anything in `packages/screenplay-parser/src/`.
- TypeScript strict mode, no `any`, no non-null assertions (`!`). If types get awkward, that's usually the design telling you something.
- Every function that implements a screenplay-format rule gets a comment citing the rule (e.g. `// Scene numbers may be suffixed A-Z on inserted scenes: 47, 47A, 47B`).
- When you finish a task, run the verification command in the prompt and paste real output. Do not claim something passes without running it.
- **NEVER PUSH unless I explicitly say to.** Commit freely — as often as the work warrants. Pushing is mine. `git push` is not a step you take on your own initiative, ever, including when everything is green and the work is obviously finished.
- **A task is not complete until CI is green on the pushed commit.** Local green is not green. The remote pipeline differs from the local suite in exactly the ways that matter: absent services, absent optional dependencies, absent gitignored fixtures, a cold dependency install.

  **How these two resolve, because they otherwise read as a contradiction:** the completion bar spans my approval rather than competing with it.

  1. Do the work. Commit it. Verify locally and report — say plainly that it is committed, not pushed, and that CI has therefore not run.
  2. **Stop.** Waiting on me is the correct end state for that turn, not an unfinished one. Do not push to satisfy the CI rule; the CI rule does not authorise a push.
  3. When I say push: push, wait for the run, read the result, paste it. Until that is green the task is still in progress — the bar is unchanged, it just starts after my go-ahead.

  If CI cannot be read at all (no `gh` auth, a private repo, an API that 404s), say so explicitly and name what would unblock it. Never infer a result, and never describe unverified work as done.
- **A test that stands down when a dependency is missing is worse than no test.** It reports success while verifying nothing, and the report is what people act on. No `skip`, `skipIf`, or `runIf` on a missing key, service, or file — fail loudly with a message naming what is needed and how to start it. Where a conditional legitimately reduces what a run checked, PRINT that it did, with the count.
- If you're unsure about a screenplay formatting convention, say so and ask. Don't guess at industry conventions — wrong guesses here are expensive and invisible.
- **When I assert something about the state of your environment — a file edited, a key present, a service running, a commit pushed — VERIFY IT before relying on it.** Check by name, not by trust, and say what you found.

  I am not in a position to observe that disk. When I state its contents as fact I am reporting an intention, and an intention that did not land looks identical to one that did, from where I'm sitting. It has already happened twice in one session: I said a key was added when the `.env` was untouched, and I said a push had landed when `origin/main` was four commits behind.

  Neither was a lie and neither had an exotic cause — no second machine, no stale cache. I asserted a state I had no way to observe. **Treat my claims about the environment as hypotheses with a high prior, not as observations.** Claims about intent, priorities and what I want are different; those I *am* in a position to know, and they are not what this rule is about.

  The failure mode this prevents is the expensive one: proceeding on an assumption that quietly does not hold, and reporting success for work that never happened. Verification costs one command and it never costs a key — check for the variable by NAME, never print, echo, cat or log a value.

## Repo layout

```
apps/
  api/                    Fastify API (not started)
  web/                    Next.js frontend (not started)
packages/
  screenplay-parser/      ← all current work happens here
  db/                     Drizzle schema (not started)
docs/
  architecture.md         Full system design + build plan
```

## Working style

- Small, reviewable changes. One prompt = one coherent unit of work.
- Tests before implementation where the prompt says so — the corpus harness exists specifically so we can't fool ourselves.
- Explain trade-offs briefly in your summary; don't write essays in code comments.
- If a task turns out to be bigger than the prompt implies, stop and tell me rather than half-doing it.

## Domain glossary

| Term | Meaning |
|---|---|
| **Slugline** / scene heading | `INT. WAR ROOM - NIGHT`. Starts a scene. |
| **Secondary slugline** | `LATER`, `BACK TO SCENE`, `INTERCUT` — looks like a heading, **does not** start a new scene |
| **Character cue** | All-caps name above dialogue, at ~3.7" margin |
| **Extension** | `(V.O.)`, `(O.S.)`, `(CONT'D)` after a cue. `(V.O.)` = not physically present |
| **Eighths** | Industry unit of scene length. A page = 8/8. Scene length reported as e.g. `3 2/8` |
| **Scene number** | Locked at shooting schedule. Inserted scenes get letters: 47, 47A, 47B. **Never auto-renumber.** |
| **Dual dialogue** | Two characters speaking simultaneously, printed side by side in two columns |
| **Shooting script** | Has locked scene numbers in both margins, revision marks, colored pages |
| **Spec script** | No scene numbers. Most of what we'll get early on. |
