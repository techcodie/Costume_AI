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
 *   i.pinimg.com /<size>/fake|pfake/<digits>.png   a PNG whose colour comes from <digits>
 *
 * Pinterest's OWN API, for Pinterest connect (no X-Original-Host: the API's
 * PINTEREST_API_BASE and PINTEREST_OAUTH_URL point here directly):
 *
 *   GET  /oauth/                    the authorisation page: redirects straight
 *                                   back to redirect_uri with a code and the state
 *   POST /v5/oauth/token            requires HTTP Basic auth; the code grant and
 *                                   the refresh grant, which returns a NEW
 *                                   refresh token every time and refuses a used one
 *   GET  /v5/user_account, /v5/boards, /v5/boards/{id}, /v5/boards/{id}/pins, /v5/pins/{id}
 *                                   a board's pins are paged by page_size (default 25)
 *                                   and a bookmark, as Pinterest pages them. Board
 *                                   81009 holds 30 pins over two pages and is NOT in
 *                                   the /v5/boards list, so the lists other specs
 *                                   count do not change; a spec reaches it through a
 *                                   studio board already imported from it
 *   GET  /__fake/next/<status>      the next API call answers 401, 403
 *                                   PINNER_DATA_ACCESS_DENIED, 429 or 500
 *   GET  /display/<id>.png          the picture the browser shows while browsing,
 *                                   so a test never reaches the real Pinterest
 *
 * Shiprocket's API, for Courier Partners (no X-Original-Host: the API's
 * SHIPROCKET_API_BASE points here). Paths and fields from Shiprocket's
 * documentation; every call but the sign-in needs a token this fake issued:
 *
 *   POST /v1/external/auth/login, /auth/logout
 *   GET  /v1/external/settings/company/pickup
 *   POST /v1/external/orders/create/adhoc, /courier/assign/awb, /courier/generate/pickup,
 *        /manifests/generate, /courier/generate/label
 *   GET  /v1/external/courier/track/awb/<awb>
 *   POST /__fake/shiprocket/next     {path, status, body}: the next call to that path answers so
 *   GET  /__fake/shiprocket/docs/<name>.pdf   the label and manifest a booking links to
 *
 * A page whose link is pasted in the chat (0248, apps/api/src/assistant/pasted-link.ts):
 *
 *   pages.example /care           an HTML page with a title, a menu, a script and two paragraphs
 *   pages.example /members        401: it needs a sign-in
 *   pages.example /brochure.pdf   a PDF: it is not a web page
 */
import { createServer } from 'node:http';
import { createHash, createHmac } from 'node:crypto';
import { deflateSync } from 'node:zlib';

const PORT = Number(process.env['FAKE_SOURCES_PORT'] ?? 3102);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const APP_ID = process.env['FAKE_PINTEREST_APP_ID'] ?? 'fake-app-id';
const APP_SECRET = process.env['FAKE_PINTEREST_APP_SECRET'] ?? 'fake-app-secret';

const api = {
  access: new Set<string>(),
  refresh: new Set<string>(),
  next: null as number | null,
  counter: 0,
};

function issueTokens(): Record<string, unknown> {
  api.counter += 1;
  const access = `pina_fake_${api.counter}_${createHash('sha256').update(String(Math.random())).digest('hex').slice(0, 8)}`;
  const refresh = `pinr_fake_${api.counter}_${createHash('sha256').update(String(Math.random())).digest('hex').slice(0, 8)}`;
  api.access.add(access);
  api.refresh.add(refresh);
  return {
    access_token: access, refresh_token: refresh, response_type: 'authorization_code', token_type: 'bearer',
    expires_in: 2592000, refresh_token_expires_in: 5184000, scope: 'boards:read,pins:read,user_accounts:read',
  };
}

function fakePin(id: string): Record<string, unknown> {
  return {
    id, title: `Pinned coat ${id}`, link: null,
    media: { media_type: 'image', images: {
      '150x150': { width: 150, height: 150, url: `${ORIGIN}/display/${id}.png` },
      '600x': { width: 600, height: 800, url: `${ORIGIN}/display/${id}.png` },
      '1200x': { width: 1200, height: 1600, url: `https://i.pinimg.com/1200x/pfake/${id}.png` },
    } },
  };
}

const PEXELS_KEY = process.env['FAKE_PEXELS_KEY'] ?? 'fake-pexels-key';
function fakeStock(id: number): Record<string, unknown> {
  return {
    id, width: 3000, height: 4000, alt: `Velvet cape ${id}`,
    url: `https://www.pexels.com/photo/velvet-cape-${id}/`,
    photographer: 'Fake Photographer', photographer_url: 'https://www.pexels.com/@fake-photographer',
    src: { original: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.png`, medium: `${ORIGIN}/display/${id}.png` },
  };
}

/** Freepik's Magnific API (Update 5, Prompt 10e): the key in x-magnific-api-key. */
const FREEPIK_KEY = process.env['FAKE_FREEPIK_KEY'] ?? 'fake-freepik-key';
function fakeFreepik(id: number): Record<string, unknown> {
  return {
    id, title: `Silk saree drape ${id}`, url: `https://www.freepik.com/free-photo/silk-saree-drape_${id}.htm`,
    licenses: [{ type: 'freemium', url: `https://www.freepik.com/profile/license/pdf/${id}?lang=en` }],
    image: { type: 'photo', orientation: 'vertical', source: { url: `${ORIGIN}/display/${id}.png`, key: 'large', size: '626x417' } },
    author: { id: 9, name: 'Fake Frames', slug: 'fake-frames' },
  };
}

const BOARD_PINS: Record<string, string[]> = {
  '81001': ['8100101', '8100102'], '81002': ['8100201'],
  '81009': Array.from({ length: 30 }, (_, i) => `81009${String(i + 1).padStart(2, '0')}`),
};
const BOARD_NAMES: Record<string, string> = { '81001': 'Coats and capes', '81002': 'Hats', '81009': 'Long capes' };
/** One page of a board's pins: `page_size` of them from the bookmark's offset, and the next bookmark while any are left. */
function pinsPage(boardId: string, query: URLSearchParams): Record<string, unknown> {
  const all = BOARD_PINS[boardId] ?? [];
  const size = Math.min(250, Math.max(1, Number(query.get('page_size') ?? '25') || 25));
  const from = Number(/^p(\d+)$/.exec(query.get('bookmark') ?? '')?.[1] ?? '0');
  const next = from + size;
  return { items: all.slice(from, next).map(fakePin), bookmark: next < all.length ? `p${next}` : null };
}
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

/* ── Razorpay (Update 5, Prompt 11; 0192): Plans, Subscriptions, Orders, Checkout and the webhook, faked ──
 *
 * The API reaches this as RAZORPAY_API_BASE and the page loads
 * `/v1/checkout.js` from here as RAZORPAY_CHECKOUT_URL. The fake checkout
 * "pays" by asking this server to activate the subscription, or to pay the
 * order; the server signs the payment for the handler with the key secret
 * (`payment_id|subscription_id`, or `order_id|payment_id`), and delivers a
 * signed `subscription.charged` or `order.paid` to the API's webhook, as
 * Razorpay would. Since 0192 the API makes a Razorpay plan per price
 * (POST /v1/plans) and a Razorpay order per one-off payment (POST /v1/orders).
 */
const RZP_KEY_ID = process.env['FAKE_RAZORPAY_KEY_ID'] ?? 'rzp_test_e2e';
const RZP_KEY_SECRET = process.env['FAKE_RAZORPAY_KEY_SECRET'] ?? 'e2e-razorpay-key-secret';
const RZP_WEBHOOK_SECRET = process.env['FAKE_RAZORPAY_WEBHOOK_SECRET'] ?? 'e2e-razorpay-webhook-secret';
const RZP_WEBHOOK_URL = process.env['FAKE_RAZORPAY_WEBHOOK_URL'] ?? '';
const rzpSubs = new Map<string, { id: string; plan_id: string; status: string; customer_id: string | null; current_start: number | null; current_end: number | null }>();
const rzpPlans = new Map<string, { id: string; period: string; amount: number }>();
const rzpOrders = new Map<string, { id: string; amount: number; currency: string; status: string }>();
let rzpPayments = 0;
const rzpSign = (secret: string, message: string): string => createHmac('sha256', secret).update(message).digest('hex');

const CHECKOUT_JS = `window.Razorpay = function (options) {
  var handlers = {};
  this.on = function (event, fn) { handlers[event] = fn; };
  this.open = function () {
    var order = typeof options.order_id === 'string';
    fetch(${JSON.stringify(ORIGIN)} + (order ? '/__fake/razorpay/pay-order' : '/__fake/razorpay/pay'), { method: 'POST', body: order ? options.order_id : options.subscription_id })
      .then(function (r) { return r.json(); })
      .then(function (paid) {
        if (paid.error) { if (handlers['payment.failed']) handlers['payment.failed']({ error: { description: paid.error } }); return; }
        if (order) options.handler({ razorpay_payment_id: paid.payment_id, razorpay_order_id: options.order_id, razorpay_signature: paid.signature });
        else options.handler({ razorpay_payment_id: paid.payment_id, razorpay_subscription_id: options.subscription_id, razorpay_signature: paid.signature });
      });
  };
};`;

async function razorpay(req: import('node:http').IncomingMessage, path: string, json: (status: number, body: unknown, headers?: Record<string, string>) => void, send: (status: number, headers: Record<string, string>, body?: string | Buffer) => void): Promise<boolean> {
  if (path === '/v1/checkout.js') { send(200, { 'content-type': 'text/javascript' }, CHECKOUT_JS); return true; }
  const chunks: Buffer[] = [];
  if (path === '/__fake/razorpay/pay' && req.method === 'POST') {
    for await (const c of req) chunks.push(c as Buffer);
    const sub = rzpSubs.get(Buffer.concat(chunks).toString('utf8'));
    const cors = { 'access-control-allow-origin': '*' };
    if (sub === undefined) { json(404, { error: 'no such subscription' }, cors); return true; }
    const now = Math.floor(Date.now() / 1000);
    Object.assign(sub, { status: 'active', customer_id: 'cust_E2e0001', current_start: now, current_end: now + 30 * 86400 });
    rzpPayments += 1;
    const paymentId = `pay_E2e${String(rzpPayments).padStart(5, '0')}`;
    const amounts: Record<string, number> = { plan_E2ePlus: 117882, plan_E2eGold: 353882, plan_E2ePlatinum: 707882 };
    for (const [id, plan] of rzpPlans) amounts[id] = plan.amount;
    if (rzpPlans.get(sub.plan_id)?.period === 'yearly') sub.current_end = now + 365 * 86400;
    if (RZP_WEBHOOK_URL !== '') {
      const body = JSON.stringify({
        entity: 'event', account_id: 'acc_E2e', event: 'subscription.charged', contains: ['subscription', 'payment'],
        payload: { subscription: { entity: { entity: 'subscription', ...sub } }, payment: { entity: { entity: 'payment', id: paymentId, amount: amounts[sub.plan_id] ?? 0, currency: 'INR', status: 'captured' } } },
        created_at: now,
      });
      await fetch(RZP_WEBHOOK_URL, {
        method: 'POST', body,
        headers: { 'content-type': 'application/json', 'x-razorpay-signature': rzpSign(RZP_WEBHOOK_SECRET, body), 'x-razorpay-event-id': `evt_e2e_${paymentId}` },
      }).catch(() => null);
    }
    json(200, { payment_id: paymentId, signature: rzpSign(RZP_KEY_SECRET, `${paymentId}|${sub.id}`) }, cors);
    return true;
  }
  if (path === '/__fake/razorpay/pay-order' && req.method === 'POST') {
    for await (const c of req) chunks.push(c as Buffer);
    const order = rzpOrders.get(Buffer.concat(chunks).toString('utf8'));
    const cors = { 'access-control-allow-origin': '*' };
    if (order === undefined) { json(404, { error: 'no such order' }, cors); return true; }
    order.status = 'paid';
    rzpPayments += 1;
    const paymentId = `pay_E2e${String(rzpPayments).padStart(5, '0')}`;
    if (RZP_WEBHOOK_URL !== '') {
      const now = Math.floor(Date.now() / 1000);
      const body = JSON.stringify({
        entity: 'event', account_id: 'acc_E2e', event: 'order.paid', contains: ['payment', 'order'],
        payload: {
          payment: { entity: { entity: 'payment', id: paymentId, order_id: order.id, amount: order.amount, currency: order.currency, status: 'captured', method: 'upi' } },
          order: { entity: { entity: 'order', id: order.id, amount: order.amount, status: 'paid' } },
        },
        created_at: now,
      });
      await fetch(RZP_WEBHOOK_URL, {
        method: 'POST', body,
        headers: { 'content-type': 'application/json', 'x-razorpay-signature': rzpSign(RZP_WEBHOOK_SECRET, body), 'x-razorpay-event-id': `evt_e2e_${paymentId}` },
      }).catch(() => null);
    }
    json(200, { payment_id: paymentId, signature: rzpSign(RZP_KEY_SECRET, `${order.id}|${paymentId}`) }, cors);
    return true;
  }
  if (path === '/v1/plans' || path === '/v1/orders') {
    if (req.headers.authorization !== `Basic ${Buffer.from(`${RZP_KEY_ID}:${RZP_KEY_SECRET}`).toString('base64')}`) {
      json(401, { error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' } });
      return true;
    }
    for await (const c of req) chunks.push(c as Buffer);
    const text = Buffer.concat(chunks).toString('utf8');
    const body = (text === '' ? {} : JSON.parse(text)) as Record<string, unknown>;
    if (req.method === 'POST' && path === '/v1/plans') {
      const item = body['item'] as { amount?: unknown } | undefined;
      if ((body['period'] !== 'monthly' && body['period'] !== 'yearly') || typeof item?.amount !== 'number') {
        json(400, { error: { code: 'BAD_REQUEST_ERROR', description: 'The plan is not valid' } });
        return true;
      }
      const id = `plan_E2eMade${String(rzpPlans.size + 1).padStart(4, '0')}`;
      rzpPlans.set(id, { id, period: body['period'], amount: item.amount });
      json(200, { entity: 'plan', id, period: body['period'], interval: 1, item });
      return true;
    }
    if (req.method === 'POST' && path === '/v1/orders') {
      if (typeof body['amount'] !== 'number' || !Number.isInteger(body['amount']) || body['currency'] !== 'INR') {
        json(400, { error: { code: 'BAD_REQUEST_ERROR', description: 'The order is not valid' } });
        return true;
      }
      const id = `order_E2e${String(rzpOrders.size + 1).padStart(5, '0')}`;
      rzpOrders.set(id, { id, amount: body['amount'], currency: 'INR', status: 'created' });
      json(200, { entity: 'order', id, amount: body['amount'], currency: 'INR', status: 'created' });
      return true;
    }
    json(404, { error: { code: 'BAD_REQUEST_ERROR', description: 'no such route' } });
    return true;
  }
  if (!path.startsWith('/v1/subscriptions')) return false;
  if (req.headers.authorization !== `Basic ${Buffer.from(`${RZP_KEY_ID}:${RZP_KEY_SECRET}`).toString('base64')}`) {
    json(401, { error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' } });
    return true;
  }
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  const body = (text === '' ? {} : JSON.parse(text)) as Record<string, unknown>;
  if (req.method === 'POST' && path === '/v1/subscriptions') {
    const id = `sub_E2e${String(rzpSubs.size + 1).padStart(5, '0')}`;
    const sub = { id, plan_id: String(body['plan_id']), status: 'created', customer_id: null, current_start: null, current_end: null };
    rzpSubs.set(id, sub);
    json(200, { entity: 'subscription', ...sub });
    return true;
  }
  const m = /^\/v1\/subscriptions\/(sub_[A-Za-z0-9]+)(\/cancel)?$/.exec(path);
  const sub = m?.[1] === undefined ? undefined : rzpSubs.get(m[1]);
  if (sub === undefined) { json(400, { error: { code: 'BAD_REQUEST_ERROR', description: 'The id provided does not exist' } }); return true; }
  if (req.method === 'PATCH' && body['schedule_change_at'] === 'now') sub.plan_id = String(body['plan_id']);
  json(200, { entity: 'subscription', ...sub });
  return true;
}

/* ── Shiprocket (preview36 completion: Courier Partners' Shiprocket connection), faked ──
 *
 * The API's SHIPROCKET_API_BASE points here. The answers are the documented
 * ones (https://apidocs.shiprocket.in/), the refusals that arrive as HTTP 200
 * included; courier names and AWBs are plainly test values.
 */
const SR_EMAIL = process.env['FAKE_SHIPROCKET_EMAIL'] ?? 'api-user@e2e-studio.test';
const SR_PASSWORD = process.env['FAKE_SHIPROCKET_PASSWORD'] ?? 'e2e-shiprocket-api-password';
const sr = {
  tokens: new Set<string>(),
  orders: new Map<number, { srOrderId: number }>(),
  awbs: new Map<number, string>(),
  pickups: new Set<number>(),
  next: new Map<string, { status: number; body: unknown }>(),
  counter: 0,
};

async function shiprocket(req: import('node:http').IncomingMessage, path: string, json: (status: number, body: unknown) => void, send: (status: number, headers: Record<string, string>, body?: string | Buffer) => void): Promise<boolean> {
  if (!path.startsWith('/v1/external/') && !path.startsWith('/__fake/shiprocket/')) return false;
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>; } catch { body = {}; }
  if (path.startsWith('/__fake/shiprocket/docs/')) { send(200, { 'content-type': 'application/pdf' }, '%PDF-1.4\n% e2e label\n'); return true; }
  if (path === '/__fake/shiprocket/next' && req.method === 'POST') {
    sr.next.set(String(body['path']), { status: Number(body['status']), body: body['body'] });
    json(200, { armed: body['path'] });
    return true;
  }
  const armed = sr.next.get(path);
  if (armed !== undefined) { sr.next.delete(path); json(armed.status, armed.body); return true; }
  if (req.method === 'POST' && path === '/v1/external/auth/login') {
    if (body['email'] !== SR_EMAIL || body['password'] !== SR_PASSWORD) { json(400, { message: 'Invalid email and password combination', status_code: 400 }); return true; }
    const token = `eyJe2e.${createHash('sha256').update(String(Math.random())).digest('hex').slice(0, 24)}.${(sr.counter += 1)}`;
    sr.tokens.add(token);
    json(200, { token });
    return true;
  }
  if (!sr.tokens.has((req.headers.authorization ?? '').replace(/^Bearer /, ''))) { json(401, { message: 'Token has expired', status_code: 401 }); return true; }
  const first = (v: unknown): number | null => (Array.isArray(v) && typeof v[0] === 'number' ? v[0] : typeof v === 'number' ? v : null);
  if (req.method === 'POST' && path === '/v1/external/auth/logout') { json(200, {}); return true; }
  if (req.method === 'GET' && path === '/v1/external/settings/company/pickup') {
    json(200, { data: { shipping_address: [
      { id: 101, pickup_location: 'E2E Workshop', address: 'Unit 4, Test Road', city: 'Mumbai', state: 'Maharashtra', country: 'India', pin_code: '400065', status: 2 },
    ], allow_more: 'true', company_name: 'E2E STUDIO', recent_addresses: [] } });
    return true;
  }
  if (req.method === 'POST' && path === '/v1/external/orders/create/adhoc') {
    sr.counter += 1;
    const srShipmentId = 5100 + sr.counter;
    sr.orders.set(srShipmentId, { srOrderId: 8100 + sr.counter });
    json(200, { order_id: 8100 + sr.counter, shipment_id: srShipmentId, status: 'NEW', status_code: 1, awb_code: null, courier_company_id: null, courier_name: null });
    return true;
  }
  if (req.method === 'POST' && path === '/v1/external/courier/assign/awb') {
    const id = first(body['shipment_id']);
    if (id === null || !sr.orders.has(id)) { json(400, { message: 'Invalid shipment id', status_code: 400 }); return true; }
    const awb = `E2E${id}`;
    sr.awbs.set(id, awb);
    json(200, { awb_assign_status: 1, response: { data: { courier_company_id: 1, awb_code: awb, shipment_id: id, order_id: sr.orders.get(id)?.srOrderId, courier_name: 'E2E Test Courier' } } });
    return true;
  }
  if (req.method === 'POST' && path === '/v1/external/courier/generate/pickup') {
    const id = first(body['shipment_id']);
    if (id === null || !sr.awbs.has(id)) { json(400, { message: 'Invalid shipment id', status_code: 400 }); return true; }
    sr.pickups.add(id);
    json(200, { pickup_status: 1, response: { pickup_scheduled_date: '2026-11-24 12:00:00', pickup_token_number: `Reference No: E2E_${id}`, status: 3, data: 'Pickup is confirmed' } });
    return true;
  }
  if (req.method === 'POST' && path === '/v1/external/manifests/generate') {
    const id = first(body['shipment_id']);
    json(200, id !== null && sr.pickups.has(id) ? { status: 1, manifest_url: `${ORIGIN}/__fake/shiprocket/docs/manifest-${id}.pdf` } : { status: 1, manifest_url: '' });
    return true;
  }
  if (req.method === 'POST' && path === '/v1/external/courier/generate/label') {
    const id = first(body['shipment_id']);
    if (id === null || !sr.awbs.has(id)) { json(200, { label_created: 0, not_created: [], response: 'No valid shipment ids to print label' }); return true; }
    json(200, { label_created: 1, label_url: `${ORIGIN}/__fake/shiprocket/docs/label-${id}.pdf`, response: 'Label has been created and uploaded successfully!', not_created: [] });
    return true;
  }
  const track = /^\/v1\/external\/courier\/track\/awb\/([^/]+)$/.exec(path);
  if (req.method === 'GET' && track?.[1] !== undefined) {
    const awb = decodeURIComponent(track[1]);
    if (![...sr.awbs.values()].includes(awb)) { json(200, { tracking_data: { track_status: 0, error: 'Aahh! There is no activities found in our DB. Please have some patience it will be updated soon.' } }); return true; }
    json(200, { tracking_data: {
      track_status: 1, shipment_status: 18,
      shipment_track: [{ awb_code: awb, current_status: 'In Transit', courier_name: 'E2E Test Courier', delivered_date: null, edd: null }],
      shipment_track_activities: [
        { date: '2026-11-24 18:02:00', status: 'IT', activity: 'In Transit - Shipment added in bag', location: 'Mumbai hub', 'sr-status': '18', 'sr-status-label': 'IN TRANSIT' },
        { date: '2026-11-24 13:50:00', status: 'PUD', activity: 'Picked up', location: 'Workshop', 'sr-status': '42', 'sr-status-label': 'PICKED UP' },
      ],
      etd: '2026-11-26 19:28:00',
    } });
    return true;
  }
  json(404, { message: '404 Not Found', status_code: 404 });
  return true;
}

/**
 * THE BRAND FILES ON OBJECT STORAGE, FAKED (Update 5, Prompt 18.3). The
 * sign-in's video lives at `brand/hero-<version>.webm` on object storage,
 * never in the repository, so the suite's web server is pointed here instead
 * (playwright.config.ts). A spec PUTs the bytes it made (a short WebM recorded
 * in the browser) and the poster is drawn on request; until a spec has put a
 * video, the address answers 404 — which is the "video will not load" path,
 * and the page then draws its canvas reel. Range requests are answered, as a
 * real object store answers a <video>.
 */
const brand = new Map<string, { type: string; body: Buffer }>();

async function brandFile(
  req: import('node:http').IncomingMessage,
  path: string,
  send: (status: number, headers: Record<string, string>, body?: string | Buffer) => void,
): Promise<boolean> {
  const name = /^\/brand\/([a-z0-9-]+\.(?:webm|mp4|png))$/.exec(path)?.[1];
  if (name === undefined) return false;
  if (req.method === 'PUT') {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    brand.set(name, { type: String(req.headers['content-type'] ?? 'application/octet-stream'), body: Buffer.concat(chunks) });
    send(201, { 'content-type': 'text/plain' }, 'stored');
    return true;
  }
  if (req.method === 'DELETE') { brand.delete(name); send(204, {}); return true; }
  if (name.endsWith('-poster.png')) { send(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable' }, png(name, 160, 90)); return true; }
  const file = brand.get(name);
  if (file === undefined) { send(404, { 'content-type': 'text/plain' }, 'no such brand file'); return true; }
  const range = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range ?? ''));
  const headers = { 'content-type': file.type, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable' };
  if (range === null) { send(200, { ...headers, 'content-length': String(file.body.length) }, file.body); return true; }
  const start = Number(range[1]);
  const end = range[2] === '' ? file.body.length - 1 : Math.min(Number(range[2]), file.body.length - 1);
  if (start >= file.body.length) { send(416, { 'content-range': `bytes */${file.body.length}` }); return true; }
  send(206, { ...headers, 'content-range': `bytes ${start}-${end}/${file.body.length}`, 'content-length': String(end - start + 1) }, file.body.subarray(start, end + 1));
  return true;
}

/** The web-search key the suite's API is given (playwright.config.ts). A test value. */
const BRAVE_KEY = process.env['FAKE_BRAVE_KEY'] ?? 'fake-brave-key';

const server = createServer((req, res) => { void handle(req, res); });

async function handle(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<void> {
  const host = String(req.headers['x-original-host'] ?? '');
  const path = (req.url ?? '/').split('?')[0] ?? '/';
  const query = new URL(req.url ?? '/', ORIGIN).searchParams;
  const send = (status: number, headers: Record<string, string>, body: string | Buffer = ''): void => {
    res.writeHead(status, headers);
    res.end(body);
  };
  const json = (status: number, body: unknown, headers: Record<string, string> = {}): void =>
    send(status, { 'content-type': 'application/json', ...headers }, JSON.stringify(body));

  if (host === '') {
    if (await shiprocket(req, path, json, send)) return;
    if (await razorpay(req, path, json, send)) return;
    if (await brandFile(req, path, send)) return;
    if (path === '/oauth/') {
      const back = new URL(query.get('redirect_uri') ?? `${ORIGIN}/`);
      back.searchParams.set('code', 'fake-code');
      back.searchParams.set('state', query.get('state') ?? '');
      return send(302, { location: back.toString() });
    }
    const control = /^\/__fake\/next\/(\d{3})$/.exec(path);
    if (control?.[1] !== undefined) { api.next = Number(control[1]); return json(200, { next: api.next }); }
    const display = /^\/display\/(\d+)\.png$/.exec(path);
    if (display?.[1] !== undefined) return send(200, { 'content-type': 'image/png' }, png(display[1], 60, 80));
    if (path === '/v5/oauth/token' && req.method === 'POST') {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const form = new URLSearchParams(Buffer.concat(chunks).toString());
      if (req.headers.authorization !== `Basic ${Buffer.from(`${APP_ID}:${APP_SECRET}`).toString('base64')}`) {
        return json(401, { code: 2, message: 'Authentication failed.' });
      }
      if (form.get('grant_type') === 'authorization_code') {
        return form.get('code') === 'fake-code' ? json(200, issueTokens()) : json(400, { code: 1, message: 'Invalid code' });
      }
      const presented = form.get('refresh_token') ?? '';
      if (form.get('grant_type') === 'refresh_token' && api.refresh.delete(presented)) return json(200, issueTokens());
      return json(400, { code: 1, message: 'Invalid refresh token' });
    }
    if (path.startsWith('/v1/resources')) {
      if (req.headers['x-magnific-api-key'] !== FREEPIK_KEY) return json(401, { message: 'unauthorized' });
      const download = /^\/v1\/resources\/(\d+)\/download$/.exec(path);
      if (download?.[1] !== undefined) return json(200, { data: { filename: `photo-${download[1]}.png`, url: `https://downloadscdn5.freepik.com/d/${download[1]}/photo.png` } });
      const ids = query.get('filters[ids]');
      if (ids !== null) return json(200, { data: [fakeFreepik(Number(ids))], meta: { current_page: 1, last_page: 1, total: 1 } });
      return json(200, { data: [fakeFreepik(7001), fakeFreepik(7002)], meta: { current_page: 1, last_page: 1, total: 2 } });
    }
    if (path.startsWith('/v1/')) {
      // Pexels: the key in Authorization; rate-limit headers on successes only.
      if (req.headers.authorization !== PEXELS_KEY) return json(401, { error: 'unauthorized' });
      if (api.next !== null) { const status = api.next; api.next = null; return json(status, { error: 'nope' }); }
      const limits = { 'x-ratelimit-limit': '200', 'x-ratelimit-remaining': '199', 'x-ratelimit-reset': '1792800000' };
      if (path === '/v1/search') {
        const q = query.get('query') ?? '';
        if (q === 'nothing') return json(200, { page: 1, per_page: 30, total_results: 0, photos: [] }, limits);
        return json(200, { page: 1, per_page: 30, total_results: 2, photos: [fakeStock(9001), fakeStock(9002)] }, limits);
      }
      const photo = /^\/v1\/photos\/(\d+)$/.exec(path);
      if (photo?.[1] !== undefined) return json(200, fakeStock(Number(photo[1])), limits);
      return json(404, { error: 'not found' });
    }
    if (path.startsWith('/v5/')) {
      if (api.next !== null) {
        const status = api.next;
        api.next = null;
        if (status === 403) return json(403, { code: 'PINNER_DATA_ACCESS_DENIED', message: 'Not allowed for this account' });
        if (status === 429) return json(429, { code: 8, message: 'Rate limited' });
        return json(status, { code: 1, message: 'Unavailable' });
      }
      if (!api.access.has((req.headers.authorization ?? '').replace(/^Bearer /, ''))) return json(401, { code: 2, message: 'Authentication failed.' });
      if (path === '/v5/user_account') return json(200, { username: 'fake_costume_maker', account_type: 'BUSINESS' });
      if (path === '/v5/boards') {
        return json(200, query.get('bookmark') === null
          ? { items: [{ id: '81001', name: 'Coats and capes', pin_count: 2 }], bookmark: 'boards-2' }
          : { items: [{ id: '81002', name: 'Hats', pin_count: 1 }], bookmark: null });
      }
      const boardMeta = /^\/v5\/boards\/(\d+)$/.exec(path);
      if (boardMeta?.[1] !== undefined) {
        const name = BOARD_NAMES[boardMeta[1]];
        return name === undefined ? json(404, { code: 3, message: 'Board not found.' }) : json(200, { id: boardMeta[1], name, pin_count: (BOARD_PINS[boardMeta[1]] ?? []).length });
      }
      const boardPins = /^\/v5\/boards\/(\d+)\/pins$/.exec(path);
      if (boardPins?.[1] !== undefined) return json(200, pinsPage(boardPins[1], query));
      const pin = /^\/v5\/pins\/(\d+)$/.exec(path);
      if (pin?.[1] !== undefined) return json(200, fakePin(pin[1]));
      return json(404, { code: 3, message: 'Not found' });
    }
  }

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
  if (host === 'downloadscdn5.freepik.com') {
    const photo = /^\/d\/(\d+)\/photo\.png$/.exec(path);
    if (photo?.[1] !== undefined) return send(200, { 'content-type': 'image/png' }, png(photo[1]));
  }
  if (host === 'images.pexels.com') {
    const stock = /^\/photos\/(\d+)\/pexels-photo-\d+\.png$/.exec(path);
    if (stock?.[1] !== undefined) return send(200, { 'content-type': 'image/png' }, png(stock[1]));
  }
  if (host === 'i.pinimg.com') {
    const image = /^\/(?!originals\/)[0-9a-z]+\/p?fake\/(\d+)\.png$/.exec(path);
    if (image?.[1] !== undefined) return send(200, { 'content-type': 'image/png' }, png(image[1]));
    return send(404, { 'content-type': 'text/plain' }, 'not found');
  }
  // Brave Search's Web Search API, for the research box's Web sources: the key in its header, two pages that name the question.
  if (host === 'api.search.brave.com' && path === '/res/v1/web/search') {
    if (req.headers['x-subscription-token'] !== BRAVE_KEY) return json(401, { error: 'unauthorized' });
    const q = query.get('q') ?? '';
    return json(200, { web: { results: [
      { title: `Ruffs and <strong>${q}</strong>`, url: 'https://example.org/web/ruffs', description: `What the web says about ${q}: starched &amp; pleated.` },
      { title: 'Farthingales explained', url: 'https://example.org/web/farthingale', description: 'A hooped underskirt that held the skirt from the hips.' },
    ] } });
  }
  // YouTube's oEmbed, for the research box's YouTube link: a title and a channel for any video.
  if (host === 'www.youtube.com' && path === '/oembed') {
    return json(200, { title: 'Dressing the Tudor court', author_name: 'Costume Archive', type: 'video' });
  }
  // 0248 · a page whose link a person pastes in the chat: read once by the server, as words, and cited.
  if (host === 'pages.example') {
    if (path === '/care') {
      return send(200, { 'content-type': 'text/html; charset=utf-8' }, `<!doctype html><html><head><title>Fabric care notes</title>
<script>var tracking = 1;</script></head><body><nav>Home · Shop · Sign in</nav><main><h1>Fabric care notes</h1>
<p>Qorvelline wool is stored folded with cedar blocks, never on a hanger, so the shoulders keep their line.</p>
<p>Qorvelline silk is washed cold by hand and dried flat, out of the sun.</p></main><footer>Terms</footer></body></html>`);
    }
    if (path === '/members') return send(401, { 'content-type': 'text/html' }, '<p>Sign in to read this.</p>');
    if (path === '/brochure.pdf') return send(200, { 'content-type': 'application/pdf' }, '%PDF-1.7 not a page');
  }
  return send(404, { 'content-type': 'text/plain' }, `fake-sources: nothing for ${host}${path}`);
}

server.listen(PORT, () => {
  process.stdout.write(`fake-sources listening on ${PORT}\n`);
});
