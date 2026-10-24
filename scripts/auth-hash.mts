/**
 * Generate the argon2id hash for AUTH_PASSWORD_HASH.
 *
 * ── THE PASSWORD IS NEVER AN ARGUMENT, AND NEVER ECHOED ──
 *
 * Not `--password=...`: an argument is in the process list for anyone on the
 * box to read with `ps`, and in the shell history afterwards. Not an
 * environment variable either, for the same reason one level along. It is read
 * from stdin with the terminal's echo switched off, so it does not appear on
 * screen, in a scrollback buffer, or in a screen recording.
 *
 * ── AND IT PRINTS ONLY THE HASH ──
 *
 * One line on stdout, nothing else. Prompts and errors go to stderr, so
 *
 *     pnpm auth:hash > hash.txt
 *
 * produces a file containing exactly the hash and nothing to trim. That
 * matters because the next thing that happens to this value is a paste into
 * a .env file, and a stray "Password: " prefix would be pasted with it.
 *
 * Usage:
 *     pnpm auth:hash
 *     # type the password (nothing appears), press enter, type it again
 *
 * The output goes in .env as AUTH_PASSWORD_HASH=... — quote it, because the
 * hash contains $ and a shell-sourced file would otherwise expand it.
 */
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import process from 'node:process';

import { argon2id } from 'hash-wasm';

const ARGON2_MEMORY_KIB = 19456;
const ARGON2_ITERATIONS = 2;
const ARGON2_PARALLELISM = 1;
const ARGON2_HASH_LENGTH = 32;

const MIN_LENGTH = 12;

function say(message: string): void {
  process.stderr.write(`${message}\n`);
}

/**
 * Read one line with echo off.
 *
 * `readline` writes its own prompt to output, so the prompt goes to stderr by
 * hand and readline is given an empty one. The `_writeToOutput` override is
 * what actually suppresses the characters — muting the stream entirely would
 * also swallow the newline readline needs.
 */
async function readSecret(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    /*
     * REFUSE RATHER THAN READ FROM A PIPE. A pipe means the password came from
     * somewhere — a file, a heredoc, a CI variable — and every one of those is
     * a place it now persists. Failing here is the whole point of the script.
     */
    say('stdin is not a terminal. Run this interactively; the password must not come from a pipe or a file.');
    process.exit(2);
  }
  process.stderr.write(prompt);
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
  const asMutable = rl as unknown as { _writeToOutput: (s: string) => void };
  const original = asMutable._writeToOutput.bind(rl);
  asMutable._writeToOutput = (chunk: string) => {
    // Let the final newline through so the cursor moves on; swallow the rest.
    if (chunk.includes('\n') || chunk.includes('\r')) original(chunk);
  };
  try {
    return await new Promise<string>((resolve) => { rl.question('', resolve); });
  } finally {
    rl.close();
    process.stderr.write('\n');
  }
}

const password = await readSecret('Password: ');
const again = await readSecret('Again:    ');

if (password !== again) {
  say('They do not match. Nothing was written.');
  process.exit(1);
}
if (password.length < MIN_LENGTH) {
  /*
   * THE ONE CONTROL THAT ACTUALLY BOUNDS AN ATTACKER.
   *
   * The throttle caps the endpoint at ten attempts a minute. That is 14,400 a
   * day, which defeats a weak password and nothing else. Entropy here is what
   * makes the difference, so a short one is refused rather than warned about.
   */
  say(`Too short — at least ${MIN_LENGTH} characters. The rate limit on the login endpoint`);
  say('bounds an attacker at roughly 14,400 guesses a day; the length of this password');
  say('is what makes that number irrelevant rather than merely slow.');
  process.exit(1);
}

const hash = await argon2id({
  password,
  salt: randomBytes(16),
  memorySize: ARGON2_MEMORY_KIB,
  iterations: ARGON2_ITERATIONS,
  parallelism: ARGON2_PARALLELISM,
  hashLength: ARGON2_HASH_LENGTH,
  outputType: 'encoded',
});

// stdout, alone, with a trailing newline. Everything else went to stderr.
process.stdout.write(`${hash}\n`);

say('');
say('Paste that into .env as AUTH_PASSWORD_HASH, in single quotes:');
say("  AUTH_PASSWORD_HASH='$argon2id$v=19$m=19456,t=2,p=1$...'");
say('');
say('The quotes matter — the hash contains $ and an unquoted value expands.');
say('The password itself was never written anywhere and is not recoverable from the hash.');
