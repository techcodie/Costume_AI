/**
 * A REAL LOCAL HTTP SERVER standing in for Pinterest, reached through the
 * importer's test origin. It answers by `X-Original-Host` plus path, so one
 * server plays www.pinterest.com, pin.it, api.pinterest.com and i.pinimg.com.
 *
 * Not a mock of the app: the importer's real network code makes real HTTP
 * requests to it.
 */
import { createServer, type ServerResponse } from 'node:http';
import { deflateSync } from 'node:zlib';
import type { AddressInfo } from 'node:net';

export interface FakeAnswer {
  status?: number;
  headers?: Record<string, string>;
  body?: Buffer | string;
  /** Accept the request and never answer. */
  hang?: boolean;
}

export interface FakeServer {
  origin: URL;
  /** `host path` of every request, in order. */
  hits: string[];
  close: () => Promise<void>;
}

export async function startFake(
  answer: (host: string, path: string) => FakeAnswer | undefined,
): Promise<FakeServer> {
  const hits: string[] = [];
  const server = createServer((req, res: ServerResponse) => {
    const host = String(req.headers['x-original-host'] ?? '');
    const path = req.url ?? '/';
    hits.push(`${host} ${path}`);
    const a = answer(host, path) ?? { status: 404, body: 'not found' };
    if (a.hang === true) return;
    res.writeHead(a.status ?? 200, a.headers ?? {});
    res.end(a.body ?? '');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: new URL(`http://127.0.0.1:${port}`),
    hits,
    close: () => new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}

/* ── a solid-colour PNG, built in memory ── */

const CRC_TABLE = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function png(w: number, h: number, rgb: readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x += 1) {
    row[1 + x * 3] = rgb[0];
    row[2 + x * 3] = rgb[1];
    row[3 + x * 3] = rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A pin page shaped like the real one: og:image, og:title, and an ld+json
 * SocialMediaPosting with author.name. */
export function pinPage(opts: { image?: string | null; title?: string; author?: string; padding?: number }): string {
  const ld = opts.author === undefined ? '' : `<script data-test-id="leaf-snippet" type="application/ld+json">${
    JSON.stringify({
      '@context': 'https://schema.org', '@type': 'SocialMediaPosting',
      author: { '@type': 'Person', name: opts.author },
    })}</script>`;
  return '<!DOCTYPE html><html><head>'
    + `${' '.repeat(opts.padding ?? 0)}`
    + (opts.title === undefined ? '' : `<meta property="og:title" content="${opts.title}">`)
    + (opts.image === undefined || opts.image === null ? '' : `<meta property="og:image" content="${opts.image}"/>`)
    + `${ld}</head><body></body></html>`;
}
