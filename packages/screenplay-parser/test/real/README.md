# test/real/ — CONFIDENTIAL

**Nothing real ever lives in this directory, or anywhere in this git working
tree.**

Real client screenplays — unreleased, pre-production scripts held under NDA —
live outside the repo entirely, at `~/costume-scripts/` on this machine. Point
the CLI at that path directly:

```sh
pnpm --filter @costume/screenplay-parser cli --batch ~/costume-scripts --stats
```

`.gitignore` still ignores everything in this directory except this file and
`.gitkeep` — that rule stays as defence in depth — but it is not the control
we rely on. A `.gitignore` rule only stops an accidental `git add`. It does
nothing against `git add -f`, against someone editing the ignore rules later,
against a tool that walks the directory tree, or against `git clean` wiping a
client's only local copy. The actual control is that the material never sits
inside a git working tree in the first place.

## The rule

- Real scripts go in `~/costume-scripts/`, never here, never anywhere under
  this repo.
- Never move one into `test/corpus/`.
- If a script is important enough to regression-test forever, hand-write a
  **synthetic** fixture in `test/corpus/scripts/` that reproduces the same
  formatting quirk — the quirk is what we need, not the client's screenplay.
- Never paste excerpts into commit messages, issues, or PR descriptions.

## Why this directory exists at all

It doesn't hold scripts anymore — it holds this explanation, so the next
person (including a future Claude Code session) who goes looking for real
test material knows where it actually is and why it isn't here. The corpus is
synthetic and public by design. Real scripts break the parser in ways
synthetic ones do not: scanned pages, Word-exported PDFs with broken text
layers, production-house templates with nonstandard tab stops, mixed-script
Hindi/English sluglines. We need to run against them locally without any of
them ever entering a git working tree.

## Checking before you commit

```sh
git status --porcelain          # nothing under test/real/ should appear
```

If a real script ever ends up under this repo by accident — dragged in by an
export tool, a bad merge, whatever — it does not belong in `test/real/`
either. Move it to `~/costume-scripts/` and delete it from the repo tree.
`.gitignore` is a backstop for a mistake that has already been caught; the
directory it never should have reached is the actual fix.
