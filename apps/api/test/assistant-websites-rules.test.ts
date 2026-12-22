/**
 * THE RULES A WEBSITE'S VISITOR IS ANSWERED BY (assistant/websites.ts), ITS SITE MAP IS READ BY (assistant/sitemap.ts)
 * AND ITS SITEMAP.XML IS FETCHED BY (assistant/sitemap-fetch.ts) — each without a server or a database.
 *
 * The fetch's address refusals pass their own DNS answer and a connection opener that records every call: a name
 * that resolves anywhere private, in any spelling, must be refused BEFORE anything connects. Our earlier crawler let
 * `[::ffff:127.0.0.1]` through until a test like this one caught it.
 *
 * Every address and word here is invented for the test.
 */
import type { LookupAddress } from 'node:dns';
import type https from 'node:https';
import { describe, expect, it } from 'vitest';

import { readRobots, fetchSiteMap } from '../src/assistant/sitemap-fetch.js';
import { hrefOn, keywordsOf, pathFromHref, readSiteMap, siteMapKind, SITEMAP_ROWS_MAX } from '../src/assistant/sitemap.js';
import {
  bearerKey, hashKey, itemsForVersion, newSiteKey, onWebsite, originAllowed, publishedOf, requestOrigin, VisitorWindow,
} from '../src/assistant/websites.js';
import type { DnsLookupAll } from '../src/moodboards/link-import/addresses.js';
import type { NetDeps } from '../src/moodboards/link-import/net.js';

const SHOP = 'https://shop.example.com';
const OWN = 'https://studio.example';

describe('the secret key', () => {
  it('is 32 random bytes, kept as its sha256, recognised by its last four characters', () => {
    const a = newSiteKey();
    const b = newSiteKey();
    expect(a.key).toMatch(/^site_key_[A-Za-z0-9_-]{43}$/);
    expect(a.key).not.toBe(b.key);
    expect(a.hash).toBe(hashKey(a.key));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hint).toBe(a.key.slice(-4));
  });

  it('is read from a Bearer header, and anything else in one is malformed, never compared', () => {
    const k = newSiteKey();
    expect(bearerKey(undefined)).toEqual({ kind: 'absent' });
    expect(bearerKey(`Bearer ${k.key}`)).toEqual({ kind: 'key', hash: k.hash });
    expect(bearerKey(`bearer   ${k.key}  `)).toEqual({ kind: 'key', hash: k.hash });
    for (const bad of ['Bearer', `Basic ${k.key}`, 'Bearer site_key_short', `Bearer ${k.key}x`, `Bearer ${k.key} extra`, 'Bearer eyJhbGciOi.x.y']) {
      expect(bearerKey(bad)).toEqual({ kind: 'malformed' });
    }
  });
});

describe('which browser is answered', () => {
  const origins = [SHOP, 'http://localhost:4599'];
  it("names a cross-origin call by its Origin, and this app's own window by Sec-Fetch-Site or its own Referer", () => {
    expect(requestOrigin({ origin: SHOP }, OWN)).toBe(SHOP);
    expect(requestOrigin({ origin: 'HTTPS://Shop.Example.com' }, OWN)).toBe(SHOP);
    expect(requestOrigin({ origin: 'null' }, OWN)).toBeNull();
    expect(requestOrigin({ 'sec-fetch-site': 'same-origin' }, OWN)).toBe(OWN);
    expect(requestOrigin({ 'sec-fetch-site': 'cross-site' }, OWN)).toBeNull();
    expect(requestOrigin({ referer: `${OWN}/embed/site_x?path=/` }, OWN)).toBe(OWN);
    // A Referer can only ever name this app: it never widens the list.
    expect(requestOrigin({ referer: `${SHOP}/shoes` }, OWN)).toBeNull();
    expect(requestOrigin({}, OWN)).toBeNull();
  });

  it("answers this app and the website's own origins, exactly", () => {
    expect(originAllowed(SHOP, OWN, origins)).toBe(true);
    expect(originAllowed(OWN, OWN, origins)).toBe(true);
    expect(originAllowed('https://www.shop.example.com', OWN, origins)).toBe(false);
    expect(originAllowed('https://shop.example.com.evil.example', OWN, origins)).toBe(false);
    expect(originAllowed('http://shop.example.com', OWN, origins)).toBe(false);
    expect(originAllowed(null, OWN, origins)).toBe(false);
  });

  it("puts a path on the website's address, and leaves an address as it is", () => {
    expect(onWebsite(SHOP, '/shoes?size=8')).toBe(`${SHOP}/shoes?size=8`);
    expect(onWebsite(SHOP, '//elsewhere.example')).toBe('//elsewhere.example');
    expect(onWebsite(SHOP, 'https://other.example/x')).toBe('https://other.example/x');
  });
});

describe('a published version and the live library', () => {
  const menus = [{ id: 'm1', path: 'Shop › Shoes', keywords: '', href: '/shoes', position: 0 }];
  it('keeps an item on the menus of the version, and counts the ones placed on a menu the version does not have', () => {
    const items = [
      { id: 'a', projectId: 'p', title: 'All', places: ['all'], passages: ['x'], pages: null },
      { id: 'b', projectId: 'p', title: 'Shoes', places: ['m1'], passages: ['x'], pages: null },
      { id: 'c', projectId: 'p', title: 'New menu', places: ['m1', 'm2'], passages: ['x'], pages: null },
      { id: 'd', projectId: 'p', title: 'Only new', places: ['m2'], passages: ['x'], pages: null },
    ];
    const r = itemsForVersion(items, menus);
    expect(r.items.map((i) => [i.id, i.places])).toEqual([['a', ['all']], ['b', ['m1']], ['c', ['m1']], ['d', []]]);
    expect(r.unplaced).toBe(2);
  });

  it('refuses a version without its parts, which 0242 would never have stored', () => {
    expect(() => publishedOf({ settings: {}, messages: {}, menus: [], lanes: [], pages: [] })).toThrow(/impossible/);
    expect(() => publishedOf(null)).toThrow(/impossible/);
    expect(publishedOf({ settings: {}, messages: {}, menus: [], lanes: [{}], pages: [] }).lanes).toHaveLength(1);
  });
});

describe("a visitor's questions a minute", () => {
  it('takes up to the limit in any sixty seconds, says how long to wait, and keeps each visitor apart', () => {
    const w = new VisitorWindow(3);
    expect([0, 1000, 2000].map((t) => w.take('a', t).ok)).toEqual([true, true, true]);
    expect(w.take('a', 3000)).toEqual({ ok: false, retryAfterSeconds: 57 });
    expect(w.take('b', 3000).ok).toBe(true);
    expect(w.take('a', 60_000).ok).toBe(true);
  });

  it('forgets the oldest visitors past its cap rather than growing without bound', () => {
    const w = new VisitorWindow(5, 100);
    for (let i = 0; i < 250; i += 1) w.take(`v${i}`, i);
    expect(w.size).toBeLessThanOrEqual(100);
  });
});

describe('a site map, read', () => {
  const menus = [
    { id: 'm1', path: 'Shop › Shoes', href: '/shoes' },
    { id: 'm2', path: 'Help', href: '/help' },
    { id: 'm3', path: 'Gift cards', href: '/gift-cards' },
  ];

  it('tells a sitemap, an index, a list of addresses and an outline apart', () => {
    expect(siteMapKind('<?xml version="1.0"?><urlset><url><loc>x</loc></url></urlset>')).toBe('sitemap');
    expect(siteMapKind('<sitemapindex><sitemap><loc>x</loc></sitemap></sitemapindex>')).toBe('index');
    expect(siteMapKind(`${SHOP}/a\n/b\n`)).toBe('addresses');
    expect(siteMapKind('Shop › Shoes | /shoes')).toBe('outline');
  });

  it("keeps only the website's own addresses, decodes XML's entities and CDATA, and drops the fragment", () => {
    const xml = `<urlset><url><loc>${SHOP}/a?x=1&amp;y=2#top</loc></url><url><loc><![CDATA[${SHOP}/b?q=&z]]></loc></url>
      <url><loc>https://www.shop.example.com/c</loc></url><url><loc>javascript:alert(1)</loc></url><url><loc>http://shop.example.com/d</loc></url></urlset>`;
    const r = readSiteMap(xml, SHOP, []);
    expect(r.rows.map((x) => x.href)).toEqual(['/a?x=1&y=2', '/b?q=&z']);
    expect(r.refused.map((x) => x.why)).toEqual([
      'another website (https://www.shop.example.com)', 'not a web address', 'another website (http://shop.example.com)',
    ]);
  });

  it('compares each row with the menus by link and by path, never by position, and lists the menus it does not name', () => {
    const r = readSiteMap(`${SHOP}/shoes\n${SHOP}/support\n/help\n/new-arrivals`, SHOP, menus);
    expect(r.rows.map((x) => [x.href, x.path, x.status, x.menuId])).toEqual([
      ['/shoes', 'Shoes', 'changed', 'm1'],
      ['/support', 'Support', 'new', null],
      ['/help', 'Help', 'unchanged', 'm2'],
      ['/new-arrivals', 'New arrivals', 'new', null],
    ]);
    expect(r.rows.map((x) => x.suggest)).toEqual(['skip', 'tick', 'skip', 'tick']);
    expect(r.gone).toEqual([{ id: 'm3', path: 'Gift cards', href: '/gift-cards' }]);
    // Reordered, every answer is the same.
    const again = readSiteMap(`/new-arrivals\n/help\n${SHOP}/support\n${SHOP}/shoes`, SHOP, [...menus].reverse());
    expect(Object.fromEntries(again.rows.map((x) => [x.href, x.status]))).toEqual(Object.fromEntries(r.rows.map((x) => [x.href, x.status])));
  });

  it('reads an outline with groups, indented pages and `>` as `›`, and refuses a page with no link', () => {
    const text = ['Shop | /shop', '  Shoes | /shop/shoes', '\tBags | /shop/bags', 'Help > Returns | /help/returns', 'Company', '  About us | /about', '  Careers'].join('\n');
    const r = readSiteMap(text, SHOP, []);
    expect(r.kind).toBe('outline');
    expect(r.rows.map((x) => [x.path, x.href])).toEqual([
      ['Shop', '/shop'], ['Shop › Shoes', '/shop/shoes'], ['Shop › Bags', '/shop/bags'], ['Help › Returns', '/help/returns'], ['Company › About us', '/about'],
    ]);
    expect(r.refused).toEqual([{ text: 'Careers', why: 'no link after |' }]);
  });

  it('suggests skipping accounts, baskets, policies, feeds and files, and keeps one row per link', () => {
    const r = readSiteMap(['/login', '/cart', '/privacy-policy', '/feed', '/brochure.pdf', '/shoes', '/shoes', '/page/2', '/search?q=x'].join('\n'), SHOP, []);
    expect(r.rows.map((x) => [x.href, x.suggest])).toEqual([
      ['/login', 'skip'], ['/cart', 'skip'], ['/privacy-policy', 'skip'], ['/feed', 'skip'], ['/brochure.pdf', 'skip'], ['/shoes', 'tick'],
      ['/page/2', 'skip'], ['/search?q=x', 'skip'],
    ]);
    expect(new Set(r.rows.map((x) => x.key)).size).toBe(r.rows.length);
  });

  it('lists the sitemaps an index names, and reads no page from it', () => {
    const r = readSiteMap(`<sitemapindex><sitemap><loc>${SHOP}/s1.xml</loc></sitemap><sitemap><loc>https://cdn.example.net/s2.xml</loc></sitemap></sitemapindex>`, SHOP, menus);
    expect(r).toMatchObject({ kind: 'index', rows: [], gone: [], sitemaps: [`${SHOP}/s1.xml`] });
    expect(r.refused).toHaveLength(1);
  });

  it('keeps the first 500 rows and says so, while every row still decides what is gone', () => {
    const lines = Array.from({ length: SITEMAP_ROWS_MAX + 20 }, (_, i) => `/p${i}`);
    lines.push('/gift-cards');
    const r = readSiteMap(lines.join('\n'), SHOP, menus);
    expect(r.rows).toHaveLength(SITEMAP_ROWS_MAX);
    expect(r.truncated).toBe(true);
    expect(r.gone.map((g) => g.id)).toEqual(['m1', 'm2']);
  });

  it('makes a path and keywords from a link', () => {
    expect(pathFromHref('/')).toBe('Home');
    expect(pathFromHref('/shop/running-shoes?x=1')).toBe('Shop › Running shoes');
    expect(pathFromHref('/caf%C3%A9_menu.html')).toBe('Café menu');
    expect(keywordsOf('Shop › Running shoes', '/shop/running-shoes')).toBe('shop running shoes');
    expect(hrefOn('mailto:a@b.example', SHOP)).toEqual({ why: 'not a web address' });
  });
});

describe('robots.txt', () => {
  it('reads the Sitemap lines, and the Disallow lines of the groups for everyone and for us', () => {
    const r = readRobots([
      'User-agent: Googlebot', 'Disallow: /only-google', '',
      'User-agent: *', 'Disallow: /private', 'Disallow:', '',
      'User-agent: SomeBot', 'User-agent: CostumeAI', 'Disallow: /no-costume',
      'Sitemap: https://shop.example.com/sitemap-main.xml # the main one',
    ].join('\n'));
    expect(r.disallow).toEqual(['/private', '/no-costume']);
    expect(r.sitemaps).toEqual(['https://shop.example.com/sitemap-main.xml']);
  });
});

describe('the fetch refuses a private address before anything connects', () => {
  const dnsAnswering = (...addresses: string[]): DnsLookupAll => (_hostname, _options, callback) => {
    callback(null, addresses.map((address): LookupAddress => ({ address, family: address.includes(':') ? 6 : 4 })));
  };
  const recording = (): { calls: https.RequestOptions[]; open: NetDeps['open'] } => {
    const calls: https.RequestOptions[] = [];
    return { calls, open: (options) => { calls.push(options); throw new Error('the connection opener must not be reached'); } };
  };

  for (const address of ['127.0.0.1', '10.0.0.8', '169.254.169.254', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', '2002:7f00:1::', 'fd00:ec2::254']) {
    it(`refuses ${address}`, async () => {
      const opener = recording();
      const r = await fetchSiteMap(SHOP, { dnsLookup: dnsAnswering(address), open: opener.open, testOrigin: null });
      expect(r).toEqual({ ok: false, error: 'That address points to a private network, so it is not fetched.' });
      expect(opener.calls).toEqual([]);
    });
  }

  it('refuses a public answer beside a private one, and anything but https on the usual port without asking DNS', async () => {
    const opener = recording();
    const mixed = await fetchSiteMap(SHOP, { dnsLookup: dnsAnswering('93.184.216.34', '192.168.1.4'), open: opener.open, testOrigin: null });
    expect(mixed.ok).toBe(false);
    let asked = 0;
    const counting: DnsLookupAll = (h, o, cb) => { asked += 1; dnsAnswering('93.184.216.34')(h, o, cb); };
    for (const address of ['http://shop.example.com', 'https://shop.example.com:8443', 'ftp://shop.example.com']) {
      expect((await fetchSiteMap(address, { dnsLookup: counting, open: opener.open, testOrigin: null })).ok).toBe(false);
    }
    expect(asked).toBe(0);
    expect(opener.calls).toEqual([]);
  });
});
