/**
 * ONE-TIME YOUTUBE SIGN-IN: gets the refresh token publish.mts needs.
 *
 *   YOUTUBE_CLIENT_ID=... YOUTUBE_CLIENT_SECRET=... pnpm exec tsx scripts/promo/youtube-signin.mts
 *
 * The client id and secret come from a Google Cloud OAuth client of type
 * "Desktop app" (docs/promo-videos.md, "YouTube"). This opens Google's consent
 * page in the browser; the channel owner signs in and allows uploads; Google
 * sends the browser back to a listener on this machine (127.0.0.1, a random
 * port, open for at most five minutes); the code is traded for a refresh
 * token; and all three values are written to a file OUTSIDE the repository,
 * readable by its owner only:
 *
 *   ~/.config/costume-promo/youtube.env      (or --out <file>)
 *
 * Nothing secret is printed: the token appears as its last four characters.
 * Load the file before publishing:
 *
 *   set -a; . ~/.config/costume-promo/youtube.env; set +a
 *
 * Never run against a real account until docs/promo-videos.md's setup is done:
 * the consent screen must be "In production", or Google expires the token in
 * seven days.
 */
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync, realpathSync, existsSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { outputDirProblem, redact } from './guards.ts';
import {
  callbackResult, codeChallenge, codeExchangeRequest, codeVerifier, consentUrl, envFileText, refreshTokenOf,
} from './platforms/google-signin.ts';
import { fetchTransport, scrub } from './platforms/http.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WAIT_MS = 5 * 60_000;
const DEFAULT_OUT = path.join(os.homedir(), '.config', 'costume-promo', 'youtube.env');

const PAGE = (message: string): string => `<!doctype html><meta charset="utf-8"><title>Costume AI promo sign-in</title>`
  + `<body style="font:16px system-ui;margin:3rem"><p>${message}</p></body>`;

/** The nearest existing ancestor, symlinks resolved, with the missing tail put back. */
function realpathNearest(p: string): string {
  let at = path.resolve(p);
  const rest: string[] = [];
  while (!existsSync(at)) {
    const up = path.dirname(at);
    if (up === at) break;
    rest.unshift(path.basename(at));
    at = up;
  }
  return path.join(existsSync(at) ? realpathSync(at) : at, ...rest);
}

async function main(argv: readonly string[]): Promise<number> {
  let out = DEFAULT_OUT;
  let open = true;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--out') {
      const v = argv[i + 1];
      if (v === undefined) { console.error('--out needs a file'); return 2; }
      out = path.resolve(v);
      i += 1;
    } else if (a === '--no-open') open = false;
    else if (a === '--help') { console.log('See the comment at the top of scripts/promo/youtube-signin.mts.'); return 0; }
    else { console.error(`unknown option: ${a ?? ''}`); return 2; }
  }

  const clientId = (process.env['YOUTUBE_CLIENT_ID'] ?? '').trim();
  const clientSecret = (process.env['YOUTUBE_CLIENT_SECRET'] ?? '').trim();
  const missing = [clientId === '' ? 'YOUTUBE_CLIENT_ID' : null, clientSecret === '' ? 'YOUTUBE_CLIENT_SECRET' : null].filter((n) => n !== null);
  if (missing.length > 0) {
    console.error(`refused: ${missing.join(' and ')} not set. They come from a "Desktop app" OAuth client in Google Cloud.`);
    return 1;
  }
  const inside = outputDirProblem(ROOT, path.dirname(out), realpathNearest);
  if (inside !== null) {
    console.error(`refused: ${inside}`);
    return 1;
  }

  const verifier = codeVerifier((n) => randomBytes(n));
  const state = randomUUID();
  let settle: (r: { code: string } | { error: string }) => void = () => undefined;
  const answered = new Promise<{ code: string } | { error: string }>((resolve) => { settle = resolve; });

  const server = createServer((req, res) => {
    const result = callbackResult(req.url ?? '/', state);
    // A stray request (a favicon, a forged reply) is answered and ignored; only our state settles the wait.
    if (result === null) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE('Nothing here.'));
      return;
    }
    const ok = 'code' in result;
    res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' })
      .end(PAGE(ok ? 'Signed in. You can close this tab and go back to the terminal.' : 'Sign-in did not finish. The terminal says why.'));
    settle(result);
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address() as AddressInfo;
  const redirectUri = `http://127.0.0.1:${port}`;
  const url = consentUrl({ clientId, redirectUri, challenge: codeChallenge(verifier), state });

  console.log(`Sign in as the channel owner and allow uploads:\n\n  ${url}\n`);
  if (open) spawn('open', [url], { stdio: 'ignore', detached: true }).on('error', () => undefined).unref();

  let timer: NodeJS.Timeout | undefined;
  const timedOut = new Promise<{ error: string }>((resolve) => {
    timer = setTimeout(() => { resolve({ error: `no sign-in within ${WAIT_MS / 60_000} minutes` }); }, WAIT_MS);
  });
  const result = await Promise.race([answered, timedOut]);
  clearTimeout(timer);
  server.close();
  if ('error' in result) {
    console.error(`not signed in: ${result.error}`);
    return 1;
  }

  const secrets = [clientSecret, result.code, verifier];
  let refreshToken: string;
  try {
    const res = await fetchTransport(codeExchangeRequest({ code: result.code, clientId, clientSecret, redirectUri, verifier }));
    refreshToken = refreshTokenOf(res, secrets);
  } catch (e) {
    console.error(`not signed in: ${scrub(e instanceof Error ? e.message : String(e), secrets)}`);
    return 1;
  }

  mkdirSync(path.dirname(out), { recursive: true, mode: 0o700 });
  writeFileSync(out, envFileText({ YOUTUBE_CLIENT_ID: clientId, YOUTUBE_CLIENT_SECRET: clientSecret, YOUTUBE_REFRESH_TOKEN: refreshToken }), { mode: 0o600 });
  // writeFileSync's mode applies only when it creates the file; an existing one is tightened here too.
  chmodSync(out, 0o600);
  console.log(`Saved YOUTUBE_REFRESH_TOKEN (${redact(refreshToken)}) with the client id and secret to ${out} (owner-only).`);
  console.log(`Before publishing:  set -a; . ${out}; set +a`);
  return 0;
}

const invokedDirectly = process.argv[1] !== undefined && /youtube-signin\.mts$/.test(process.argv[1]);
if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e: unknown) => { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 1; },
  );
}
