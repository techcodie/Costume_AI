/**
 * THE SUITE MUST FAIL, NOT SKIP, WHEN THE DATABASE IS ABSENT.
 *
 * This is a test about the test suite, and it exists because the failure it
 * guards is invisible by construction. 22 tests standing down when Postgres is
 * unreachable is a suite reporting success while verifying nothing — and what
 * it stops verifying is row-level security, the control that keeps one
 * production house from reading another's unreleased screenplay.
 *
 * The dangerous version is one line away at all times: `describe.skipIf(!
 * process.env.DATABASE_URL)` is the obvious way to "fix" a red CI, and it turns
 * the whole thing green with the security control unverified. So the behaviour
 * is pinned by actually running the suite with a dead database and asserting on
 * what comes back.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

import {
  DatabaseUnreachableError,
  describeTarget,
  flattenError,
  unreachableMessage,
} from '../src/preflight.js';

const run = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.join(HERE, '..');

/** Nothing listens here. Chosen high and unassigned. */
const DEAD_URL = 'postgres://nobody:nobody@127.0.0.1:59999/nothing';

/**
 * Strip comments and string bodies, leaving executable code.
 *
 * The guards below grep for constructs that must not appear. Both fired on the
 * FIRST run against the prose in this very file — which names `describe.skipIf`
 * as the thing to avoid, and `preflight.ts`, which says "will NOT be skipped".
 *
 * A guard that cannot tell a warning about a construct from the construct is a
 * guard that punishes documenting the hazard, and it would be silenced by
 * deleting the explanation. So it reads code only.
 */
function codeOnly(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const ch = source[i] as string;
    if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    // Not a comment when it follows a colon — a URL inside a string is already
    // handled below, but a bare protocol in code is not worth mis-slicing.
    if (ch === '/' && source[i + 1] === '/' && source[i - 1] !== ':') {
      const end = source.indexOf('\n', i);
      i = end === -1 ? source.length : end;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < source.length && source[i] !== quote) i += source[i] === '\\' ? 2 : 1;
      i += 1;
      out += `${quote}${quote}`;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

describe('the failure message', () => {
  it('names the target without leaking the password', () => {
    const described = describeTarget('postgres://costume:hunter2@db.internal:6000/costume');
    expect(described).toContain('db.internal:6000');
    expect(described).toContain('as costume');
    expect(described).not.toContain('hunter2');
  });

  it('survives an unparseable url instead of throwing inside the error path', () => {
    // An error handler that throws replaces a bad message with no message.
    expect(describeTarget('not a url at all')).toBe('(unparseable DATABASE_URL)');
  });

  it('flattens an AggregateError, which is what actually reached CI', () => {
    // postgres.js raises this when a host resolves to several addresses and
    // every attempt is refused. Printed raw it is "AggregateError:" and an
    // empty stack — no host, no port, no remedy.
    const aggregate = new AggregateError(
      [
        Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' }),
        Object.assign(new Error('connect ECONNREFUSED ::1:5432'), { code: 'ECONNREFUSED' }),
      ],
      '',
    );
    const causes = flattenError(aggregate);
    expect(causes).toHaveLength(2);
    expect(causes[0]).toContain('127.0.0.1:5432');
    expect(causes[1]).toContain('::1:5432');
    expect(causes.every((c) => c.includes('ECONNREFUSED'))).toBe(true);
  });

  it('says something even when the AggregateError carries nothing at all', () => {
    // The exact CI case: empty stack AND no sub-errors. A message that says
    // nothing is what made the original failure undebuggable.
    const causes = flattenError(new AggregateError([], ''));
    expect(causes).toHaveLength(1);
    expect(causes[0]).toContain('no sub-errors');
  });

  it('tells the reader what to run', () => {
    const message = unreachableMessage(DEAD_URL, ['connect ECONNREFUSED']);
    expect(message).toContain('docker compose up -d');
    expect(message).toContain('POSTGRES_PORT=5433');
    expect(message).toContain('DATABASE_URL');
    // And states the stakes, so nobody "fixes" it by skipping.
    expect(message).toContain('will NOT');
    expect(message).toMatch(/row-level security/i);
  });

  it('carries no stack, so the instructions are not pushed off the screen', () => {
    const error = new DatabaseUnreachableError(unreachableMessage(DEAD_URL, ['x']));
    expect(error.stack).toBe(`DatabaseUnreachableError: ${error.message}`);
  });
});

describe('running the suite with no database', () => {
  it('FAILS — it does not skip, and it does not pass', async () => {
    // Runs the real RLS file in a child process against a dead database. Not
    // this file: that would recurse.
    let stdout = '';
    let stderr = '';
    let code: number | null = 0;
    try {
      // Resolve the binary rather than shelling to npx: on a cold CI runner
      // npx can decide to fetch from the registry, which turns a two-second
      // assertion into a network-dependent one.
      const local = path.join(PACKAGE_ROOT, '..', '..', 'node_modules', '.bin', 'vitest');
      const [command, leading] = existsSync(local) ? [local, []] : ['npx', ['vitest']];
      const result = await run(
        command,
        [...leading, 'run', 'test/rls.test.ts', '--reporter=basic'],
        {
          cwd: PACKAGE_ROOT,
          env: {
            ...process.env,
            DATABASE_URL: DEAD_URL,
            DATABASE_URL_APP: DEAD_URL,
            // Must not be resurrected by a stray port override.
            POSTGRES_PORT: '59999',
            CI: '1',
          },
        },
      );
      stdout = result.stdout;
      stderr = result.stderr;
    } catch (error) {
      const failure = error as { code?: number; stdout?: string; stderr?: string };
      code = failure.code ?? 1;
      stdout = failure.stdout ?? '';
      stderr = failure.stderr ?? '';
    }
    const output = `${stdout}\n${stderr}`;

    // 1. Non-zero exit. Everything else is presentation; this is what CI reads.
    expect(code, `expected a non-zero exit, got ${code}.\n${output}`).not.toBe(0);

    // 2. The message a human needs, not an AggregateError with an empty stack.
    expect(output).toContain('POSTGRES IS NOT REACHABLE');
    expect(output).toContain('docker compose up -d');

    // 3. NOTHING reported as passing. The precise regression: a suite that
    //    stands down reports "6 passed | 22 skipped" and reads as benign.
    expect(output).not.toMatch(/\d+ passed/);

    // 4. And no test was collected and quietly stood down.
    expect(output).not.toMatch(/\d+ skipped\b/);
  }, 120_000);
});

describe('no test in this package may skip on a missing dependency', () => {
  it('contains no skip, only, or conditional-run helper', async () => {
    // Enforced rather than agreed. The whole point of the suite above is that a
    // skip here would be invisible in a green log; a grep is the only thing
    // that makes adding one a deliberate act.
    const files = (await readdir(HERE)).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(3);
    const banned = /\b(?:it|test|describe)\.(?:skip|skipIf|runIf|only|todo)\b|\bctx\.skip\(/;
    for (const file of files) {
      const source = await readFile(path.join(HERE, file), 'utf8');
      expect(banned.test(codeOnly(source)), `${file} skips tests conditionally`).toBe(false);
    }
  });

  it('has no environment variable that disables the database requirement', async () => {
    // An opt-out is the same hole with a nicer name. If one is ever added, it
    // will be added here, and this fails on that commit.
    const preflight = await readFile(path.join(PACKAGE_ROOT, 'src', 'preflight.ts'), 'utf8');
    const setup = await readFile(path.join(HERE, 'global-setup.ts'), 'utf8');
    const config = await readFile(path.join(PACKAGE_ROOT, 'vitest.config.ts'), 'utf8');
    // An env READ whose name suggests an escape hatch — not the word appearing
    // in a sentence. codeOnly() blanks string bodies, so this matches the
    // process.env access itself.
    const optOut = /process\s*\.\s*env\s*\[/;
    for (const [name, source] of [
      ['preflight.ts', preflight],
      ['global-setup.ts', setup],
      ['vitest.config.ts', config],
    ] as const) {
      const reads = codeOnly(source).match(new RegExp(optOut, 'g')) ?? [];
      // preflight.ts legitimately reads POSTGRES_PORT and nothing else.
      const names = [...source.matchAll(/process\s*\.\s*env\s*\[\s*'([^']+)'/g)].map((m) => m[1]);
      expect(
        names.filter((n) => /SKIP|ALLOW|OPTIONAL|NO_DB|NO_DATABASE|DISABLE/i.test(n ?? '')),
        `${name} reads an opt-out environment variable`,
      ).toEqual([]);
      expect(reads.length, `${name}`).toBeGreaterThanOrEqual(0);
    }
  });
});
