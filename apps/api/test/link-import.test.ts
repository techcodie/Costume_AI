/**
 * THE LINK IMPORTER'S PROTECTIONS — each one exercised, not described.
 *
 * Two kinds of test:
 *
 *   - ADDRESS REFUSAL with the DNS lookup and the connection opener passed in.
 *     A Pinterest name that resolves anywhere non-public must be refused
 *     BEFORE anything connects, so the opener here records every call and the
 *     assertion is that it was never called.
 *   - EVERYTHING ELSE against a real local HTTP server through the test
 *     origin, so the real network code runs. Outcomes are asserted, never
 *     durations.
 */
import type { LookupAddress } from 'node:dns';
import type https from 'node:https';
import { afterEach, describe, expect, it } from 'vitest';

import {
  BLOCKED_RANGES, embeddedIPv4, guardedLookup, isBlockedAddress, type DnsLookupAll,
} from '../src/moodboards/link-import/addresses.js';
import { importFromText } from '../src/moodboards/link-import/import.js';
import { defaultNetDeps, USER_AGENT, type NetDeps } from '../src/moodboards/link-import/net.js';
import { MoodboardConfigError, readMoodboardConfig } from '../src/moodboards/config.js';
import { pinPage, png, startFake, type FakeServer } from './fake-pinterest.js';

/** A DNS stand-in answering every name with `addresses`. */
function dnsAnswering(...addresses: string[]): DnsLookupAll {
  return (_hostname, _options, callback) => {
    callback(null, addresses.map((address): LookupAddress => ({ address, family: address.includes(':') ? 6 : 4 })));
  };
}

function recordingOpener(): { calls: https.RequestOptions[]; open: NetDeps['open'] } {
  const calls: https.RequestOptions[] = [];
  return {
    calls,
    open: (options) => {
      calls.push(options);
      throw new Error('the connection opener must not be reached');
    },
  };
}

describe('the blocked address list', () => {
  it('is the full IANA list, so a shortened list cannot pass', () => {
    expect(BLOCKED_RANGES.v4).toHaveLength(15);
    expect(BLOCKED_RANGES.v6).toHaveLength(16);
  });

  it.each([
    '127.0.0.1', '10.0.0.5', '100.64.0.1', '169.254.169.254', '0.1.2.3', '198.18.0.1', '240.0.0.1',
    '255.255.255.255', '192.0.0.8', '192.0.2.1', '192.88.99.1', '198.51.100.7', '203.0.113.9', '224.0.0.1',
    '172.16.5.5', '192.168.1.1', '100.100.100.200',
    '::1', '::', '::ffff:127.0.0.1', 'fd00::1', 'fd00:ec2::254', '64:ff9b::7f00:1', '64:ff9b:1::1',
    '2002:7f00:1::', '2001::1', '2001:db8::1', 'fec0::1', 'fe80::1%lo0', 'ff02::1', '100::1', '3fff::1',
    '5f00::1', '::7f00:1',
  ])('refuses %s', (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(['151.101.0.84', '8.8.8.8', '2a04:4e42::84', '2606:4700::6810:84e5'])('allows public %s', (address) => {
    expect(isBlockedAddress(address)).toBe(false);
  });

  it('decodes the IPv4 inside mapped, NAT64 and 6to4 forms', () => {
    expect(embeddedIPv4('::ffff:10.1.2.3')).toBe('10.1.2.3');
    expect(embeddedIPv4('64:ff9b::7f00:1')).toBe('127.0.0.1');
    expect(embeddedIPv4('2002:7f00:1::')).toBe('127.0.0.1');
    expect(embeddedIPv4('2606:4700::1')).toBeNull();
  });

  it('refuses something that is not an IP address at all', () => {
    expect(isBlockedAddress('localhost')).toBe(true);
  });
});

describe('the lookup Node connects through', () => {
  const call = (dns: DnsLookupAll, options: { all?: boolean }) => new Promise<{
    error: Error | null; address: unknown; family: unknown;
  }>((resolve) => {
    guardedLookup(dns)('www.pinterest.com', options, (error, address, family) => resolve({ error, address, family }));
  });

  it('answers the single-address shape', async () => {
    const r = await call(dnsAnswering('151.101.0.84'), {});
    expect(r.error).toBeNull();
    expect(r.address).toBe('151.101.0.84');
    expect(r.family).toBe(4);
  });

  it('answers the all:true array shape that autoSelectFamily asks for', async () => {
    const r = await call(dnsAnswering('151.101.0.84', '2a04:4e42::84'), { all: true });
    expect(r.error).toBeNull();
    expect(r.address).toEqual([{ address: '151.101.0.84', family: 4 }, { address: '2a04:4e42::84', family: 6 }]);
  });

  it('refuses [public, private] in BOTH shapes — every address is checked, not the first', async () => {
    for (const options of [{}, { all: true }]) {
      const r = await call(dnsAnswering('151.101.0.84', '10.0.0.5'), options);
      expect(r.error?.name).toBe('BlockedAddressError');
    }
  });

  it('refuses a private single answer in both shapes', async () => {
    for (const options of [{}, { all: true }]) {
      const r = await call(dnsAnswering('127.0.0.1'), options);
      expect(r.error?.name).toBe('BlockedAddressError');
    }
  });
});

describe('a Pinterest name resolving somewhere private is refused before any connection', () => {
  it.each([
    '127.0.0.1', '10.0.0.5', '100.64.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1',
    '0.1.2.3', '198.18.0.1', '240.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', '2001::1', 'fec0::1',
  ])('www.pinterest.com -> %s', async (address) => {
    const opener = recordingOpener();
    const result = await importFromText('https://www.pinterest.com/pin/123/', {
      net: { dnsLookup: dnsAnswering(address), open: opener.open, testOrigin: null },
    });
    expect(result.outcome).toBe('pinterest_refused');
    expect(opener.calls).toHaveLength(0);
  });

  it('[public, private] is refused too, with nothing opened', async () => {
    const opener = recordingOpener();
    const result = await importFromText('https://pin.it/AbC12xYz', {
      net: { dnsLookup: dnsAnswering('151.101.0.84', '192.168.0.10'), open: opener.open, testOrigin: null },
    });
    expect(result.outcome).toBe('pinterest_refused');
    expect(opener.calls).toHaveLength(0);
  });

  it('a public answer DOES reach the opener, with the guarded lookup and no agent', async () => {
    const opener = recordingOpener();
    await expect(importFromText('https://www.pinterest.com/pin/123/', {
      net: { dnsLookup: dnsAnswering('151.101.0.84'), open: opener.open, testOrigin: null },
    })).rejects.toThrow('must not be reached');
    expect(opener.calls).toHaveLength(1);
    const options = opener.calls[0];
    expect(options?.host).toBe('www.pinterest.com');
    expect(options?.servername).toBe('www.pinterest.com');
    expect(options?.port).toBe(443);
    expect(options?.agent).toBe(false);
    expect(typeof options?.lookup).toBe('function');
    expect((options?.headers as Record<string, string>)['user-agent']).toBe(USER_AGENT);
    expect((options?.headers as Record<string, string>)['cookie']).toBeUndefined();
  });

  it('a recognised refusal fetches nothing at all', async () => {
    const opener = recordingOpener();
    const deps = { net: { dnsLookup: dnsAnswering('151.101.0.84'), open: opener.open, testOrigin: null } };
    expect((await importFromText('https://evil.example/pin/1/', deps)).outcome).toBe('not_a_pinterest_link');
    expect((await importFromText('https://www.pinterest.com/a/b/', deps)).outcome).toBe('board_link_not_supported');
    expect(opener.calls).toHaveLength(0);
  });
});

/* ── against a real local server ── */

const IMAGE = png(4, 4, [200, 30, 30]);
const IMAGE_B = png(4, 4, [30, 200, 30]);
const PIN_IMAGE = 'https://i.pinimg.com/736x/ab/cd/ef/abcdef0123.png';
const PIN_ORIGINAL = 'https://i.pinimg.com/originals/ab/cd/ef/abcdef0123.png';

let fake: FakeServer | null = null;
afterEach(async () => { await fake?.close(); fake = null; });

const via = (server: FakeServer, limits = {}) => ({ net: defaultNetDeps(server.origin), limits });

describe('happy paths through the test origin', () => {
  it('a pin page with og:image: originals preferred, title and creator read, canonical link kept', async () => {
    fake = await startFake((host, path) => {
      if (host === 'www.pinterest.com' && path === '/pin/555/') {
        return { body: pinPage({ image: PIN_IMAGE, title: 'Red floral dress', author: 'A. Maker' }) };
      }
      if (host === 'i.pinimg.com' && path === '/originals/ab/cd/ef/abcdef0123.png') return { body: IMAGE };
      return undefined;
    });
    const r = await importFromText('Look https://in.pinterest.com/pin/red-floral-dress--555/sent/?invite_code=x', via(fake));
    expect(r).toMatchObject({
      outcome: 'ok', mediaType: 'image/png', sourceUrl: 'https://www.pinterest.com/pin/555/',
      title: 'Red floral dress', author: 'A. Maker',
    });
    // The host the user typed was never contacted; the pin page was rebuilt.
    expect(fake.hits).toEqual(['www.pinterest.com /pin/555/', 'i.pinimg.com /originals/ab/cd/ef/abcdef0123.png']);
  });

  it('falls back to the address as found when originals answers 404', async () => {
    fake = await startFake((host, path) => {
      if (host === 'www.pinterest.com') return { body: pinPage({ image: PIN_IMAGE }) };
      if (host === 'i.pinimg.com' && path === '/736x/ab/cd/ef/abcdef0123.png') return { body: IMAGE_B };
      return undefined;
    });
    const r = await importFromText('https://www.pinterest.com/pin/556/', via(fake));
    expect(r.outcome).toBe('ok');
    expect(r.outcome === 'ok' ? r.bytes.equals(IMAGE_B) : false).toBe(true);
    expect(fake.hits.at(-2)).toBe('i.pinimg.com /originals/ab/cd/ef/abcdef0123.png');
  });

  it('a pin.it link through the real two-hop shape (308, then 302)', async () => {
    fake = await startFake((host, path) => {
      if (host === 'pin.it' && path === '/AbC12xYz') {
        return { status: 308, headers: { location: 'https://api.pinterest.com/url_shortener/AbC12xYz/redirect/' } };
      }
      if (host === 'api.pinterest.com' && path === '/url_shortener/AbC12xYz/redirect/') {
        return { status: 302, headers: { location: 'https://www.pinterest.com/pin/777/' } };
      }
      if (host === 'www.pinterest.com' && path === '/pin/777/') return { body: pinPage({ image: PIN_ORIGINAL }) };
      if (host === 'i.pinimg.com') return { body: IMAGE };
      return undefined;
    });
    const r = await importFromText('Check out this Pin https://pin.it/AbC12xYz', via(fake));
    expect(r).toMatchObject({ outcome: 'ok', sourceUrl: 'https://www.pinterest.com/pin/777/' });
  });

  it('a pin.it link whose second hop goes to the home page is pin_unavailable', async () => {
    fake = await startFake((host) => {
      if (host === 'pin.it') {
        return { status: 308, headers: { location: 'https://api.pinterest.com/url_shortener/Zz9/redirect/' } };
      }
      if (host === 'api.pinterest.com') return { status: 302, headers: { location: 'https://www.pinterest.com/' } };
      return undefined;
    });
    expect((await importFromText('https://pin.it/Zz9', via(fake))).outcome).toBe('pin_unavailable');
  });

  it('an image address, with an i.pinimg size redirect followed', async () => {
    fake = await startFake((host, path) => {
      if (host === 'i.pinimg.com' && path === '/originals/ab/x.png') return { status: 404 };
      if (host === 'i.pinimg.com' && path === '/600x/ab/x.png') {
        return { status: 302, headers: { location: 'https://i.pinimg.com/564x/ab/x.png' } };
      }
      if (host === 'i.pinimg.com' && path === '/564x/ab/x.png') return { body: IMAGE };
      return undefined;
    });
    const r = await importFromText('https://i.pinimg.com/600x/ab/x.png', via(fake));
    expect(r).toMatchObject({ outcome: 'ok', sourceUrl: 'https://i.pinimg.com/600x/ab/x.png', title: null, author: null });
  });

  it('reads the image from twitter:image, then ld+json, then the largest address on the page', async () => {
    const pages: Record<string, string> = {
      '/pin/1/': '<meta name="twitter:image" content="https://i.pinimg.com/originals/t/1.png">',
      '/pin/2/': `<script type="application/ld+json">${JSON.stringify({ image: 'https://i.pinimg.com/originals/l/2.png' })}</script>`,
      '/pin/3/': '"https://i.pinimg.com/236x/s/3.png" "https://i.pinimg.com/originals/s/3.png" "https://i.pinimg.com/474x/s/3.png"',
    };
    fake = await startFake((host, path) => {
      if (host === 'www.pinterest.com') return { body: pages[path] ?? '' };
      if (host === 'i.pinimg.com') return { body: IMAGE };
      return undefined;
    });
    for (const id of ['1', '2', '3']) {
      expect((await importFromText(`https://www.pinterest.com/pin/${id}/`, via(fake))).outcome).toBe('ok');
    }
    expect(fake.hits.filter((h) => h.startsWith('i.pinimg.com'))).toEqual([
      'i.pinimg.com /originals/t/1.png', 'i.pinimg.com /originals/l/2.png', 'i.pinimg.com /originals/s/3.png',
    ]);
  });

  it('never guesses a title or a creator the page did not state', async () => {
    fake = await startFake((host) => {
      if (host === 'www.pinterest.com') return { body: pinPage({ image: PIN_ORIGINAL }) };
      if (host === 'i.pinimg.com') return { body: IMAGE };
      return undefined;
    });
    expect(await importFromText('https://www.pinterest.com/pin/8/', via(fake)))
      .toMatchObject({ outcome: 'ok', title: null, author: null });
  });
});

describe('refusals through the test origin', () => {
  it('a redirect to a non-Pinterest host is not_a_pinterest_link, and that host is never contacted', async () => {
    fake = await startFake((host) => {
      if (host === 'pin.it') return { status: 302, headers: { location: 'https://evil.example/steal' } };
      return undefined;
    });
    expect((await importFromText('https://pin.it/abc', via(fake))).outcome).toBe('not_a_pinterest_link');
    expect(fake.hits).toEqual(['pin.it /abc']);
  });

  it('a chain of 4 redirects is refused after the third', async () => {
    fake = await startFake((host, path) => {
      const n = Number(/\/pin\/(\d+)\//.exec(path)?.[1] ?? '0');
      if (host === 'www.pinterest.com') return { status: 301, headers: { location: `https://www.pinterest.com/pin/${n + 1}/` } };
      return undefined;
    });
    expect((await importFromText('https://www.pinterest.com/pin/1/', via(fake))).outcome).toBe('pinterest_refused');
    expect(fake.hits).toHaveLength(4);
  });

  it('a page over 4 MB is read only to 4 MB: an image placed after the cap is never seen', async () => {
    fake = await startFake((host) => {
      if (host === 'www.pinterest.com') return { body: pinPage({ image: PIN_ORIGINAL, padding: 4 * 1024 * 1024 + 10 }) };
      if (host === 'i.pinimg.com') return { body: IMAGE };
      return undefined;
    });
    expect((await importFromText('https://www.pinterest.com/pin/9/', via(fake))).outcome).toBe('no_image_found');
    expect(fake.hits.some((h) => h.startsWith('i.pinimg.com'))).toBe(false);
  });

  it('a page at 3.9 MB with its image near the end still works — the measured real shape', async () => {
    fake = await startFake((host) => {
      if (host === 'www.pinterest.com') return { body: pinPage({ image: PIN_ORIGINAL, padding: 3_900_000 }) };
      if (host === 'i.pinimg.com') return { body: IMAGE };
      return undefined;
    });
    expect((await importFromText('https://www.pinterest.com/pin/10/', via(fake))).outcome).toBe('ok');
  });

  it('an image over 20 MB is image_too_large', async () => {
    const huge = Buffer.concat([IMAGE.subarray(0, 8), Buffer.alloc(20 * 1024 * 1024 + 1)]);
    fake = await startFake((host) => (host === 'i.pinimg.com' ? { body: huge } : undefined));
    expect((await importFromText('https://i.pinimg.com/originals/x/huge.png', via(fake))).outcome).toBe('image_too_large');
  });

  it('HTML served as image/jpeg is not_an_image — the bytes decide, not the header', async () => {
    fake = await startFake((host) => (host === 'i.pinimg.com'
      ? { headers: { 'content-type': 'image/jpeg' }, body: '<html>surprise</html>' } : undefined));
    expect((await importFromText('https://i.pinimg.com/originals/x/y.jpg', via(fake))).outcome).toBe('not_an_image');
  });

  it('a server that never answers is pinterest_refused', async () => {
    fake = await startFake(() => ({ hang: true }));
    const r = await importFromText('https://www.pinterest.com/pin/11/', via(fake, { requestTimeoutMs: 300 }));
    expect(r.outcome).toBe('pinterest_refused');
  });

  it('404 and 410 are pin_unavailable; 403, 429 and 500 are pinterest_refused', async () => {
    const statuses: Record<string, number> = { '/pin/404/': 404, '/pin/410/': 410, '/pin/403/': 403, '/pin/429/': 429, '/pin/500/': 500 };
    fake = await startFake((_host, path) => ({ status: statuses[path] ?? 500 }));
    const outcomes = [];
    for (const id of ['404', '410', '403', '429', '500']) {
      outcomes.push((await importFromText(`https://www.pinterest.com/pin/${id}/`, via(fake))).outcome);
    }
    expect(outcomes).toEqual(['pin_unavailable', 'pin_unavailable', 'pinterest_refused', 'pinterest_refused', 'pinterest_refused']);
  });

  it('a sign-in wall (redirect to /login/) is pin_unavailable', async () => {
    fake = await startFake(() => ({ status: 302, headers: { location: '/login/?next=%2Fpin%2F12%2F' } }));
    expect((await importFromText('https://www.pinterest.com/pin/12/', via(fake))).outcome).toBe('pin_unavailable');
  });

  it('a page with no usable image address is no_image_found', async () => {
    fake = await startFake((host) => (host === 'www.pinterest.com'
      ? { body: pinPage({ image: 'https://evil.example/x.png', title: 'No picture here' }) } : undefined));
    expect((await importFromText('https://www.pinterest.com/pin/13/', via(fake))).outcome).toBe('no_image_found');
  });
});

describe('readMoodboardConfig', () => {
  it('defaults the link import on, with no test origin', () => {
    expect(readMoodboardConfig({})).toEqual({ linkFetch: true, fetchTestOrigin: null, editMonthlyCeilingUsd: 10, editUrlTtlSeconds: null });
    expect(readMoodboardConfig({ MOODBOARD_LINK_FETCH: 'off' }).linkFetch).toBe(false);
    expect(readMoodboardConfig({ MOODBOARD_LINK_FETCH: 'on' }).linkFetch).toBe(true);
  });

  it('refuses any other value, naming the allowed ones', () => {
    expect(() => readMoodboardConfig({ MOODBOARD_LINK_FETCH: 'false' })).toThrow(MoodboardConfigError);
    expect(() => readMoodboardConfig({ MOODBOARD_LINK_FETCH: 'OFF' })).toThrow(/"on" or "off"/);
  });

  it('refuses the test origin under NODE_ENV=production', () => {
    expect(() => readMoodboardConfig({ MOODBOARD_FETCH_TEST_ORIGIN: 'http://127.0.0.1:4599', NODE_ENV: 'production' }))
      .toThrow(/never be set in production/);
    expect(readMoodboardConfig({ MOODBOARD_FETCH_TEST_ORIGIN: 'http://127.0.0.1:4599' }).fetchTestOrigin?.port).toBe('4599');
  });
});
