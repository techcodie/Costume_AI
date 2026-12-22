/**
 * ONE ASSISTANT, MANY WEBSITES (0242), the web's pure rules: which routes the chat corner asks for a website, what
 * the embed window accepts from the page that framed it, who may frame it (lib/csp.ts), and the Websites tab's
 * helpers (components/cms/assistant/model.ts).
 */
import { describe, expect, it } from 'vitest';

import { assistantRoutes, fromHost, hostOrigin, type AssistantSite } from '../lib/assistant-site';
import { contentSecurityPolicy, isFramingOrigin } from '../lib/csp';
import { atWebsite, embedLine, emptyLibraryLine, originsText, readOrigins, siteApi } from '../components/cms/assistant/model';

const SITE_ID = `site_${'a1'.repeat(16)}`;
const site = (hostPath = '/'): AssistantSite => ({ publicId: SITE_ID, hostPath, follow: () => undefined, close: () => undefined });

describe('the chat corner’s routes', () => {
  it('are this app’s own with no website, as they always were', () => {
    expect(assistantRoutes(null)).toEqual({ config: '/api/assistant/config?path=', chat: '/api/assistant/chat' });
  });

  it('are the website’s, by its public id, when the corner is drawn for one', () => {
    expect(assistantRoutes(site())).toEqual({ config: `/api/sites/${SITE_ID}/settings?path=`, chat: `/api/sites/${SITE_ID}/messages` });
  });

  it('do not change with the page, so a hook that depends on them reads again only for another website', () => {
    expect(assistantRoutes(site('/a'))).toEqual(assistantRoutes(site('/b')));
  });
});

describe('what the embed window reads from the website’s page', () => {
  it('is an open with a pathname, and nothing else', () => {
    expect(fromHost({ type: 'costumeai:open', path: '/sneakers/trail' })).toEqual({ type: 'costumeai:open', path: '/sneakers/trail' });
    expect(fromHost({ type: 'costumeai:open', path: 'https://elsewhere.example.org/' }), 'a full address is not a path').toBeNull();
    expect(fromHost({ type: 'costumeai:open', path: `/${'a'.repeat(2000)}` }), 'too long').toBeNull();
    expect(fromHost({ type: 'costumeai:navigate', href: '/x' }), 'the page does not tell the window where to go').toBeNull();
    expect(fromHost({ type: 'costumeai:open' })).toBeNull();
    expect(fromHost('costumeai:open')).toBeNull();
    expect(fromHost(null)).toBeNull();
  });

  it('comes from an http(s) origin named exactly, or the window talks to nobody', () => {
    expect(hostOrigin('https://shop.example.com')).toBe('https://shop.example.com');
    expect(hostOrigin('http://127.0.0.1:4599')).toBe('http://127.0.0.1:4599');
    expect(hostOrigin('https://shop.example.com/page'), 'a page, not an origin').toBeNull();
    expect(hostOrigin('javascript:alert(1)')).toBeNull();
    expect(hostOrigin('*')).toBeNull();
    expect(hostOrigin('')).toBeNull();
    expect(hostOrigin(null)).toBeNull();
  });
});

describe('who may frame a page', () => {
  const config = { storageOrigin: null, testOrigin: null, development: false, nonce: 'bm9uY2U=' };
  const ancestors = (policy: string): string => policy.split('; ').find((d) => d.startsWith('frame-ancestors')) ?? '';

  it('is this app alone, for every page but a website’s chat', () => {
    expect(ancestors(contentSecurityPolicy(config))).toBe("frame-ancestors 'self'");
    expect(ancestors(contentSecurityPolicy({ ...config, frameAncestors: [] }))).toBe("frame-ancestors 'self'");
  });

  it('adds the website’s own origins for its chat', () => {
    expect(ancestors(contentSecurityPolicy({ ...config, frameAncestors: ['https://shop.example.com', 'http://localhost:4599'] })))
      .toBe("frame-ancestors 'self' https://shop.example.com http://localhost:4599");
  });

  it('never lets a value through that is not an origin, whatever reached it', () => {
    const odd = ['*', "'none'", 'https://shop.example.com; script-src *', 'https://shop.example.com/', 'http://shop.example.com', 'data:', 'HTTPS://SHOP.EXAMPLE.COM'];
    for (const o of odd) expect(isFramingOrigin(o), o).toBe(false);
    expect(ancestors(contentSecurityPolicy({ ...config, frameAncestors: odd }))).toBe("frame-ancestors 'self'");
  });
});

describe('the Websites tab', () => {
  it('names the picked website on every route, after any query already there', () => {
    expect(atWebsite('/api/admin/cms/assistant', 'w1')).toBe('/api/admin/cms/assistant?website=w1');
    expect(atWebsite('/api/admin/cms/assistant/try?x=1', 'w 1')).toBe('/api/admin/cms/assistant/try?x=1&website=w%201');
  });

  it('writes the embed line and the API address from this app’s address and the public id', () => {
    expect(embedLine('https://studio.example', SITE_ID)).toBe(`<script src="https://studio.example/embed.js" data-site="${SITE_ID}" async></script>`);
    expect(siteApi('https://studio.example', SITE_ID)).toBe(`https://studio.example/api/sites/${SITE_ID}`);
  });

  it('reads origins one a line, or split by commas and spaces, and writes them back one a line', () => {
    expect(readOrigins(' https://a.example\n\nhttps://b.example, http://localhost:3000  ')).toEqual(['https://a.example', 'https://b.example', 'http://localhost:3000']);
    expect(readOrigins('   ')).toEqual([]);
    expect(originsText(['https://a.example', 'https://b.example'])).toBe('https://a.example\nhttps://b.example');
  });

  it('says another website’s chat has nothing to answer from, and offers it no help guides, which are this app’s', () => {
    const line = emptyLibraryLine({
      settings: { onSite: true }, corner: { projectId: 'p9', stocked: false }, projects: [{ id: 'p9', name: 'Sample shop' }],
      website: { home: false, name: 'Sample shop' },
    });
    expect(line).toBe('The assistant is on, but nothing in Sample shop is searchable yet, so Sample shop’s chat has nothing to answer from. Add data to Sample shop.');
    expect(line).not.toMatch(/help guide/);
  });

  it('keeps this app’s own line for this app’s website', () => {
    const line = emptyLibraryLine({
      settings: { onSite: true }, corner: { projectId: 'p1', stocked: false }, projects: [{ id: 'p1', name: 'CostumeAI Studio' }],
      website: { home: true, name: 'Costume AI' },
    });
    expect(line).toMatch(/members still see the help guide/);
  });
});
