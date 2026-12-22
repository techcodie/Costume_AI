# Checks: what to run, when, and how to report

For the owner and for every working session in this repository. Read it before
calling anything done.

- Figures marked **19 Dec** were measured on `main` at `76866c74` (parser
  0.6.2) on 19 Dec 2026 between 04:05 and 04:30 IST, at load average 4 to 7
  with 9.2 of 10 GB swap in use. They are slow-machine figures.
- Figures marked **carried** come from an earlier run and say which.
- A command that exists only on an unmerged branch says **lands with
  `<branch>`**. Until that branch merges, the command is not on `main`.
- What this page says about other branches was read from their heads
  between 05:00 and 05:50 IST on 19 Dec. Several were still moving: before
  acting on a line, check it against the branch's head.

## The short version

1. While coding: the unit suite and the typecheck of what you touched (T1).
2. Before every commit: the privacy pass (T0).
3. Before saying "done": the walk for the feature (§4). That means real-looking
   input, every role that sees it, and phone and laptop widths. Open and look
   at every screenshot.
4. Report with the runner's own lines, and say what you did not check (§5).

---

## 1. The rule

**A feature is not done until it has been used the way a person would use it,
and the result has been looked at.** Unit tests, typechecks and green specs are
needed, but they are not testing in this sense.

"Tested" means all three of these:

| | What | How you show it |
|---|---|---|
| a | The checks for what you touched ran green | The runner's own lines, pasted (§5) |
| b | You used it like a person would: real-looking input (the synthetic scripts, a full studio), every role that sees it, at phone and laptop widths, and you looked at the result | The walk's checklist from §4, with each screenshot opened |
| c | You said what you did not check | A "Not checked" line in the report, with the reason |

**Why this page exists.** On the 19 December call the client said we hand work
over without uploading scripts ourselves and clicking through to see whether
the screen breaks. He asked that every kind of script he receives be tried
first: songs, web series, live concerts and more, at least fifteen kinds,
before anything is called done.

**Two claims. Never let one stand in for the other.**

| Claim | Checked by |
|---|---|
| The parser reads the script right | The corpus and the synthetic checker (T2) |
| The screen shows what the parser read | The walk (§4): the page's scene count equals the parser's, and every card is there once |

A green corpus says nothing about the screen. A screen that looks fine says
nothing about whether a scene is missing.

**Fresh and full.** Every browser spec makes its own fresh, empty organisation.
That is the right surface for first-use bugs (CLAUDE.md, "a fresh org is a
distinct test surface"). A person, though, meets a full studio. So walk both: a
fresh org, and the demo studio from `pnpm dev --demo`.

---

## 2. The catalogue

What each check needs:

- **none**: pure, with no services.
- **PG**: Postgres.
- **S3**: MinIO.
- **R**: Redis.
- **M**: Mailpit.
- **ff**: `ffmpeg` on `PATH`.
- **built**: the workspace packages are built.

The service ports are environment variables: `POSTGRES_PORT`, `MINIO_PORT`,
`REDIS_PORT`, `MAILPIT_SMTP_PORT` and `MAILPIT_UI_PORT`. This Mac's values are
in §6.

**Build the packages before any service suite or browser run that follows a
change under `packages/`:**

```sh
pnpm turbo run build --filter=@costume/api      # parser, then llm, then db, then api
```

The API and the browser suite run the BUILT `dist/` of the parser, llm and db
packages, not their source. If you skip this step, you test the previous code
and get a green for it. `scripts/dev.mts` records the time this happened: a
parser fix took a script from 1 scene to 112 in the CLI, and the browser kept
showing 1.

### T0 · Every commit (seconds, nothing running)

| # | Check | What it proves | Paste |
|---|---|---|---|
| T0.1 | Read `git diff --cached` and the commit message, by eye | No real script material: no title, character name, line of dialogue, slug, date or setting. No media (videos, photos, screenshots). | "staged diff read" |
| T0.2 | Key and real-word scan (block below) | Nothing key-shaped is staged. No word from a real script you read this session is staged. | "key scan: 0 lines; real-word scan: 0 lines" |
| T0.3 | Decoy check (block below) | The private and output folders are still closed | `closed` × 8 |
| T0.4 | `git status --short` | Only your own files are staged. Never `apps/web/tsconfig.json`, never `apps/web/playwright.config.ts`. | the staged list |

```sh
# T0.2. These print LINE NUMBERS ONLY, never what matched. Expected output: nothing.
git diff --cached -U0 | grep -n -E 'sk-[A-Za-z0-9_-]{16,}|rzp_live_[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{8,}\.eyJ|BEGIN [A-Z ]*PRIVATE KEY' | cut -d: -f1
# If you read a real script this session, keep its title, character names and
# places in a private file OUTSIDE the repository, then run:
git diff --cached -U0 | grep -n -i -F -f "$REAL_WORDS" | cut -d: -f1
grep -n -i -F -f "$REAL_WORDS" .local/commit-msg.txt | cut -d: -f1   # the message, before git commit -F
```

```sh
# T0.3. Every line must say "closed". Checked 19 Dec: all 8 closed.
for p in packages/screenplay-parser/test/real/x.pdf packages/llm/test/eval/real/x.json \
         packages/llm/test/eval/real-labels/x.json design/uploads/x.html .local/x.md \
         docs/screens/x.png apps/web/test-results/x.png packages/screenplay-parser/test/corpus-out/x.json; do
  git check-ignore -q "$p" && echo "closed  $p" || echo "OPEN    $p"
done
```

The decoy check proves that the FOLDERS are closed. It says nothing about a
name in a comment, a test or a commit message. That is what T0.1 and T0.2 are
for. The full audit method is in `docs/parser-design.md` §11 (gap G8).

### T1 · Pure checks (seconds; run while coding)

| # | Check | What it proves | Command | Needs | Time | Paste (19 Dec, `76866c74`) |
|---|---|---|---|---|---|---|
| T1.1 | Parser unit | Every parser rule's own tests | `pnpm --filter @costume/screenplay-parser run test` | none | 2.5 s, 19 Dec | `Test Files  27 passed (27)` and `Tests  332 passed (332)` |
| T1.2 | LLM unit | Prompts agree with their schemas; pricing, provider capabilities, spend ceilings | `pnpm --filter @costume/llm run test` | none (parser built) | 1.6 s, 19 Dec | `Test Files  11 passed (11)` and `Tests  290 passed (290)` |
| T1.3 | Web unit | The pure logic in `apps/web/lib/` | `pnpm --filter @costume/web run test:unit` | none | 1.4 s, 19 Dec | `Test Files  38 passed (38)` and `Tests  436 passed (436)` |
| T1.4 | Help guides current | The API's copy of the page help matches `apps/web/lib/help.ts`, `apps/web/lib/nav.ts` and `docs/whats-new.md` | `pnpm guides:export && git diff --exit-code apps/api/src/help/guides.generated.ts && echo "guides current"` | none | under 1 s, 19 Dec | `guides current` |
| T1.5 | Typecheck, per package | Strict TypeScript (there is no linter, see G13) | block below | the packages it imports, built (the block's first line) | not measured 19 Dec | `tsc exit 0` |

```sh
# T1.5. On this Mac, ONE typecheck at a time, under the tsc lock (§6).
pnpm turbo run build --filter=@costume/api      # once: builds the parser, llm, db and api, which the others import
pnpm --filter @costume/screenplay-parser run typecheck; echo "tsc exit $?"    # likewise @costume/llm, @costume/db, @costume/api
(cd apps/web && NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit; echo "tsc exit $?")   # the web's tests and lib/proxy.ts import @costume/api
```

`tsc` prints nothing when it passes, so paste the exit line. `pnpm lint` fails
on purpose, because no linter is configured (`scripts/lint.mts`). Never report
"lint clean" unless you mean `corpus:lint`.

### T2 · The parser (seconds; run after ANY parser or corpus change)

| # | Check | What it proves | Command | Time | Paste (19 Dec) |
|---|---|---|---|---|---|
| T2.1 | Corpus | 57 hand-checked fixtures (txt 30, pdf 22, fdx 3, fountain 2) still parse to their expected boundaries, characters and per-scene fields | `pnpm corpus` | 1 s | `CORPUS GREEN — boundaries, characters, hard assertions and per-scene fields` |
| T2.2 | Corpus lint | Each fixture agrees with its own expectation file | `pnpm corpus:lint` | under 1 s | `CORPUS LINT CLEAN` |
| T2.3 | Corpus mutation | Switch off each rule in turn: the corpus notices | `pnpm corpus:mutate` | 5 s | `GUARDED: 19 of 23, 4 allowlisted gap(s), 0 unexpected` |
| T2.4 | Synthetic checker (**lands with `parser/synthetic-scripts`**) | The parser against every invented script in `test/synthetic/`, whose truth we wrote. The set grows: 35 ids at `cbc5341a`, 79 ids and 209 files at `b2617718` (05:28, 19 Dec), 84 ids and 217 files at `907e2e81` (05:39) | `pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/check.mts` (add `<id>`, `--diffs 20` or `--time`) | 2 s at 35 ids | its last line, `<n> script(s), <m> file(s) checked. …`, and the exact/DIFF tally |
| T2.5 | The client's episodes | Real scripts still parse to the same scene counts | the loop below | 9 s | the ten `hash scenes/pages/cast` rows |
| T2.6 | Re-parse impact | What a new parser version does to scripts already stored | see below | per script | before → after, per script |

**Never edit `test/corpus/expected/`** to make T2.1 pass. Editing it needs the
owner's word that the expectation is wrong, plus an entry in
`packages/screenplay-parser/test/corpus/CHANGELOG.md` (CLAUDE.md).

**T2.4 is a measurement, not a pass/fail test.** It prints a table per script
and format with RESULT `exact` or `DIFF`. Compare it with the last recorded
tally. A row that was `exact` and is now `DIFF` is a regression, and it must be
explained before merging.

Recorded on parser 0.6.2 (`main` `76866c74`), with the synthetic set at
`cbc5341a` (35 ids, 102 files):

- Screenplays: 53 exact and 37 DIFF, out of 90 files.
- Documents that are not screenplays: 12 DIFF out of 12.

That tally belongs to that set. A later run checks more ids, so compare it id
by id and format by format, never by the totals.

Never edit a `truth.json` to agree with the parser.

**T2.5: the client's ten episodes, read in place, never copied in.** Set
`EPISODES_DIR` to the folder's absolute path. Do not write that path into any
file in the repository. The loop prints only a hash prefix and three counts:

```sh
for f in "$EPISODES_DIR"/*.pdf; do
  h=$(shasum -a 256 "$f" | cut -c1-8)
  out=$(pnpm --filter @costume/screenplay-parser -s cli "$f" --stats --redact 2>/dev/null); rc=$?
  if [ $rc -ne 0 ]; then echo "$h FAILED (exit $rc)"; continue; fi
  printf '%s %s\n' "$h" "$(printf '%s\n' "$out" | awk -F '  +' '$1=="scenes"{s=$2} $1=="pages"{p=$2} $1=="characters"{c=$2} $1=="header style"{st=$2} END{if (s ~ /^[0-9]+$/ && c ~ /^[0-9]+$/ && p ~ /^[0-9]/) print s"/"p"/"c, st; else print "FAILED (no scenes, pages or characters row)"}')"
done
```

The awk matches each row by its WHOLE label: the CLI pads labels and puts at
least two spaces before the value, so `-F '  +'` makes the label one field.
An earlier version matched on the first word, and `parser/fixes-19-dec` adds a
row `scenes with no speaker` after `scenes`, which then overwrote the count
with the word `with`. A row that is not a number now prints `FAILED`.

Recorded 19 Dec on `76866c74`, the same in two runs, and the same again at
05:30 with the corrected awk, run under zsh and under sh. The rows are
scenes/pages/cast, and every one was read with the `scene_keyword` header
style:

| hash | scenes/pages/cast | hash | scenes/pages/cast |
|---|---|---|---|
| `71e82635` | 56/27/29 | `97eb71cb` | 45/22/19 |
| `ae573d9c` | 39/20/19 | `b95f01c4` | 46/23/13 |
| `e7343d20` | 41/22/25 | `e238165c` | 46/26/16 |
| `3dc6dde1` | 53/27/27 | `f5484167` | 45/27/27 |
| `1a3f1b8b` | 53/25/24 | `5ee50021` | 57/34/33 |

Match the rows by hash, never by their position in the list. The rules:

- **Scenes** must not move unless the change explains why.
- **Cast** may move with a fix to who speaks. Record the old figure and the new
  one.
- When `parser/fixes-19-dec` merges, the parser becomes 0.7.0. Re-record this
  table then, with the reason for every change.

**Do not paste the CLI's own output for a real script.** On `main` up to
`76866c74`, `--redact` is incomplete:

- `--json` prints the whole parse in clear: every line, slug and cue.
- `--stats`, `--warnings-only`, `--batch` and the error lines print the file's
  name, which is usually the script's title. An error line prints the whole
  path.
- The warning messages under `--stats` and `--warnings-only` quote headings.
- A watermark warning names a sample of the text it removed, unquoted, so the
  redactor misses it: a production's name, or the name on an "Issued to"
  line.
- The redactor clears only what sits between a pair of double quotes, pairing
  the marks left to right (`quoted` in `src/redact.ts`). A heading typed with
  a double quote of its own throws the pairing off, and part of it prints in
  clear.

The fixes are five commits on `parser/fixes-19-dec` (read at 05:45, 19 Dec),
not one:

| Commit | Time | Fixes |
|---|---|---|
| `5dda36ff` | 04:04 | `--json`, `--stats`, `--warnings-only` and the batch table |
| `ed00e79a` | 04:31 | the watermark warning's sample |
| `dc4ae671` | 04:37 | a revision label the writer typed, under `--redact --json` |
| `ea7073f9` | 04:39 | the error lines that name a path or a folder |
| `35d4dce4` | 05:23 | a heading that prints its own double quote, in the warnings and in the `--why`, `--explain` and `--report` verdicts |

Trust `--redact` on a client episode only when the whole branch has merged
and both of its CLI tests pass on the merged tree:

```sh
for t in cli-redact-output cli-redact-canary; do
  git cat-file -e origin/main:packages/screenplay-parser/test/$t.test.ts && echo "$t on main"
done
pnpm --filter @costume/screenplay-parser exec vitest run test/cli-redact-output.test.ts test/cli-redact-canary.test.ts
```

Paste the runner's `Tests  <n> passed (<n>)` line. Do not test one SHA with
`git merge-base --is-ancestor`: pull requests here are squash-merged, so none
of these SHAs ever becomes an ancestor of `main`, and the branch may gain
another fix after 05:23. Even then, read a redacted output yourself before
pasting any of it. Until then, use only the loop above.

**T2.6: re-parse impact.** A parser change that can alter any scene list must
bump `PARSER_VERSION` (`packages/screenplay-parser/src/parse.ts`; the rule is
written above the constant).

1. Every stored script made with an older parser then shows a banner in Scene
   Studio: "This breakdown was made with parser …; the current one is …".
2. The banner carries a preview from `GET /v1/scripts/:id/reparse/preview`,
   which writes nothing. It shows:
   - scenes now → after;
   - how many matched exactly, by heading, by position only, and how many are
     new;
   - existing scenes that would have no counterpart;
   - paid analyses that would lose their scene.
3. On the demo stack, write that down for every stored script BEFORE pressing
   **Re-parse with the current parser**.
4. Never re-parse on the live site without the owner's say-so.

### T3 · The service suites (minutes; one at a time)

Build the packages first (see the top of §2). Start the stack and check it is
ready (§6).

| # | Check | What it proves | Command | Needs | Time (carried) | Paste |
|---|---|---|---|---|---|---|
| T3.1 | DB suite | Migrations, row-level security, constraints, schema-equals-database, parser-to-schema coverage | `pnpm --filter @costume/db run test` | PG, built | 32 s (16 Dec) | `Tests  2807 passed (2807)` (16 Dec) |
| T3.2 | API suite | Every route over HTTP, against a real database and object store | `pnpm --filter @costume/api run test` | PG, S3, R, M, ff, built | 1,120 s, about 19 min (16 Dec) | `Test Files  222 passed (222)` and `Tests  3159 passed (3159)` (16 Dec) |

The 16 Dec figures are from the Fashion Law branch's runs, just before it
merged as #97.

- Each suite has its OWN database: `costume_db_test` and `costume_api_test`.
  When two worktrees share one Postgres, give each worktree its own names with
  `DB_TEST_DB=costume_db_test_<worktree>` and
  `API_TEST_DB=costume_api_test_<worktree>`. Otherwise one run resets the
  other's tables halfway through.
- **Separate names stop one run resetting another's tables. They do not stop
  two runs exhausting one server.** Each of these suites resets schemas, and
  so does every browser run. This Mac's notes (6 Dec) record that a DB or API
  suite running beside a browser run on the shared Postgres failed with "out
  of shared memory"; that is why its `max_locks_per_transaction` was raised
  (G15). So on a shared Postgres, the DB suite, the API suite,
  `test:no-skips` (which re-runs both), T6.9 and every browser run take the
  same lock, one at a time (§6).
- What the API suite needs, and where:
  - Postgres.
  - MinIO, with the bucket `costume-test`.
  - Redis, for `events.test.ts`, `health.test.ts` and `transcription.test.ts`.
  - Mailpit, for `mail.test.ts` and `cms-messaging.test.ts`.
  - `ffmpeg`, for `transcription.test.ts`, `transcription-compat.test.ts` and
    `training-videos.test.ts`.
- A missing service fails the suite loudly, with instructions. That is by
  design: nothing in this repo skips.
- **A new CHECK constraint:** its test must INSERT the offending row, expect the
  refusal, and name the constraint that refused it
  (`packages/db/test/constraints.test.ts`; CLAUDE.md, "a check is satisfied by
  true and by unknown").

### T4 · Browser specs, targeted (each run pays for a build, about 3 min carried from 18 Dec)

Run from `apps/web`, under the e2e lock. On this Mac, use the block in §6. Each
run:

- starts the fake outside services (`tests/fake-sources.mts`);
- migrates `costume_web_e2e` and starts the API from source;
- runs `next build` into `.next-e2e`, then `next start`.

Image, text and transcription providers are fake. Settings: one worker, zero
retries, 90 s per test. Every test makes a fresh org.

```sh
cd apps/web
npx playwright test tests/scene-studio.spec.ts tests/one-parse-path.spec.ts --output ../../.local/e2e-$(date +%Y%m%d-%H%M)
```

- **Batch the specs into one invocation.** Every invocation pays for the build.
- **Always pass `--output` with a new folder.** Playwright empties its output
  folder at the START of every run, whatever `preserveOutput` says (G16). The
  `--output` folder keeps the previous run's evidence.
- **The visual tour writes to `apps/web/test-results/visual-tour/` whatever
  `--output` says.** Copy it before the next run. The synthetic sweep's
  gallery (lands with `web/synthetic-ui-sweep`) is different: it is written
  to `<output>/synthetic-walk/`, inside the run's own `--output` folder, so a
  new `--output` folder keeps it. Without `--output` it lands in
  `apps/web/test-results/synthetic-walk/`, and the next run empties it.
- Paste Playwright's own summary, `<n> passed (<time>)`, plus every failed
  test's `file:line › title`.
- **Two sweeps, and only one of them is in a full run** (heads read at 05:45,
  19 Dec):
  - `synthetic-scripts-ui.spec.ts` (**lands with `web/synthetic-ui-sweep`**):
    every synthetic file through the picker. It sits in `tests/`, so it is in
    every `playwright test` that names no file. Every test carries
    `@synthetic`; `--grep-invert @synthetic` leaves it out. A full run that
    left it out is not a full run: say so next to the summary.
  - The no-break sweep (**lands with `web/ui-no-break`**): every page, as
    each of 12 roles, at 390, 1024 and 1440, on a big-data org it seeds
    itself. It sits in `apps/web/sweep/`, which the suite's config never
    reads, and runs only under its own config: through the §6 block, with
    `-c playwright.sweep.config.ts` in place of the spec files (`-g <role>`
    for one role). Its own doc reckons about an hour to an hour and a half on
    one worker, and expects it to go red on its first runs, because finding
    breaks is its job. Report it as a line of its own. `pnpm test:no-skips`
    lists both configs, so its file must still load.
- **This branch's own new and changed specs:**

  ```sh
  git diff --name-only --diff-filter=AM origin/main...HEAD -- 'apps/web/tests/*.spec.ts' 'apps/web/tests/journeys/*.spec.ts' | sed 's#^apps/web/##'
  ```

- **The specs that touch an API route:** `grep -rln "<route path>" apps/web/tests`.

### T5 · The person-style walk

See §4. It is a check like the others, and it goes in the report like the
others.

### T6 · Before merge, before deploy (hours; once, in this order, on the merged tree)

| # | Check | Command | Needs | Time | Paste |
|---|---|---|---|---|---|
| T6.1 | Build | `pnpm turbo run build --filter=@costume/api` | none | not measured 19 Dec | exit 0 |
| T6.2 | T1 for every package, then T2.1 to T2.5 | as above | none | T1.1 to T1.4 and T2.1 to T2.5 under a minute, 19 Dec; the typechecks not measured | their lines |
| T6.3 | DB, then API | T3.1, then T3.2 | all services, under the e2e lock (§6) | about 20 min (carried) | their lines |
| T6.4 | Full browser suite, body specs included | `npx playwright test --output ../../.local/e2e-full-$(date +%Y%m%d-%H%M)` from `apps/web`, through the §6 block | all services, under the e2e lock | 1.8 h (carried, 18 Dec), before the synthetic sweep in T4. The no-break sweep is a run of its own. | the summary, as `<n> passed (<time>)` and `<n> failed`, every failed line, and what was left out |
| T6.5 | No skips, no silent files | `pnpm test:no-skips` | all services, under the e2e lock. It re-runs every vitest suite and lists the browser files with `--list`. | about the API suite's time | `every test file produced a result, and nothing skipped` |
| T6.6 | Every turbo task has an implementer | `pnpm test:no-empty-tasks` | none | under 1 s, 19 Dec | `every one of 5 turbo tasks has an implementer` |
| T6.7 | Performance budgets | `pnpm --filter @costume/web perf:budget -- --dist .next-e2e`. Add `--url <origin>` for the sign-in's paint time. | a built `.next-e2e` | not measured 19 Dec | each budget's line. "Not measured" is not a pass. |
| T6.8 | Before a deploy: migration rehearsal | Build a fresh database with the code that is LIVE. Then run the new code's `pnpm --filter @costume/db run migrate`, `pnpm demo:login` and `pnpm demo:roles` on it TWICE. | PG | not recorded | First run: `applied N migration(s): …`. Second run: `applied 0 migration(s):`. Every exit 0. The second run changes no table's row count. |
| T6.9 | Before a deploy: rollback rehearsal | Run the OLD `main`'s API suite against a database carrying the new migrations | all services, under the e2e lock | about the API suite's time | the summary, with each failure explained in the runbook |

- Worked examples of T6.8 and T6.9: `docs/deploy-11-dec.md` (the rehearsal
  table) and `docs/deploy-16-dec-fashion-law.md` step 8.
- **Never run the root `pnpm test` on the shared Mac.** It runs every package
  at once, including about two hours of browser tests. Its turbo `test` task
  also runs in strict environment mode: `REDIS_PORT`, `MAILPIT_*`,
  `SMTP_PORT`, `E2E_*_PORT`, `DB_TEST_DB` and `API_TEST_DB` are not in
  `turbo.json`, so they never reach the suites. A machine with moved ports goes
  red for a reason unrelated to the code (G17). Run the suites one after
  another with `pnpm --filter`, as above.
- **The body-simulation specs** (`pnpm --filter @costume/web test:body` lists
  40) run only inside T6.4. They belong to another owner. Never run them alone
  as a diagnostic (CLAUDE.md). Never set `BODY_FIGURE_GOLDEN`.

### T7 · After a deploy (minutes, on the server and in a browser)

| # | Check | What it proves | Paste |
|---|---|---|---|
| T7.1 | The switch block's two `curl` lines (in the latest `docs/deploy-*.md`) | The web answers, and the API's code and database agree on migrations | `web 200` and `{"ok":true,"migrations":{"expected":N,"applied":N}} api 200`. N must be equal on both sides, and equal to the number of `.sql` files in `packages/db/migrations` on the deployed commit (223 on `76866c74`). |
| T7.2 | The runbook's browser steps, signed in as a designer and as an admin | The new pages open with real data | each step: what it showed |
| T7.3 | The short live walk: sign in; open Scene Studio, a project, a mood board and `/admin`; then the same pages on a phone at 390 | Nothing that worked before broke | per page: opened, or the finding |
| T7.4 | Before turning on **AI pictures from mood-board notes** (**lands with `web/real-image-generation`**): `scripts/image-smoke.mts`, once, inside the live API container, as `docs/image-generation.md` gives it. **Only with the owner's go-ahead: it spends money on one real picture.** | The live key may use the image model. The fake provider and the local stand-in cannot prove that. | the provider, model, size, tokens, cost and hash-prefix lines it prints (never a key), or the service's own reason and exit 1 |

- Never run `pnpm smoke` against the live site. It signs in through the
  development login, which exists only under `pnpm dev` with `DEV_LOGIN=1` and
  is refused in production.
- Never set `DEV_LOGIN` in production.
- Never upload a real script to the live site to "see if it works" without the
  owner's say-so.

---

## 3. When to run what

| What changed | Run, in this order | Walk (§4) |
|---|---|---|
| Anything, while working | T1 for the packages you touched | — |
| **Every commit** | T0 | — |
| Parser source or a corpus fixture (`packages/screenplay-parser`) | T1.1 and the parser typecheck. Then ALL of T2: corpus, corpus:lint, corpus:mutate, the synthetic checker, the episodes loop, and the re-parse impact when `PARSER_VERSION` moves. Then build, and run the upload-path specs (row below). | 4.1 |
| A migration, the schema or a CHECK (`packages/db`) | T3.1 (the constraint test asserts the refusal), then T3.2. Before deploy: T6.8. | the feature's walk |
| A seed, a column `DEFAULT`, anything run at org creation or first use | The browser specs of that feature: each makes a fresh org, so that run is the check, not clicking on a warm localhost. Then T3.1 and T3.2. | the walk on a fresh org AND on the demo studio |
| An API route (`apps/api`) | T3.2. The specs that call it (`grep -rln "<route path>" apps/web/tests`). `costume-errors-match-the-api.spec.ts`. | the feature's walk |
| A page or a component (`apps/web`) | T1.3 and the web typecheck. The specs that visit it. The always-set: `reachability`, `security-pass`, `no-page-scrolls-sideways`, `buttons-wrap-on-a-phone`, `accessibility`, `visual-tour`, `links-from-registry`, `link-integrity`, `no-model-claims`, `failure-visibility`. Plus the no-break sweep (**lands with `web/ui-no-break`**), which no full run includes: `-c playwright.sweep.config.ts -g <role>` through the §6 block runs one role (T4). **Blind spot:** inside the client's frame, `.sv-root { overflow-x: clip }` (`apps/web/app/studio-app.css`, line 240 on `main`) cuts off what runs past the window instead of scrolling, so `no-page-scrolls-sideways` and `buttons-wrap-on-a-phone` cannot fail on a framed page. Until the sweep merges, cut-off text on a framed page is checked only by looking (4.6, G20). | 4.6, plus the feature's walk |
| `apps/web/lib/tokens.ts` or `apps/web/app/globals.css` (shared: say so first) | `tokens-mirror-the-stylesheet`, `no-hardcoded-colour`, `class-prefixes-are-registered`, `themes`, `readable-text`, plus the always-set | 4.6 at all four breakpoints |
| Page help, the menu or `docs/whats-new.md` | T1.4. `help-guides-current.spec.ts` in the next browser run. | — |
| The upload or parse path (Scene Studio, script routes) | `scene-studio*.spec.ts`, `one-parse-path`, `script-pages`, `scripts-tab`, `long-script-loads-whole`, `canvas-reader-long-script`, `book-paginates-from-the-parser`, `scenes-by-key`, `scene-keys`, `story-day-*.spec.ts`, `delete-a-script`, `breakdown-print`, `journeys/script-to-screen.spec.ts`. Then `synthetic-scripts-ui.spec.ts`, which lands with `web/synthetic-ui-sweep`. Once `web/scene-studio-format` merges, also `scene-frames.spec.ts`: the `scene-studio*` glob does not match it. | 4.1 |
| Scene Studio's frames: the filmstrip, its arrows, "+" and "⇄", the "Find a scene or character" box (**lands with `web/scene-studio-format`**) | T1.3, which then holds `scene-frame.test.ts`, `scene-frame-render.test.ts` and `scene-frame-contrast.test.ts`, and the web typecheck. `scene-frames.spec.ts`, then the upload-path row above. The branch also changes `apps/web/lib/tokens.ts` and `apps/web/app/globals.css`, so the tokens row below applies too. | 4.1, with its frame steps |
| The `/admin` CMS | That group's `cms-*.spec.ts` or `admin-*.spec.ts`, and `cms-sidebar-sirs.spec.ts` | 4.5 |
| Live editing | `cms-live.spec.ts` and `cms-live-words.spec.ts` (`cms-live-inert.spec.ts` lands with `web/qa-18-dec`) | 4.7 |
| Mood boards, the image workspace, pictures drawn from the Look studio | `moodboards*.spec.ts` and `image-workspace*.spec.ts`. With `web/real-image-generation`: `moodboard-generate-from-notes.spec.ts` and `look-garment.spec.ts`; the API's `moodboard-generations`, `garment-images`, `look-studio`, `look-wardrobe`, `board-prompt`, `image-provider`, `provider-failure`, `feature-chain` and `feature-switches` tests; the unit `board-generations.test.ts` and `look-garments.test.ts`. Its migration (0234): the migration row. Before the switch goes on live: T7.4. | 4.3 |
| The library assistant (lands with `web/assistant-v1`, then `web/assistant-voice`) | `assistant*.spec.ts` (chat, talk, pictures, pictures-admin, document), `ai-helper.spec.ts`, `cms-assistant.spec.ts` and `no-model-claims.spec.ts`, which both branches change. The API's `assistant*.test.ts` and `ways-in.test.ts`. The unit `assistant*.test.ts` and `cms-assistant.test.ts`, in T1.3. Their migrations (0232, 0235) change `constraints.test.ts` and `rls.test.ts`: the migration row applies too. | 4.2 |
| Promo videos (`scripts/promo`, **lands with `ops/promo-videos`**) | `pnpm exec tsx scripts/promo/record.mts --check` (opens no browser). `pnpm exec tsc -p scripts/promo/tsconfig.json` under the tsc lock: no package typecheck covers these files. The unit `promo-*.test.ts`, in T1.3. For a finished recording, the publish dry run: `publish.mts --video <file> --to <platforms>`, with no `--post`. | a person reads `record.mts --storyboard` before anything is recorded |
| The lock helper (`scripts/locked.sh`) | `sh scripts/locked-selftest.sh`, then again with `RUN_WITH=zsh`, `bash` and `dash` in front | — |
| The breakdown approval (lands with `web/breakdown-approval`) | The browser journey `breakdown-approval.spec.ts`, the API's `breakdown-approvals.test.ts` and `breakdown-approval-document.test.ts`, and the unit `breakdown-approval.test.ts` | 4.4 |
| LLM prompts or providers (`packages/llm`) | T1.2 and its typecheck. Run `pnpm --filter @costume/llm eval` only with the owner's go-ahead, because it calls paid models. | — |
| The body simulation (`MeasurementCanvas.tsx`, the body and measurement specs) | **Report only.** Its specs run only inside T6.4. | — |
| Docs only | T0 | — |
| **Before opening a PR** | `git fetch origin && git merge origin/main`. Then T1 for every touched package, the branch's own new and changed specs (T4 recipe), the walk, and T0. | yes |
| **Before merge** | Fetch and merge `origin/main` again. Then T6.1 to T6.6 on the merged tree. | everything the PR touched |
| **Before a deploy** | T6 in full on the exact commit being deployed, including T6.7, T6.8 and T6.9 | the T7 list, walked locally first |
| **After a deploy** | T7 | T7.3 |
| A daily update to the client | — | the §5 template |

**Many branches, one test window, one Mac.**

1. Per branch: T1, T2 if it touches the parser, and its own new and changed
   specs, under the lock.
2. Merge the branches in migration-number order. To see what a branch adds,
   run
   `git diff --name-only --diff-filter=A origin/main...<branch> -- packages/db/migrations`.
   On 19 Dec at 04:15 the numbers were:
   - 0231: `web/qa-18-dec`
   - 0232: `web/assistant-v1`
   - 0233: `web/breakdown-approval`
   - 0234: `web/real-image-generation`
   - 0235: `web/assistant-voice`, which carries 0232 as well
3. Run ONE T6 on the result.
4. Stop only your own servers, with `pnpm stop`, after the check in §6
   ("Stopping"). It stops the servers this checkout started. For containers
   it runs `docker compose -p <project> down` on every compose project that
   has ANY container started from this checkout, and that takes the whole
   project down. If `pnpm dev` here ever recreated a shared container, that
   project is the shared stack (G21).

**Known reds on `main` `76866c74`** (carried from the 18 Dec full run, `3 failed`
and `2478 passed (1.8h)`; do not chase them blind):

- `image-workspace.spec.ts:26`: a race in the test. The fix is on
  `web/qa-18-dec` (`3098b9c1`).
- `knowledge.spec.ts:44` and `knowledge.spec.ts:100`: `Test timeout of 90000ms
  exceeded` at very heavy load.

The morning's full run confirms or clears them.

---

## 4. The person-style walks

### 4.0 Before any walk

**The stack.**

- `pnpm dev --demo` is the full studio. It fills the development org with sample
  data, marked as sample data on every screen.
- A fresh org is what a new studio sees. The browser specs make one per test.
  To walk one by hand, sign up a new account.
- **`pnpm dev` is not only the servers.** It runs `docker compose up -d`
  first (`scripts/dev.mts`, line 348 on `main`), with whatever
  `COMPOSE_PROJECT_NAME` and port variables are in the environment. On a
  shared machine that either starts a second full stack, or recreates the
  shared containers under everybody else's runs. On this Mac, start a walk
  only with the walk-stack recipe in §6, and run at most one development
  stack and one browser run at a time.

**The roles, and how to get each one locally.**

| Role | Sign-in | Where they land |
|---|---|---|
| Designer, studio owner | The development sign-in button: `pnpm dev` sets `DEV_LOGIN=1`. Or `DATABASE_URL=… DEMO_EMAIL=… DEMO_PASSWORD=… pnpm demo:login` | the studio |
| Student, teacher | `DATABASE_URL=… DEMO_STUDENT_EMAIL=… DEMO_TEACHER_EMAIL=… DEMO_STUDENT_PASSWORD=… pnpm demo:login` | the class |
| Production house, director, cast, crew (guests), freelancer, tailor | `DATABASE_URL=… DEMO_ROLES_PASSWORD=… pnpm demo:roles`, after `demo:login` | each role's own screens: portal, Look Reviews, own looks, the workshop's desk |
| Platform admin (`/admin`) | On a LOCAL database only: `update users set is_platform_admin = true where email = '<the account>'` | the CMS |
| Signed-out visitor | A private window | the sign-in, About and public pages |

**Widths.**

- Every walk: 390 (phone), 900 (tablet) and 1440 (laptop).
- When something sits near an edge, also try 700, 1280 and 1700. Those are the
  four breakpoints the stylesheet uses
  (`breakpoints-are-the-chosen-four.spec.ts`).
- Today we test in Chrome only (see the questions in §7).

**On every screen, check:**

- [ ] The count the page shows equals the parser's or the API's count. Compare
      counts. Never find a scene by its heading text: headings repeat, so a
      match on text can land on the wrong scene and pass.
- [ ] No card is missing, and no card appears twice.
- [ ] Every scene number is right:
  - A printed number shows as printed.
  - A scene with no printed number shows `#n`, which is our position. The same
    mark is on that number everywhere it appears, in its accessible name too
    (CLAUDE.md, the fifth shape and the marker rule).
- [ ] Names are right: one person is not split into two entries, and two people
      are not merged into one.
- [ ] Nothing is clipped, overlapping, or scrolling sideways. Buttons wrap on a
      phone.
- [ ] No console error (DevTools ▸ Console).
- [ ] An empty state says honestly why it is empty, and a failed read says that
      it failed.
- [ ] No invented number: every count comes from data.
- [ ] Nothing says a model made what the parser made, and text a model wrote is
      marked as such.
- [ ] Print and PDF output: open the file. Check the pages, the breaks and the
      headers.
- [ ] Reload: what you saved is still there.
- [ ] Type more than one character into every text field you test. A field
      that loses focus after one keystroke passes a one-character test.
- [ ] Read every sentence that says where a fact came from against a script
      that LACKS the fact: a spec script (no printed numbers) and a script
      with no scenes. On 19 Dec two were false there and true elsewhere:
      "numbers are the script's own" on a spec script (Look studio), and
      "we returned one scene" above "0 scenes" (a parser warning).

**How to look.** Take screenshots, by hand or from a browser run. The visual
tour and the synthetic sweep (4.1) both save full-page pictures. Then **open
every image and look at it**. A screenshot nobody opened is not a check.

A full-page picture taken while something is still moving shows it half
way. On 19 Dec the side menu, caught mid-slide, looked like a broken strip
down the left edge; its width differed from shot to shot, which is the
tell. Browser runs take pictures with `animations: 'disabled'`. If a fault
shows in one picture and not the next, suspect timing before layout.

**After a merge, walk again.** Two branches that each pass alone can fail
together. On 19 Dec the frames branch replaced the empty strip with a
no-scenes panel, and the walk from another branch still looked for the
strip: 17 uploads of 11 scripts went red on the merged tree and on
neither branch.

Keep screenshots and notes in `.local/` or `docs/screens/`. Both are ignored.
Never commit them, because there is no media in the repo.

### 4.1 Scene Studio, every kind of script and every format

**Input.** The synthetic scripts (**land with `parser/synthetic-scripts`**) are
at `packages/screenplay-parser/test/synthetic/<id>/script.<ext>`. A folder is
a script if and only if it holds a `truth.json`, which lists its formats.

**Walk every id the folder holds, not a list on this page.** The set grows: 35
ids at `cbc5341a`, 79 at `b2617718` (05:28, 19 Dec), 84 at `907e2e81` (05:39),
and the folder's `README.md` does not name every id either. This prints the
walk list, one id a line, with its group, its formats and its kind:

```sh
cd packages/screenplay-parser/test/synthetic
node -e 'const fs=require("fs");for(const d of fs.readdirSync(".").sort()){const f=d+"/truth.json";if(!fs.existsSync(f))continue;const t=JSON.parse(fs.readFileSync(f,"utf8"));console.log([t.id,t.screenplay===false?"not a screenplay":t.refusal?"refused: "+t.refusal:"screenplay",t.formats.join(" "),t.kind].join(" | "))}'
```

At `b2617718` it printed 79 lines: 69 screenplays, 7 that are not
screenplays, and 3 to be refused. At `907e2e81`, 84 lines: 74, 7 and 3.

| Group (the list's second column) | What must be true on the page |
|---|---|
| `screenplay` | The scene count equals the parser's. Every card is there, once. Speakers are under the right scene. |
| `not a screenplay` | The page says plainly what it could and could not read. It never shows a confident breakdown with scenes missing. |
| `refused: <code>` | The named refusal panel, and no empty breakdown. A password-protected file shows the password panel, then opens with the `password` in its `truth.json`. On `main`, `s4` (a scan with an app footer) parses to 0 scenes instead of being refused: a known finding. |

The kinds the client named, so a report can say they were walked (ids at
`b2617718`):

- Songs: `zg` song picturisation (a screenplay) and `g` music video (a
  segment sheet, not a screenplay).
- Web series: `c` one episode, and `zx` three episodes in one file, with the
  numbering restarting per episode.
- Live concerts: `h` run-of-show (not a screenplay).
- Indian languages: `b` Hinglish, `p` and `p2` Hindi in Devanagari, `zz` and
  `zz2` Hindi in a legacy font, `q` Tamil, `zd` Bengali, `ze` Telugu, `zf`
  Malayalam, `zq` Gujarati, `zr` Punjabi, `zs` Kannada and `zt` Marathi.
- Copies as they arrive: `zh` and `zh2` watermarked, `zn` a scan with a text
  layer, `zo` printed two-up, `zp` one day's sides, and the `s` family (paper
  sizes, scans, passwords, text encodings, Final Draft variants).

Also try:

- The corpus refusals: `pdf-encrypted.pdf` (the password panel; the password is
  in `packages/screenplay-parser/test/corpus/expected/pdf-encrypted.json`),
  `pdf-no-tounicode.pdf` (the scanned refusal) and `text-empty.txt`. All are
  in `packages/screenplay-parser/test/corpus/scripts/`.
- A Word file: on `main` the picker offers `.pdf`, `.fdx`, `.fountain` and
  `.txt` only. Word lands with `parser/docx-upload` (`j` has a
  `script.docx`).
- Long scripts: `o`, `t`, and the 230-scene script that
  `long-script-loads-whole.spec.ts` generates.
- The client's real episodes: counts only (T2.5). Never upload them to a
  shared or live database without the owner's say-so.

**Steps, per file:**

1. Sign in as a designer and open Scene Studio (`/scene`).
2. Press **Attach script** and choose the file.
3. When the cards appear, read the scene count on the page.
4. Get the parser's count for the same file with
   `cd packages/screenplay-parser && pnpm cli test/synthetic/<id>/script.<ext> --stats`
   (the `scenes` row), or read the checker's SCENES column. The two counts must
   be equal.
5. Scroll every card. Check the heading, the number (as printed, or `#n`
   marked as position), and the speakers. No card twice, no empty card.
6. Open one scene's panel, the cast filter and the strip. Print the breakdown
   (`/breakdown/print`) and open the PDF.
7. **The frames** (once `web/scene-studio-format` merges):
   - Every scene is one frame in the filmstrip: the band coloured by time of
     day, the number large (as printed, or `#n`), the cast as initial
     circles, the caption. The strip holds as many frames as the page's scene
     count.
   - The arrows either side page the strip, and say so when there is nowhere
     further to go. A frame opens with Enter, and the arrow keys move focus.
   - Previous and Next in the open scene's panel stop at the first and last
     scene.
   - The "Find a scene or character" box: type more than one character of a
     heading, then of a speaker's name. The strip narrows, says so when
     nothing matches, and clearing the box brings every frame back.
   - "+" opens the add form after that scene. "⇄" opens merge mode with that
     scene and the next already ticked; nothing is written until Confirm
     Merge. Neither shows while the Find box or a character narrows the
     strip, or in merge mode.
   - Nothing in a frame runs past its edge or out of its bottom: a long
     heading, a crowd, a scene nobody speaks in, a Devanagari heading.
   - Print the page (Cmd-P): the sheet is every frame of the strip, none cut
     at the paper's edge, and nothing else of the page.
8. Repeat steps 3 to 7 at 390 and at 900.
9. Sign in as a guest director on the same production and see what they may
   see.
10. Delete the script, and the cards go. Upload it again: the count is the same.

Record per file: id, format, parser count, page count, and "ok" or the finding.

**The automated version lands with `web/synthetic-ui-sweep`.** Its spec,
`synthetic-scripts-ui.spec.ts`, does the following for every synthetic file:

1. It uploads the file through the picker, on a fresh org.
2. It compares the screen with what the API parsed, scene by scene, matched by
   id.
3. It checks the page at 1440, 1024 and 390.
4. It writes a gallery to `<output>/synthetic-walk/index.html`, inside the
   run's own `--output` folder.

Run it through the §6 browser-run block, with `<spec files>` =
`tests/synthetic-scripts-ui.spec.ts`. That block takes the lock, sets this
Mac's ports and writes to a new `--output` folder, so the gallery is
`$OUT/synthetic-walk/index.html` and the next run leaves it alone. Pasted on
its own, the spec's own command would use Postgres 5432 and ports 3100 to
3102, run outside the lock, and write into `apps/web/test-results/`, which the
next run empties.

Add `--grep "<id>"` to run one script. The spec's header says it is not timed
yet, and reckons under an hour for the whole set.

- Open the gallery and look at every row.
- The hand walk above is still needed: on the demo studio, and as the other
  roles.

### 4.2 The library assistant (lands with `web/assistant-v1`; Talk with `web/assistant-voice`)

**Admin side:** `/admin` ▸ Site ▸ Assistant.

1. **Menus and links:** two menus.
2. **Settings:** two lanes, each reading one menu.
3. **Add data:**
   - Add a note on one menu. Type more than one word.
   - Add a PDF that has a running header, a footer and page numbers on every
     page. Make it in a word processor, with invented words only.
   - The library row says what was left out of the file: the headers, the
     footers and the repeated passages.
4. **Chatbot:**
   - Ask something answered only in the PDF's middle page. The answer quotes
     its source, and the source names its page.
   - The lane that does not read the note's menu never quotes the note.
5. **Bot messages:** edit one. The preview changes as you type, Save keeps
   it, and it is still there after a reload.

**Visitor side, signed out, on `/about/innovations`:**

1. The corner opens with the opening line and the quick questions, and says how
   its answers are made: quoted from the library, or — with the website's
   "Write answers with AI" on (0245, Answers and letterhead tab) — written by AI from the
   library with their sources, quoting the exact passages when AI cannot answer.
2. A question about the note is answered with `[1]`, and pressing `[1]` goes
   to the note.
3. After two on-topic questions in a row with no answer, the corner offers
   "Talk to our team" and "Book a demo".
4. An attached `.txt` goes with the next question only.
5. A file of the wrong type, or one over the limit, is refused.

**Talk:**

- Ask by voice, and the answer is said aloud.
- A quoted note's pictures come with it.

**The human assistant** (**lands with `web/assistant-voice-first`**; the
client's assistant v2, tab 08; `human-assistant.spec.ts`), in a browser with
no site data, so the first question is asked:

1. The corner asks "Do you want answers in voice or text?". Voice: her panel
   opens at the bottom of the chat, she greets by name and listens.
2. Say "what did I ask", "slower", "stop" (she waits: press Speak), "read the
   summary" after an answer, "put it in a PDF", and "contact us kholo": each
   does what it says, and the page she opens has her listening again,
   without a second greeting.
3. At 390 px wide, the chooser and her panel stay inside the screen.
4. Reload: not asked again. Back to chat: the corner opens as a chat from
   then on, with "Human assistant" one tap away.
5. In Firefox (no recogniser), signed in: she records a clip, and "Done
   speaking" sends it.
6. `/admin` ▸ Assistant ▸ Human assistant: rename her, save, and the corner
   calls her by the new name. Settings ▸ Feature flags, beside the
   natural-voice switch: the voice in use and why; Test voice.
7. With `web/assistant-websites` (0242): pick another website above the tabs
   and rename her there. On that website's page (its embed line, published),
   the chat frame calls her by that website's name, this app's corner keeps
   its own, and "take me to" one of the website's menus takes the website's
   page there, never the frame. Her settings are live: no publish is needed.

**Saved chats, a visitor's files, the page's own words and three sizes**
(**lands with `web/assistant-chats`**, 0244; `assistant-chats.spec.ts`), on a
website's page with its embed line, in a browser with no site data:

1. On a page that says something the library does not, ask about it: the
   answer quotes "This page", never the footer, a menu or a form field.
2. Add a PDF of a few pages: it shows "Reading page N of M", then "Ready".
   Ask about its middle page: the source is "Your file", with that page.
   "Get the text" downloads its words, page by page.
3. Go to another page: a chat of its own, and (files on "only the page they
   were added on") the file is not used there. Come back, and reload: the
   first page's chat and its file are there.
4. Side panel and full view: the same conversation; the full view lists the
   chats by page. Escape goes back to the corner. At 390 px every size is
   the whole screen. Choose Voice: in the corner her panel is compact, every
   chip is inside it, and the conversation keeps its room.
5. Delete a chat in the full view: it and its files are gone.
6. `/admin` ▸ Assistant ▸ Websites: "Chats and files" and "Look" for the
   website picked. A colour, a font, square corners, the left side or dark
   change the preview at once and, saved, the chat on the website.

**The chat, saved as a PDF** (**lands with `web/assistant-voice`**; the
document the client asked for on the 19 December call):

1. Ask two questions: one the note answers, and one nothing in the library
   answers.
2. Press **Save this chat as PDF** in the corner's top bar (it waits for a
   first question), then **Print / Save as PDF** (it reads "Loading the
   pictures…" until the notes' pictures have loaded), choose "Save as PDF" as
   the printer, and save the file.
3. Open the file. Both questions are there. The answer carries its `[1]`, and
   the note it came from is named beside it. The reply that found nothing is
   there too, in the admin's own words.
4. Only the sheet is printed, not the page behind it. Escape gives the page
   back, with focus on the button.

**Signed in as a studio member** (`ai-helper.spec.ts`, **lands with
`web/assistant-v1`**): with the assistant switched off, the corner is the
app's helper, answering from the page guides; with it on, it is the
assistant, with the quick questions the admin set for that page.

Nothing may claim a model wrote the answers.

### 4.3 Mood boards and pictures from notes

**On `main`:**

1. Make a board in a project (`/moodboards`).
2. Add your own pictures, then write a note under a picture and a comment on a
   pin. Type more than one character.
3. Reload: everything is kept.
4. At 390 the board still works: you can add, open and delete.

**Pictures from notes (lands with `web/real-image-generation`):**

1. In `/admin/settings` ▸ **Feature flags**, turn on **AI pictures** and **AI
   pictures from mood-board notes**.
2. On a board, press **See the prompt**. It is the exact text that will be
   sent, built by code from the notes.
3. Press **Generate images from my notes**. With the fake provider, the
   pictures are labelled **Sample picture** and carry the word SAMPLE.
4. Turn either switch off. The board says so in plain words.
5. Try to publish a generated picture to a public page. It is refused
   (`reference_only_picture`).

**A garment drawn from the Look studio (lands with
`web/real-image-generation`):**

1. With **AI pictures** on, open Scene Studio's Look studio, step 2
   (Costumes by scene). Each character's card lists the garments in the
   costume's look, each with **Draw this garment**.
2. Press it. With the fake provider the picture is labelled **Sample
   picture**, and its alt text is the same caption. The same picture shows on
   the costume's own page.
3. Turn **AI pictures** off. The button is gone, and the card says why.
4. On an archived production, the garment's button, the Look studio's own
   look drawing and the board's button all answer "This production is
   archived — restore it to change it." before anything is drawn or paid
   for.

**The fake providers reach `pnpm dev`.** `scripts/dev.mts` loads `.env` into
its environment (line 80 on `main`) and starts the API with
`env: { ...process.env, ...shared }` (line 514), and the API reads
`IMAGE_PROVIDER` and `TRANSCRIBE_PROVIDER` from that environment. So put
`IMAGE_PROVIDER=fake TRANSCRIBE_PROVIDER=fake` in front of the §6 walk-stack
command, or the same two lines in `.env`. A value set in the shell wins over
`.env`: `process.loadEnvFile` does not override one (checked on Node 22.23.3,
19 Dec). There is no need to start a second API by hand. `fake` is refused
under production. (The comment at lines 82 to 88 of `dev.mts` says the
opposite: G18.)

### 4.4 The director's approval of a breakdown (lands with `web/breakdown-approval`)

The browser journey `breakdown-approval.spec.ts` covers the same path on a
fresh org. Walk it by hand on the demo studio as well.

1. **Designer**, in Scene Studio: press **Send for approval** and choose the
   director. The form says what the send would change. Add a message and
   send. The page then shows "version 1", the number the server gave. If no
   director is on the team, the button says to invite one in Settings → Team.
2. **Director** (a guest; use `pnpm demo:roles`): "Breakdowns for your
   approval" and Needs you both show it. Open the document. It lists the
   script as it was sent, and text a model wrote is marked on every row.
   Opened from its link while signed out, the document leads to sign-in and
   then back to the document.
3. Press **Request changes** with no comment. It refuses, and says what to
   write. Type a comment of more than one word, and send it.
4. **Designer:** the comment shows whole on the document, in Scene Studio and
   on the production's Scenes tab. The card says whether the director has
   opened the version. Change the breakdown and send version 2.
5. **Director:** version 1 can no longer be decided. Press **Approve this
   breakdown** on version 2. It says "You approved version 2.", and Approved
   shows everywhere the version is shown.
6. A cast member on the same production, and a studio in another org, opening
   the same link get "No breakdown version here, or not one you can open."
7. Print the document and open the PDF. Walk it all at 390 too.

### 4.5 The client's CMS (`/admin`)

Sign in as a platform admin. Walk the sidebar from top to bottom. The pages
are listed in `docs/cms.md`, "Pages and what backs them". On each page:

1. It opens with real data, or with an honest empty state.
2. There is no console error.
3. Search and filters change the list.
4. One safe write (local database only) shows at once and survives a reload.
   Then open **Admin audit log** and note whether the change is there.
5. At 390, the sidebar and the tables are usable.

The sidebar must match the client's own file (`cms-sidebar-sirs.spec.ts`
checks the names). Never change his pages; only add.

### 4.6 The no-break sweep: three widths, every role

1. For each role in 4.0, sign in. Open every item in that role's menu at 390,
   then at 900, then at 1440.
2. Do it twice: once on the demo studio (full), and once on a fresh org
   (empty).
3. Use the "On every screen" list in 4.0. Inside the client's frame, look
   hard at the right-hand edge at 390: the frame clips sideways overflow
   without a scrollbar, so cut-off text there passes the always-set (§3, G20).
4. What is automated:
   - `visual-tour.spec.ts` takes screenshots of the empty half, for the
     designer at 1440 and 390 (G11).
   - The no-break sweep (**lands with `web/ui-no-break`**:
     `apps/web/sweep/no-break-sweep.spec.ts`, run only under its own config,
     T4; how to seed, run and read it is in `docs/qa-no-break-sweep.md` on
     that branch) opens every page as each of 12 roles at 390, 1024 and 1440,
     on an org filled with long and awkward rows, and measures what is cut
     off, clipped, thrown or logged. It measures; it takes no pictures, and it
     does not walk the demo studio.
   - So the demo studio, and looking at the pages, are still done by hand
     (G5, G11).

### 4.7 Live editing

**On `main`:**

1. `/admin` ▸ Site ▸ **Live editing**. Choose a page: its words are outlined.
2. Type over a heading and over a button's text, more than one character each.
3. Save. Open the page as a visitor: the new words show.
4. Leave edit mode, and reload: the words are kept.
5. On the live site, open Live editing and look, but **save nothing** (the
   runbooks say the same).

**After `web/qa-18-dec` merges, also check:**

- Typing a space in a button's text does not press the button.
- Controls that only change what is shown are marked as such.
- A dialog's title is its opener's text.
- The page being edited does nothing but take its words.

---

## 5. Reporting

**The rules**, from CLAUDE.md in plain words:

1. **Every number comes from a command run in this turn**, or is labelled
   "carried from `<sha>` on `<date>`". This includes counts, durations, costs
   and scene counts.
2. **Paste the runner's own line**: `Tests  332 passed (332)`, not "the tests
   pass". A made-up number is easy to write; a made-up runner line is not.
3. **On a red run, copy first.** Before anything else, copy `apps/web/test-results/`,
   or use `--output` with a new folder every run (T4). Then read what you
   copied, starting with `error-context.md`, the trace and the screenshot. Only
   then re-run. A failure that does not repeat is still a finding: report it
   with the evidence you kept.
4. **Attribute before you touch.** Get the SHA and the author:
   `git log -1 --format='%h %an %s' <sha>`.
   - Do not fix a failure that comes from another contributor's commit. Report
     it with the SHA, the author, the failing step, the error text and your
     reading of the cause. Then offer the fix.
   - The body simulation is report-and-stop, always.
   - If you cannot tell whose a failure is, say "unattributed".
5. **CI.** The workflow is disabled on GitHub. On 19 Dec,
   `gh api 'repos/{owner}/{repo}/actions/workflows' --jq '.workflows[] | [.name, .state] | @tsv'`
   answered `CI  disabled_manually`, and
   `gh api 'repos/{owner}/{repo}/actions/runs?per_page=1' --jq '.workflow_runs[] | [.run_number, .created_at] | @tsv'`
   answered run 208, on 27 Sep. Write "CI did not run (the workflow is
   disabled)". Never quote an old run's result. When it is enabled again, read
   the result by commit SHA, never by a row's position (CLAUDE.md).
6. **Say what was not checked**, and why.
7. **No real script material in any report.** Use counts and hash prefixes
   only (T2.5).
8. **Say which surface it was**: a fresh org or a full studio, and the widths
   and roles walked.

**Report template** (fill every `<…>` from this turn's output):

```text
Checked <branch> at <sha>, <date time> IST, load <uptime figure>
- T1: parser  <runner line> · llm  <runner line> · web unit  <runner line>
- T2: <corpus line> · <corpus:lint line> · <corpus:mutate line> · synthetic <tally> · episodes <same / moved, and why>
- T4: <the specs>: <n> passed (<time>)
- Walk: <feature>, <n> files of <k> kinds, <roles>, <widths>, <n> screenshots opened; findings: <…>
Not checked: <what>, because <why>.
Committed, not pushed. CI did not run (the workflow is disabled).
```

**For the client's update** (plain words, no file names, no script titles):

```text
What we tested today
- We uploaded <n> scripts of <k> kinds (<kinds>) in Scene Studio, and checked the scene count and every card on a phone and a laptop.
- What broke: <what>, and whether it is fixed.
- Not tested yet: <what>.
```

**Never:**

| Never | Why |
|---|---|
| Run the body-simulation specs on their own | Another owner's active area: report only |
| Run two browser runs at once on one database, a DB or API suite beside a browser run on one Postgres, or the root `pnpm test` on the shared Mac | Two runs reset `costume_web_e2e` under each other, and suites that reset schemas side by side exhaust the server ("out of shared memory"). The root `pnpm test` runs everything at once and drops this Mac's ports (G17). |
| Take a lock in a folder of your own, or use the old inline lock form (`( until mkdir …; trap 'rmdir …' EXIT; … )`) | A lock elsewhere stops nobody. The inline form leaves the lock behind under zsh when a signal ends it, and under bash frees it while the run carries on (§6). |
| Run `scripts/promo/publish.mts --post`, or point `scripts/promo/record.mts` at the live site (`--base-url https://… --allow-remote`), without the owner's word | `--post` publishes to YouTube, LinkedIn and Instagram under the studio's name. A tour adds a sample script, book and board to whichever account is signed in. (`--site` only writes the address on the end card.) |
| Run `scripts/image-smoke.mts`, or `pnpm --filter @costume/llm eval`, without the owner's go-ahead | Both spend money on paid models |
| Edit `test/corpus/expected/` or a `truth.json` to make a check pass | The expectation is the source of truth |
| Put real script material anywhere: a file name, a commit message, a comment, a test or a report | It leaks through prose, not only through files |
| Print a key | Check by name; redact to the last four characters |
| Set `DEV_LOGIN` in production, or point `pnpm smoke` at the live site | The development login must never exist there |
| Push to `main`, or force-push a reviewed branch | Branches and pull requests only |
| Stage `apps/web/tsconfig.json` or `apps/web/playwright.config.ts` along with other work | A build can change the first for one machine only (§6). A change to either file is a change of its own, made on purpose and reviewed as such. |
| Add `skip`, `skipIf` or `runIf` for a missing service, key or file | A test that stands down reports success while checking nothing |

---

## 6. The machine

> **This Mac** (8 GB, shared by up to a dozen sessions), as of 19 Dec 2026.
> These values belong to this machine, not to the project.
>
> | What | Here | Project default |
> |---|---|---|
> | Node | `export PATH=$HOME/.nvm/versions/node/v22.23.3/bin:/opt/homebrew/bin:$PATH` first: Homebrew's Node 25 wins otherwise, and `ffmpeg` is only in `/opt/homebrew/bin` | Node 22 (`.nvmrc`), pnpm 9.15.9 |
> | Postgres | container `costume-postgres-p36x`, port 5741 | 5432 |
> | MinIO | container `costume-minio-p36x`, port 9341 | 9000 (console 9001) |
> | Redis | container `costume-redis-p36x`, port 6681 | 6379 |
> | Mailpit | container `costume-mailpit-p36x`, SMTP 1341, web 8341 | 1025, 8025 |
> | Browser runs | web 3292, API 3293, fake services 3294 | 3100, 3101, 3102 |
> | Development server, for a walk | web 3740, API 3741: free at 05:30 on 19 Dec, and in none of the port notes. Check with `lsof` first. | web 3000, API 3001 |
> | MinIO console | 9342, from the 7 Dec notes. If it is wrong, compose wants to recreate MinIO, and the walk-stack gate below stops you. | 9001 |
> | Lock folder (`LOCKS`) | The working sessions' shared scratch folder under `/private/tmp`, the one `ls -d /private/tmp/*/s/836609689560/scratchpad` prints (one folder, 19 Dec). Tonight's runner scripts take `e2e.lock` there (`qaint-final.zsh` at 00:18, `qaint-targeted.zsh` at 01:14), the 19 Dec brief takes `tsc.lock` there, and earlier runners did the same. A reboot clears it, and also ends every run it could lock. | none: there is no default |
>
> The container names and ports come from the 18 Dec runner scripts. They were
> not re-checked on 19 Dec, because Docker was off-limits during the build
> window.

**Start and check the stack** (from the worktree's root):

```sh
docker start costume-postgres-p36x costume-redis-p36x costume-minio-p36x costume-mailpit-p36x
docker ps --filter name=costume- --format '{{.Names}}\t{{.Status}}'      # each "(healthy)"
docker exec costume-postgres-p36x pg_isready -U costume -d costume
docker exec costume-redis-p36x redis-cli ping                             # PONG
curl -fsS http://localhost:9341/minio/health/live && echo minio ok
curl -fsS "http://localhost:8341/api/v1/messages?limit=1" >/dev/null && echo mailpit ok
date -u; docker exec costume-postgres-p36x date -u                        # should agree: after a sleep, MinIO can answer 403
```

### The locks

Every session on this Mac takes the same two locks, in the same folder:

| Lock | Taken for |
|---|---|
| `e2e` | Every run that resets tables on the shared Postgres: browser runs, the DB suite, the API suite, `test:no-skips` and T6.9. One at a time on the machine (T3). |
| `tsc` | A typecheck. A web typecheck is given up to 4 GB. |

Take them with `scripts/locked.sh` (it lands with this page's branch,
`docs/checks`). It refuses to run without `LOCKS`, and it refuses a folder
that does not exist, so a typo cannot quietly make a lock nobody else sees.
It makes the lock with `mkdir`, the same form the runner scripts use, so they
and it exclude each other.

```sh
# From the worktree's root. Once per shell.
export LOCKS=$(ls -d /private/tmp/*/s/836609689560/scratchpad)    # this Mac: see the box above
LOCKED=$(git rev-parse --show-toplevel)/scripts/locked.sh
[ -x "$LOCKED" ] || LOCKED=$HOME/costume-ai-checks/scripts/locked.sh  # until docs/checks merges
mkdir -p .local
```

**The browser run, on this Mac:**

```sh
cd apps/web
lsof -nP -iTCP:3292 -iTCP:3293 -iTCP:3294 -sTCP:LISTEN               # a listener while no e2e.lock is held: a dead run's server, stop it first
OUT=../../.local/e2e-$(date +%Y%m%d-%H%M)
POSTGRES_PORT=5741 MINIO_PORT=9341 REDIS_PORT=6681 SMTP_PORT=1341 MAILPIT_SMTP_PORT=1341 MAILPIT_UI_PORT=8341 \
E2E_WEB_PORT=3292 E2E_API_PORT=3293 E2E_FAKE_SOURCES_PORT=3294 NODE_OPTIONS=--max-old-space-size=4096 \
  "$LOCKED" e2e npx playwright test --workers=1 --output "$OUT" <spec files> > "$OUT.log" 2>&1
echo "e2e exit $?"
```

`locked.sh` keeps the Mac awake while it holds the lock, so no `caffeinate`
is needed in front. For `e2e` it also waits while any `playwright test` runs
outside a lock. While it waits, it writes who holds the lock every five
minutes, to stderr: in the block above, into `$OUT.log`.

**The service suites**, under the same lock and with the same port variables:

```sh
POSTGRES_PORT=5741 MINIO_PORT=9341 REDIS_PORT=6681 SMTP_PORT=1341 MAILPIT_SMTP_PORT=1341 MAILPIT_UI_PORT=8341 \
  "$LOCKED" e2e pnpm --filter @costume/api run test > .local/api-$(date +%Y%m%d-%H%M).log 2>&1; echo "api exit $?"
```

Likewise `pnpm --filter @costume/db run test` and `pnpm test:no-skips`.

**A typecheck:**

```sh
"$LOCKED" tsc sh -c 'cd apps/web && NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit'; echo "tsc exit $?"
```

**Who holds a lock, stopping a run, and a lock left behind:**

- `cat "$LOCKS/e2e.lock/holder"` says who holds it: the pid, the branch, the
  commit, the folder, the start time and the command.
- **To stop a run**, send TERM to the pid in that file:
  `kill -TERM <pid>`. `locked.sh` stops the command's whole process tree and
  releases the lock only after the command has ended. Whatever ignores the
  TERM is killed after 120 s. Never `kill -9` it, and never kill only the
  shell around it: the lock would outlive the shell, or the run would outlive
  the lock.
- A signed lock whose holder and command have both gone is cleared by the
  next waiter, which says so. A pid counts as running only with the start time
  recorded beside it, so a reused pid keeps no dead lock alive.
- **A lock with no `holder` file is never cleared automatically.** The runner
  scripts and the brief's typecheck one-liner make locks like that. If
  `ls -ld "$LOCKS/e2e.lock"` shows an old one, and nothing of that kind runs
  (`pgrep -fl 'playwright test'`, `pgrep -fl vitest`, or `pgrep -fl tsc` for
  the typecheck lock), remove it by hand with `rm -rf "$LOCKS/e2e.lock"`, and
  say so in the report.
- A waiter gives up after three hours (exit 75) and names the holder.

**Why not the old inline form.** This page used to give
`( until mkdir …; do sleep 30; done; trap 'rmdir …' EXIT; … )`. A reviewer
showed, with throwaway locks, that under zsh a TERM to that subshell leaves
the lock behind, and under bash the trap frees the lock while the run carries
on. The runner scripts' `mkdir …; <run>; rmdir …` has the first problem too.

**Checked:** `sh scripts/locked-selftest.sh` printed 14 PASS lines, with
`locked.sh` run by sh, bash, zsh and dash (19 Dec). Three copies of
`locked.sh`, each broken in one line, each failed it: one that releases on
the signal, one that ignores the start time, and one that clears an unsigned
lock.

### The walk stack, on this Mac

Written from the code on 19 Dec and **not yet run**: Docker was off-limits
during the build window. The first walk after 07:30 runs it, and corrects this
page where it is wrong.

`pnpm dev` runs `docker compose up -d` before it starts anything. With the
p36x names and ports, compose compares this checkout's `docker-compose.yml`
with the running containers. If they differ in anything (an image, a port, a
command), it recreates those containers under everybody else's runs. The
MinIO image, for one, has changed on `main` before (`67639f8c`), and nobody
has checked which image the p36x MinIO was made from. So check first:

```sh
pgrep -fl 'next dev|tsx watch src/server.ts'           # another development stack runs: wait for it
lsof -nP -iTCP:3740 -iTCP:3741 -sTCP:LISTEN            # must print nothing
export COMPOSE_PROJECT_NAME=p36x POSTGRES_PORT=5741 MINIO_PORT=9341 MINIO_CONSOLE_PORT=9342 \
  REDIS_PORT=6681 MAILPIT_SMTP_PORT=1341 MAILPIT_UI_PORT=8341 WEB_PORT=3740 API_PORT=3741
mkdir -p .local; docker compose --dry-run up -d 2>&1 | tee .local/compose-dry-run.txt
```

- **Every container line must say `Running`.** A line that says
  `Recreate`, `Create`, `Remove`, or touches a network: stop there. Do not run
  `pnpm dev` from this checkout. Report it, with the dry run's lines. (On 1
  Dec, `pnpm dev` with the p36x settings deleted the network `p36x_default`.)
- Without `COMPOSE_PROJECT_NAME`, compose names the project after the folder,
  and `pnpm dev` starts a second full stack on an 8 GB machine.
- The development database is `costume` on that shared Postgres, the same
  for every walk (`DB` in `scripts/dev.mts`). `pnpm dev` applies every
  migration file of this checkout that the ledger `costume_meta.migrations`
  does not name yet, and nothing takes one back. So a walk of a branch that
  adds a migration (§3 lists 0231 to 0235) leaves it there for every later
  walk, of `main` too. Walk such a branch on the integrated tree (§3). Never
  walk again after editing a migration a walk has already applied: the
  ledger matches by file name, so the edited file is never run.

Then:

```sh
IMAGE_PROVIDER=fake TRANSCRIBE_PROVIDER=fake pnpm dev --demo
```

The development sign-in is on `http://localhost:3740`.

**Stopping.** Press Ctrl-C in the terminal that runs `pnpm dev`. That stops
both servers and leaves the containers running, which is right here. It then
suggests `docker compose down`: **do not run it.** With
`COMPOSE_PROJECT_NAME=p36x` set, that is the shared stack. Afterwards
`lsof -nP -iTCP:3740 -iTCP:3741 -sTCP:LISTEN` must print nothing; if it
lists a server, `kill` that pid.

Before any `pnpm stop`, ask which containers compose started from this
checkout:

```sh
docker ps --all --filter "label=com.docker.compose.project.working_dir=$(pwd -P)" --format '{{.Names}}'
```

- Nothing listed: `pnpm stop` is safe.
- A `costume-*-p36x` container listed: **do not run `pnpm stop`.** It would
  run `docker compose -p p36x down` and take the whole shared stack down
  (G21). Ctrl-C, as above, is all a walk needs.

**The limits, and why:**

| Rule | Why |
|---|---|
| One Postgres-heavy run at a time on the machine, under `e2e.lock`: a browser run, the DB suite, the API suite, `test:no-skips` or T6.9 | Every browser run uses the same database (`costume_web_e2e`) and bucket (`costume-web-e2e`) (G9). Separate database names keep the suites off each other's tables, but not off one server's lock table and memory (T3). |
| Every session on the machine uses the SAME `$LOCKS` folder, the one in the box above. `LOCKS` has no default. | A lock in another folder stops nobody. |
| One typecheck at a time, under `tsc.lock`, through `locked.sh` | A web typecheck is given up to 4 GB |
| Never run `pnpm build` (a `next build` into `.next`) beside a running `next dev` in the same checkout | Both use `.next`. The browser suite builds into `.next-e2e`, so it may run beside `pnpm dev` if memory allows. |
| `NODE_OPTIONS=--max-old-space-size=4096` for builds and the web typecheck | The default heap is too small |
| Wrap anything over a minute in `caffeinate -ims` | The Mac sleeps after one idle minute, which stalls runs with time-outs and MinIO 403s |
| Before a long run, look at `uptime`, `sysctl vm.swapusage` and `memory_pressure \| tail -1` | A figure measured under load measures the load. Write the load next to every duration. |
| `pnpm stop` when you finish, after the "Stopping" check above | It stops the servers this checkout started, and takes down every compose project with a container started here (G21) |
| A Next build into a new `NEXT_DIST_DIR` adds that folder's `types/**/*.ts` to `apps/web/tsconfig.json` | Never stage that line. If `git diff apps/web/tsconfig.json` shows only it, `git checkout apps/web/tsconfig.json` puts the file back. |

---

## 7. Gaps: the to-do list

Each line says what is missing, then the fix, then the state on 19 Dec.

- [ ] **G1. No browser check uploads the kinds of script the client named.**
  The specs upload 20 of the 57 corpus fixtures (`pdf-standard.pdf` in 48
  files), never a synthetic script, and never a `.docx`. Fix: a sweep that
  uploads every synthetic id and format and compares the page with the
  parser. State: written as `synthetic-scripts-ui.spec.ts` on
  `web/synthetic-ui-sweep` (04:21, 19 Dec). It is not merged, and it is a
  fresh-org designer walk only.
- [ ] **G2. The synthetic checker has no recorded baseline or ratchet.** Fix: a
  committed tally per id and format (exact/DIFF), plus a check that fails when
  an `exact` turns `DIFF`. State: the only baseline is the tally in T2.4.
- [ ] **G3. The client's episodes have no committed runner.** On `main`, the CLI
  leaks file names, paths, watermark text and `--json` content under
  `--redact`. Fix: merge `parser/fixes-19-dec` whole (`5dda36ff`, `ed00e79a`,
  `dc4ae671`, `ea7073f9` and `35d4dce4`, and anything later on it), with
  `cli-redact-output.test.ts` and `cli-redact-canary.test.ts` passing on the
  merged tree (§2, T2.5); commit
  the T2.5 loop as a script that takes the folder from `EPISODES_DIR`.
- [ ] **G4. No timing check for a 200-page, 5 MB script.**
  `scripts/parse-timing.mts` reads `~/costume-scripts/`, which does not exist on
  this Mac. Fix: time `t` (about 120 pages) and a doubled version of it. Agree a
  limit with the client.
- [ ] **G5. The large-data tools exist only in a temporary folder:** an SQL
  amplifier that copies every org-scoped row N times, a probe of every GET
  route, and a crawler by role and width. Fix: commit them under `scripts/`.
  State: `web/ui-no-break` commits an amplifier (`scripts/qa/big-data.sql`,
  which refuses any database but the e2e one or a `costume_qa*` copy) and a
  sweep by role and width (`apps/web/sweep/no-break-sweep.spec.ts`, under its
  own config). Not merged. The probe
  of every GET route is still only in a temporary folder.
- [ ] **G6. Several checks need no browser, but run only inside Playwright, so
  each needs a Next build and three servers.** Examples:
  `help-guides-current`, `tokens-mirror-the-stylesheet`, `no-hardcoded-colour`,
  `class-prefixes-are-registered`, `long-routes-declare-a-duration`,
  `no-operator-words.test.ts`. Fix: move them to `apps/web/unit`.
- [ ] **G7. `ci.yml` is stale.**
  - It starts Postgres and MinIO only: no Redis, no Mailpit, and no check for
    `ffmpeg`.
  - `docs/repo-setup.md` still says the full job takes about 4 minutes.
  - Fix: add the services. Re-enable the workflow when billing allows.
- [ ] **G8. The leak audit has no script.** The method in `docs/parser-design.md`
  §11 (six-word shingles over the index, the history and the commit messages)
  is run by hand. There is no git hook, and no automated decoy run. Fix: a
  script, then a pre-commit hook.
- [ ] **G9. The browser suite's database and bucket names are fixed**
  (`apps/web/tests/fixtures.ts` refuses any other name). So there can be only
  one browser run per Postgres and MinIO pair. Fix: take the names from the
  environment, as `DB_TEST_DB` and `API_TEST_DB` already do.
- [ ] **G10. After a deploy, only status is checked:** `/sign-in` and
  `/health`. Fix: a content smoke check with a real sign-in, read-only, safe
  for the live site.
- [ ] **G11. The visual tour shows empty states only** (a fresh org, the
  designer, two widths). Fix: the same tour on the demo studio, for every role.
  State: the no-break sweep (`web/ui-no-break`, not merged) covers every
  role at three widths on a big-data org, by measuring. Pictures of a full
  studio, for a person to look at, are still missing.
- [ ] **G12. There are no git hooks.** Fix: T0 as a pre-commit hook.
- [ ] **G13. There is no linter** (`pnpm lint` fails on purpose). Fix: eslint
  plus typescript-eslint, in its own change.
- [ ] **G14. `apps/web/README.md` says there is no unit layer.** There is one:
  `apps/web/unit`, with 38 test files. Fix: one line in that README.
- [ ] **G15. This Mac's Postgres reportedly runs with
  `max_locks_per_transaction=512`** (carried from notes, not checked tonight).
  `docker-compose.yml` does not set it, so a fresh stack may go red for that
  reason. Fix: check, then set it in compose if needed.
- [ ] **G16. The comment on `preserveOutput` in `apps/web/playwright.config.ts`
  says evidence is kept.** But Playwright 1.62 empties its output folder at the
  start of every run (`clear output` in its runner). Fix: correct the comment.
  Until then, use `--output` with a new folder (T4).
- [ ] **G17. The root `pnpm test` drops this Mac's ports.** Turbo runs `test` in
  strict environment mode (`--dry=json` says `"envMode": "strict"`), and
  `turbo.json` does not list `REDIS_PORT`, `MAILPIT_*`, `SMTP_PORT`, `E2E_*`,
  `DB_TEST_DB` or `API_TEST_DB`. Fix: add them to `turbo.json`.
- [ ] **G18. A comment in `scripts/dev.mts` says the servers do not get the
  whole environment. They do.** Lines 82 to 88 (on `main`) say the
  text-model variables are forwarded "explicitly rather than by passing the
  whole environment through". But the API is started with
  `env: { ...process.env, ...shared }` (line 514), and the web app likewise
  (line 518), after line 80 has loaded `.env`. So `IMAGE_PROVIDER=fake` and
  `TRANSCRIBE_PROVIDER=fake`, set in the shell or in `.env`, do reach the API
  (4.3). Fix: correct the comment. No behaviour changes.
- [ ] **G19. Nothing links this page from `CLAUDE.md` yet.** That file holds
  the project's standing rules, so adding the link needs the owner's say-so.
- [ ] **G20. The always-set's sideways checks cannot fail inside the client's
  frame.** `.sv-root { overflow-x: clip }` (`apps/web/app/studio-app.css`,
  line 240 on `main`) cuts off what runs past the window, and the document
  never grows wider. `no-page-scrolls-sideways`, `buttons-wrap-on-a-phone`,
  `responsive-surfaces` and `studio-widths` compare the document's width with
  the window's, so on a framed page they pass whatever is cut off. Fix: lands
  with `web/ui-no-break`, whose sweep measures where each element ends. State:
  not merged, and expected to go red on its first runs.
- [ ] **G21. `pnpm stop` can take a shared stack down.** For every compose
  project that has ANY container started from this checkout, it runs
  `docker compose -p <project> down` (`scripts/stop.mts`, about line 213),
  which removes every container of that project. If `pnpm dev` here ever
  recreated a p36x container, that project is the shared stack. Which
  checkout made the p36x containers was not checked on 19 Dec (Docker was
  off); `docker inspect costume-postgres-p36x --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}'`
  says, and `pnpm stop` in that checkout takes the whole stack down. Fix:
  stop only the containers that carry this checkout's label. Until then, the
  "Stopping" check in §6.
- [ ] **G22. `pnpm dev` cannot start the servers without letting compose
  decide about the containers.** It always runs `docker compose up -d`, which
  recreates any container whose configuration differs from this checkout's
  `docker-compose.yml`. Fix: a flag that skips compose, or one that passes
  `--no-recreate`. Until then, the dry-run gate in §6.

**Questions for the client.** The answers change what the walks check.

1. Scene Studio "in frames": we now draw it the way your own 2 and 10
   December Scene Studio does (`web/scene-studio-format`). Each scene is a
   frame in a filmstrip: a band coloured by the time of day, the scene number
   large, the cast as initial circles, and a caption. There are arrows either
   side, your "Find a scene or character" box above, and the chosen scene
   large underneath. Is this what you meant? Should a printed page per scene
   come with it?
2. Which kinds of script arrive first? Could we have one real example of each
   format? We would read it on our machine only, and never keep it in the code.
3. Which phones, tablets, laptops and browsers does the team use?
4. For a document that is not a screenplay (a run-of-show, a song sheet):
   should the app say clearly that it cannot read it, or read it as numbered
   segments?
5. What counts as broken: a wrong scene count, a missing character, cut-off
   text, a slow page? How long may a 200-page script take?
6. Would a short test report with each update help, and should it be a PDF or
   a message?
