/**
 * A LINK PASTED IN THE CHAT (0248): the one page it names is read, and every guard the link importer proved holds.
 *
 * The DNS lookup is passed in, and the connection opener sends the request to a local HTTP server whatever host it
 * was meant for, so the real guarded GET runs: the address check before anything is opened, the redirect hops, the
 * byte cap, the timeout. Nothing here reaches the internet. Outcomes are asserted, never durations.
 */
import type { LookupAddress } from 'node:dns';
import http from 'node:http';
import type https from 'node:https';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { DnsLookupAll } from '../src/moodboards/link-import/addresses.js';
import type { NetDeps } from '../src/moodboards/link-import/net.js';
import { decodeEntities, failedLine, linkIn, PAGE_LIMITS, readableText, readPage, titleOf } from '../src/assistant/pasted-link.js';
import { linkItem, linkPassages } from '../src/assistant/pasted-turn.js';

/** A DNS stand-in: each name answers with its own address; a name it does not know, with a public one. */
function dnsByHost(byHost: Record<string, string>): DnsLookupAll {
  return (hostname, _options, callback) => {
    const address = byHost[hostname] ?? '93.184.216.34';
    callback(null, [{ address, family: address.includes(':') ? 6 : 4 } satisfies LookupAddress]);
  };
}

type Route = (req: http.IncomingMessage, res: http.ServerResponse) => void;
const routes = new Map<string, Route>();
const seen: { host: string; path: string }[] = [];
let server: http.Server;
let port = 0;

/** The opener: every connection goes to the local server, which is told the host it was meant for. */
const opened: https.RequestOptions[] = [];
const open: NetDeps['open'] = (options) => {
  opened.push(options);
  const { lookup: _lookup, servername: _servername, ...rest } = options;
  return http.request({ ...rest, host: '127.0.0.1', port, headers: { ...options.headers, 'x-original-host': String(options.host) } });
};
const net = (byHost: Record<string, string> = {}): NetDeps => ({ dnsLookup: dnsByHost(byHost), open, testOrigin: null });

const PAGE = `<!doctype html><html><head><title>Fabric care &amp; storage</title><script>var secret = 1;</script>
<style>.x{}</style></head><body><nav>Home · Shop · Sign in</nav>
<main><h1>Fabric care</h1><p>Silk is washed cold, by hand, and dried flat out of the sun.</p>
<p>Wool is stored folded with cedar, never on a hanger, so the shoulders keep their line.</p>
<p>Linen creases by nature; steam it on the reverse while it is still a little damp.</p></main>
<footer>© A shop · Terms</footer></body></html>`;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const host = String(req.headers['x-original-host'] ?? '');
    const path = req.url ?? '/';
    seen.push({ host, path });
    const route = routes.get(`${host}${path}`);
    if (route === undefined) { res.writeHead(404, { 'content-type': 'text/html' }); res.end('<p>no such page</p>'); return; }
    route(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;

  routes.set('a.example/care', (_q, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE); });
  routes.set('a.example/untyped', (_q, res) => { res.writeHead(200); res.end(PAGE); });
  routes.set('a.example/hop', (_q, res) => { res.writeHead(302, { location: 'https://b.example/care' }); res.end(); });
  routes.set('b.example/care', (_q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); });
  routes.set('a.example/to-private', (_q, res) => { res.writeHead(302, { location: 'https://inside.example/admin' }); res.end(); });
  routes.set('inside.example/admin', (_q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<p>the router</p>'); });
  routes.set('a.example/loop', (_q, res) => { res.writeHead(301, { location: '/loop' }); res.end(); });
  routes.set('a.example/file.pdf', (_q, res) => { res.writeHead(200, { 'content-type': 'application/pdf' }); res.end('%PDF-1.7 not a page'); });
  routes.set('a.example/big', (_q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<p>${'w'.repeat(5000)}</p>`); });
  routes.set('a.example/slow', () => { /* never answers */ });
  routes.set('a.example/members', (_q, res) => { res.writeHead(401, { 'content-type': 'text/html' }); res.end('<p>Sign in</p>'); });
  routes.set('a.example/login-wall', (_q, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html><body><p>Welcome back. Sign in to read this.</p><input name="u"><input type="password" name="p"></body></html>');
  });
  routes.set('a.example/busy', (_q, res) => { res.writeHead(429, { 'content-type': 'text/html' }); res.end('<p>slow down</p>'); });
  routes.set('a.example/broken', (_q, res) => { res.writeHead(500, { 'content-type': 'text/html' }); res.end('<p>oops</p>'); });
  routes.set('a.example/empty', (_q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><body><script>x()</script></body></html>'); });
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('the link in a question', () => {
  it('is the first http(s) address, without the sentence punctuation after it, and the question is kept without it', () => {
    expect(linkIn('What does https://a.example/care say about silk?')).toEqual({ url: 'https://a.example/care', rest: 'What does say about silk?' });
    expect(linkIn('see https://a.example/care.')).toEqual({ url: 'https://a.example/care', rest: 'see.' });
    expect(linkIn('(read https://a.example/care) please')).toEqual({ url: 'https://a.example/care', rest: '(read ) please' });
    expect(linkIn('https://en.example/wiki/Silk_(fabric)')?.url).toBe('https://en.example/wiki/Silk_(fabric)');
    expect(linkIn('http://a.example/x and https://b.example/y')?.url).toBe('http://a.example/x');
  });

  it('is nothing for a question without one, or an address that is not the web', () => {
    expect(linkIn('How do I wash silk?')).toBeNull();
    expect(linkIn('ftp://a.example/file and javascript:alert(1)')).toBeNull();
  });
});

describe('the page as words', () => {
  it('keeps the article and drops code, styles, menus and the footer', () => {
    const text = readableText(PAGE);
    expect(text).toContain('Silk is washed cold, by hand');
    expect(text.split('\n')).toContain('Fabric care');
    for (const never of ['secret', '.x{}', 'Sign in', 'Terms']) expect(text).not.toContain(never);
  });

  it('names a page by its og:title, else its title, decoded and on one line', () => {
    expect(titleOf(PAGE)).toBe('Fabric care & storage');
    expect(titleOf('<meta property="og:title" content="Silk &#8212; a guide"><title>Other</title>')).toBe('Silk — a guide');
    expect(titleOf('<title>\n  Two\n  lines </title>')).toBe('Two lines');
    expect(titleOf('<p>no title</p>')).toBeNull();
    expect(titleOf(`<title>${'t'.repeat(300)}</title>`)?.length).toBe(120);
  });

  it('leaves a reference to nothing as written, and survives one to a code point that does not exist', () => {
    expect(decodeEntities('&amp; &#x41; &#66; &notathing; &#x110000;')).toMatch(/^& A B &notathing; /);
  });
});

describe('reading one page, through the guarded GET', () => {
  it('reads a web page and says what it is called', async () => {
    const r = await readPage('https://a.example/care', net());
    expect(r).toMatchObject({ ok: true, url: 'https://a.example/care', title: 'Fabric care & storage' });
    expect(r.ok && r.text).toContain('Wool is stored folded with cedar');
    expect(r.ok && r.text).not.toContain('secret');
  });

  it('reads an http link at its https address, on the usual port, never in the clear', async () => {
    const before = opened.length;
    const r = await readPage('http://a.example/care', net());
    expect(r).toMatchObject({ ok: true, url: 'https://a.example/care' });
    const options = opened.slice(before);
    expect(options).toHaveLength(1);
    expect(options[0]).toMatchObject({ host: 'a.example', port: 443 });
  });

  it('reads a page that sends no type when its body is HTML', async () => {
    expect(await readPage('https://a.example/untyped', net())).toMatchObject({ ok: true, title: 'Fabric care & storage' });
  });

  it('refuses a private address before anything is opened', async () => {
    const before = opened.length;
    for (const address of ['10.0.0.5', '127.0.0.1', '169.254.169.254', '::1']) {
      expect(await readPage('https://inside.example/admin', net({ 'inside.example': address }))).toEqual({
        ok: false, url: 'https://inside.example/admin', why: 'blocked',
      });
    }
    expect(opened.length, 'the opener was reached for a private address').toBe(before);
  });

  it('follows a redirect to another public website, checked again', async () => {
    expect(await readPage('https://a.example/hop', net())).toMatchObject({ ok: true, url: 'https://b.example/care' });
  });

  it('refuses a redirect to a private address, and never asks it for anything', async () => {
    const before = seen.length;
    expect(await readPage('https://a.example/to-private', net({ 'inside.example': '192.168.1.1' }))).toEqual({
      ok: false, url: 'https://inside.example/admin', why: 'blocked',
    });
    expect(seen.slice(before).map((s) => s.host)).toEqual(['a.example']);
  });

  it('gives up after three redirects', async () => {
    expect(await readPage('https://a.example/loop', net())).toMatchObject({ ok: false, why: 'moved' });
  });

  it('refuses what is not a web page, what is too big, and what takes too long', async () => {
    expect(await readPage('https://a.example/file.pdf', net())).toMatchObject({ ok: false, why: 'not_page' });
    expect(await readPage('https://a.example/big', net(), { ...PAGE_LIMITS, maxBytes: 1000 })).toMatchObject({ ok: false, why: 'too_big' });
    expect(await readPage('https://a.example/slow', net(), { ...PAGE_LIMITS, connectMs: 2000, requestMs: 300 })).toMatchObject({ ok: false, why: 'timeout' });
  });

  it('says a page needs a sign-in, is missing, is refused, or answered with an error', async () => {
    expect(await readPage('https://a.example/members', net())).toMatchObject({ ok: false, why: 'sign_in' });
    expect(await readPage('https://a.example/login-wall', net())).toMatchObject({ ok: false, why: 'sign_in' });
    expect(await readPage('https://a.example/nowhere', net())).toMatchObject({ ok: false, why: 'not_found' });
    expect(await readPage('https://a.example/busy', net())).toMatchObject({ ok: false, why: 'refused' });
    expect(await readPage('https://a.example/broken', net())).toMatchObject({ ok: false, why: 'error' });
    expect(await readPage('https://a.example/empty', net())).toMatchObject({ ok: false, why: 'no_text' });
  });

  it('refuses another scheme, another port and an address with a password, before any lookup', async () => {
    const before = opened.length;
    for (const raw of ['ftp://a.example/x', 'https://a.example:8443/x', 'https://me:pw@a.example/x', 'not an address']) {
      expect(await readPage(raw, net()), raw).toMatchObject({ ok: false, why: 'not_web' });
    }
    expect(opened.length).toBe(before);
  });

  it('says every failure as a sentence', () => {
    expect(failedLine('timeout')).toBe('That page could not be read: it took too long.');
    expect(failedLine('not_page')).toBe('That page could not be read: it is not a web page.');
    expect(failedLine('sign_in')).toBe('That page could not be read: it needs a sign-in.');
  });
});

describe('a read page as passages to quote', () => {
  it('splits block by block, so a heading never runs into the paragraph under it, and leaves heading lines out', () => {
    const text = readableText('<body><h1>Fabric care notes</h1><p>Qorvelline wool is stored folded with cedar blocks. It is never hung.</p>'
      + '<h2>Washing</h2><p>Qorvelline silk is washed cold.</p><ul><li>Dry it flat, away from the sun.</li></ul></body>');
    expect(text.split('\n')).toEqual(['Fabric care notes', 'Qorvelline wool is stored folded with cedar blocks. It is never hung.', 'Washing',
      'Qorvelline silk is washed cold.', 'Dry it flat, away from the sun.']);
    expect(linkPassages(text)).toEqual(['Qorvelline wool is stored folded with cedar blocks. It is never hung.', 'Qorvelline silk is washed cold.',
      'Dry it flat, away from the sun.']);
  });

  it('keeps a short line that is a sentence, and a long line with no full stop', () => {
    expect(linkPassages('Open daily.\nStore it folded with cedar blocks and keep it away from damp walls in the monsoon months')).toEqual([
      'Open daily.', 'Store it folded with cedar blocks and keep it away from damp walls in the monsoon months']);
  });

  it('is no item at all when the page is only headings', () => {
    expect(linkItem({ url: 'https://a.example/x', title: 'X', text: 'Home\nShop\nContact us' }, 1)).toBeNull();
    expect(linkItem({ url: 'https://a.example/x', title: 'Care', text: 'Care\nWash it cold.' }, 1)).toMatchObject({ title: 'Page: Care', passages: ['Wash it cold.'], href: 'https://a.example/x' });
  });
});
