/**
 * ONE SMALL LOCAL SERVER STANDING IN FOR THE OUTSIDE WORLD.
 *
 * The API reaches it through MOODBOARD_FETCH_TEST_ORIGIN: every request for an
 * allowed host arrives here over plain http, with the host it was meant for in
 * `X-Original-Host`. This file decides what to serve from that header and the
 * path. It is a server the app really talks to, not an interception.
 *
 * Pinterest pages, shaped like the real one (og:image, og:title, and an
 * ld+json SocialMediaPosting with author.name):
 *
 *   www.pinterest.com /pin/<digits>/          a pin page whose image is
 *                                             i.pinimg.com/736x/fake/<digits>.png
 *   www.pinterest.com /pin/9000000002/        a pin page with NO image
 *   pin.it /P<digits>                         308 -> api.pinterest.com/url_shortener/P<digits>/redirect/
 *   api.pinterest.com /url_shortener/P<d>/redirect/   302 -> the pin
 *   pin.it /<anything else>                   the two hops, ending on the home page
 *   i.pinimg.com /originals/...               404, so the size fallback is exercised
 *   i.pinimg.com /736x/fake/<digits>.png      a PNG whose colour comes from <digits>
 */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';

const PORT = Number(process.env['FAKE_SOURCES_PORT'] ?? 3102);
export const NO_IMAGE_PIN = '9000000002';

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

/** A flat PNG whose colour is derived from `seed`, so each pin is its own picture. */
function png(seed: string, w = 48, h = 64): Buffer {
  const d = createHash('sha256').update(seed).digest();
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x += 1) {
    row[1 + x * 3] = d[0] ?? 0;
    row[2 + x * 3] = d[1] ?? 0;
    row[3 + x * 3] = d[2] ?? 0;
  }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function pinPage(pinId: string): string {
  const withImage = pinId !== NO_IMAGE_PIN;
  const ld = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'SocialMediaPosting',
    author: { '@type': 'Person', name: `Fake Creator ${pinId}` },
  });
  return '<!DOCTYPE html><html><head>'
    + `<meta property="og:title" content="Fake pin ${pinId} &amp; its collar">`
    + (withImage ? `<meta property="og:image" content="https://i.pinimg.com/736x/fake/${pinId}.png">` : '')
    + `<script type="application/ld+json">${ld}</script>`
    + '</head><body></body></html>';
}

const server = createServer((req, res) => {
  const host = String(req.headers['x-original-host'] ?? '');
  const path = (req.url ?? '/').split('?')[0] ?? '/';
  const send = (status: number, headers: Record<string, string>, body: string | Buffer = ''): void => {
    res.writeHead(status, headers);
    res.end(body);
  };

  if (host === 'www.pinterest.com') {
    const pin = /^\/pin\/(\d+)\/$/.exec(path);
    if (pin?.[1] !== undefined) return send(200, { 'content-type': 'text/html' }, pinPage(pin[1]));
    return send(200, { 'content-type': 'text/html' }, '<html><head><title>Pinterest</title></head></html>');
  }
  if (host === 'pin.it') {
    const code = path.slice(1);
    return send(308, { location: `https://api.pinterest.com/url_shortener/${code}/redirect/` });
  }
  if (host === 'api.pinterest.com') {
    const short = /^\/url_shortener\/([A-Za-z0-9]+)\/redirect\/$/.exec(path);
    const pinId = /^P(\d+)$/.exec(short?.[1] ?? '')?.[1];
    return send(302, { location: pinId === undefined ? 'https://www.pinterest.com/' : `https://www.pinterest.com/pin/${pinId}/` });
  }
  if (host === 'i.pinimg.com') {
    const image = /^\/736x\/fake\/(\d+)\.png$/.exec(path);
    if (image?.[1] !== undefined) return send(200, { 'content-type': 'image/png' }, png(image[1]));
    return send(404, { 'content-type': 'text/plain' }, 'not found');
  }
  return send(404, { 'content-type': 'text/plain' }, `fake-sources: nothing for ${host}${path}`);
});

server.listen(PORT, () => {
  process.stdout.write(`fake-sources listening on ${PORT}\n`);
});
