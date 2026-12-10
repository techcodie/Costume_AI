/**
 * PICTURE ADDRESSES, MANY AT ONCE (10 Dec) — lib/files.ts `fileUrl`.
 *
 * A page of thumbnails asked for each picture's address separately. What is
 * pinned: asks made in the same moment go out as one request; every id gets an
 * answer (an address or a sentence), never silence; an address is reused only
 * while it is young and only when the server says it may be; `fresh` always
 * asks again; a failed many-at-once request falls back to one per file; and a
 * request never carries more ids than the API accepts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Call = { url: string; ids: string[] | null };
let calls: Call[] = [];
let batchStatus = 200;
const reusable = new Set<string>(['a', 'b', 'c']);
const known = (id: string) => !id.startsWith('missing');

function answer(url: string, init?: RequestInit): Response {
  const ids = init?.body === undefined ? null : (JSON.parse(String(init.body)) as { ids: string[] }).ids;
  calls.push({ url, ids });
  if (url === '/api/files/urls') {
    if (batchStatus !== 200) return new Response(JSON.stringify({ error: 'down' }), { status: batchStatus });
    const urls: Record<string, { url: string; reusable: boolean }> = {};
    const errors: Record<string, string> = {};
    for (const id of ids ?? []) {
      if (known(id)) urls[id] = { url: `https://store/${id}?n=${calls.length}`, reusable: reusable.has(id) || id.startsWith('many') };
      else errors[id] = 'file not found';
    }
    return new Response(JSON.stringify({ urls, errors }), { status: 200 });
  }
  const one = /^\/api\/files\/([^/]+)\/url$/.exec(url);
  const id = decodeURIComponent(one?.[1] ?? '');
  if (!known(id)) return new Response(JSON.stringify({ error: 'file not found' }), { status: 404 });
  return new Response(JSON.stringify({ url: `https://store/${id}?single` }), { status: 200 });
}

async function load(): Promise<typeof import('../lib/files')> {
  vi.resetModules();
  return import('../lib/files');
}

beforeEach(() => {
  calls = [];
  batchStatus = 200;
  vi.stubGlobal('window', {});
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => answer(url, init)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fileUrl', () => {
  it('asks for every picture of one moment in ONE request, and answers each', async () => {
    const { fileUrl } = await load();
    const got = await Promise.all([fileUrl('a'), fileUrl('b'), fileUrl('missing-1'), fileUrl('a')]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({ url: '/api/files/urls', ids: ['a', 'b', 'missing-1'] });
    expect(got[0]).toEqual({ url: 'https://store/a?n=1' });
    expect(got[1]).toEqual({ url: 'https://store/b?n=1' });
    expect(got[2]).toEqual({ error: 'file not found' });
    expect(got[3]).toEqual(got[0]);
  });

  it('reuses a young address, asks again once it is old, and `fresh` always asks', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    const { fileUrl } = await load();
    const first = await fileUrl('a');
    expect(await fileUrl('a')).toEqual(first);
    expect(calls).toHaveLength(1);

    const fresh = await fileUrl('a', { fresh: true });
    expect(calls).toHaveLength(2);
    expect(fresh).not.toEqual(first);

    vi.setSystemTime(new Date('2026-12-10T12:00:41Z'));
    await fileUrl('a');
    expect(calls).toHaveLength(3);
  });

  it('never reuses an address the server marks as not reusable (an identity document)', async () => {
    const { fileUrl } = await load();
    await fileUrl('kyc-1');
    await fileUrl('kyc-1');
    expect(calls.map((c) => c.ids)).toEqual([['kyc-1'], ['kyc-1']]);
  });

  it('falls back to one request per file when the many-at-once request fails', async () => {
    batchStatus = 502;
    const { fileUrl } = await load();
    const got = await Promise.all([fileUrl('a'), fileUrl('missing-2')]);
    expect(calls.map((c) => c.url)).toEqual(['/api/files/urls', '/api/files/a/url', '/api/files/missing-2/url']);
    expect(got).toEqual([{ url: 'https://store/a?single' }, { error: 'file not found' }]);
  });

  it('splits a page of more than 100 pictures into requests of at most 100', async () => {
    const { fileUrl } = await load();
    const ids = Array.from({ length: 150 }, (_, i) => `many-${i}`);
    const got = await Promise.all(ids.map((id) => fileUrl(id)));
    expect(calls.map((c) => c.ids?.length)).toEqual([100, 50]);
    expect(got.filter((g) => 'url' in g)).toHaveLength(150);
  });

  it('on the server (no window) asks for the one file directly', async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => answer(url, init)));
    const { fileUrl } = await load();
    expect(await fileUrl('a')).toEqual({ url: 'https://store/a?single' });
    expect(calls.map((c) => c.url)).toEqual(['/api/files/a/url']);
  });
});
