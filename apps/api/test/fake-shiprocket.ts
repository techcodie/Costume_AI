/**
 * A LOCAL FAKE OF SHIPROCKET'S API, for test/shiprocket.test.ts.
 *
 * Shaped from Shiprocket's documentation (https://apidocs.shiprocket.in/,
 * read 23 November 2026): the same paths, the same request fields, and the
 * documented answers — including the refusals that arrive as HTTP 200 with a
 * status flag of 0. Like the real one it insists on its token: every call but
 * the sign-in without `Authorization: Bearer <a token it issued>` is a 401.
 *
 * Controls, for the test: `failNext(path, status, body)` makes the next call
 * to that path answer as given; `expireTokens()` forgets every token, as ten
 * days passing would.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';

export interface FakeOrder { srOrderId: number; srShipmentId: number; body: Record<string, unknown> }

export interface FakeShiprocket {
  origin: string;
  email: string;
  password: string;
  /** Every token ever issued, so a test can look for each in what it collected. */
  issued: string[];
  logins: number;
  orders: FakeOrder[];
  awbs: Map<number, string>;
  pickups: number[];
  manifests: number[];
  labels: number[];
  /** Each call as it arrived: method, path, and whether it carried a token this fake issued. */
  calls: { method: string; path: string; authorised: boolean }[];
  /** The tracking answer per AWB; absent means "delivered on 25 November". */
  tracking: Map<string, Record<string, unknown>>;
  failNext(path: string, status: number, body: unknown): void;
  expireTokens(): void;
  close(): Promise<void>;
}

/** A JWT-shaped token, so the log sweep's "a JWT" shape would catch one that leaked. */
function jwtShaped(): string {
  const part = (n: number): string => randomBytes(n).toString('base64url');
  return `eyJ${part(12)}.eyJ${part(24)}.${part(32)}`;
}

export async function startFakeShiprocket(credentials: { email: string; password: string }): Promise<FakeShiprocket> {
  const tokens = new Set<string>();
  const failures = new Map<string, { status: number; body: unknown }>();
  let origin = '';

  const fake: FakeShiprocket = {
    origin: '', email: credentials.email, password: credentials.password,
    issued: [], logins: 0, orders: [], awbs: new Map(), pickups: [], manifests: [], labels: [], calls: [], tracking: new Map(),
    failNext: (path, status, body) => { failures.set(path, { status, body }); },
    expireTokens: () => { tokens.clear(); },
    close: async () => {},
  };

  const handler = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://fake');
    const path = url.pathname;
    const json = (status: number, body: unknown): void => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>; } catch { body = {}; }
    const presented = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    fake.calls.push({ method: req.method ?? '', path, authorised: tokens.has(presented) });

    if (path.startsWith('/docs/')) { res.writeHead(200, { 'content-type': 'application/pdf' }); res.end('%PDF-1.4\n%fake\n'); return; }

    const failure = failures.get(path);
    if (failure !== undefined) { failures.delete(path); return json(failure.status, failure.body); }

    if (req.method === 'POST' && path === '/v1/external/auth/login') {
      fake.logins += 1;
      if (body['email'] !== credentials.email || body['password'] !== credentials.password) {
        return json(400, { message: 'Invalid email and password combination', status_code: 400 });
      }
      const token = jwtShaped();
      tokens.add(token);
      fake.issued.push(token);
      return json(200, { token });
    }
    if (!tokens.has(presented)) return json(401, { message: 'Token has expired', status_code: 401 });

    if (req.method === 'POST' && path === '/v1/external/auth/logout') { tokens.delete(presented); return json(200, {}); }
    if (req.method === 'GET' && path === '/v1/external/settings/company/pickup') {
      return json(200, { data: { shipping_address: [
        { id: 4984500, pickup_location: 'Workshop', address: 'Unit 4, Film City Road', city: 'Mumbai', state: 'Maharashtra', country: 'India', pin_code: '400065', phone: '9000000001', status: 2 },
        { id: 4984501, pickup_location: 'Stage 4 store', address: 'Stage 4', city: 'Mumbai', state: 'Maharashtra', country: 'India', pin_code: '400063', phone: '9000000002', status: 2 },
      ], allow_more: 'true', is_blackbox_seller: false, company_name: 'TEST STUDIO', recent_addresses: [] } });
    }
    if (req.method === 'POST' && path === '/v1/external/orders/create/adhoc') {
      const missing = ['order_id', 'order_date', 'pickup_location', 'billing_customer_name', 'billing_address', 'billing_city', 'billing_pincode',
        'billing_state', 'billing_country', 'billing_email', 'billing_phone', 'order_items', 'payment_method', 'sub_total', 'length', 'breadth', 'height', 'weight']
        .filter((k) => body[k] === undefined || body[k] === '');
      if (missing.length > 0) return json(422, { message: 'Oops! Invalid Data.', errors: Object.fromEntries(missing.map((k) => [k, [`The ${k.replace(/_/g, ' ')} field is required.`]])), status_code: 422 });
      const n = fake.orders.length + 1;
      const order = { srOrderId: 281248100 + n, srShipmentId: 16090200 + n, body };
      fake.orders.push(order);
      return json(200, { order_id: order.srOrderId, shipment_id: order.srShipmentId, status: 'NEW', status_code: 1, onboarding_completed_now: 0, awb_code: null, courier_company_id: null, courier_name: null });
    }
    const shipmentIdIn = (v: unknown): number | null => (Array.isArray(v) && typeof v[0] === 'number' ? v[0] : typeof v === 'number' ? v : null);
    if (req.method === 'POST' && path === '/v1/external/courier/assign/awb') {
      const id = shipmentIdIn(body['shipment_id']);
      const order = fake.orders.find((o) => o.srShipmentId === id);
      if (order === undefined || id === null) return json(400, { message: 'Invalid shipment id', status_code: 400 });
      const awb = `77${id}${fake.awbs.size + 1}`;
      fake.awbs.set(id, awb);
      return json(200, { awb_assign_status: 1, response: { data: {
        courier_company_id: 142, awb_code: awb, cod: 0, order_id: order.srOrderId, shipment_id: id, awb_code_status: 1,
        assigned_date_time: { date: '2026-11-23 11:17:52.878599', timezone_type: 3, timezone: 'Asia/Kolkata' },
        applied_weight: 0.5, courier_name: 'Test Courier Surface', child_courier_name: null, pickup_scheduled_date: '2026-11-24 14:00:00',
      } } });
    }
    if (req.method === 'POST' && path === '/v1/external/courier/generate/pickup') {
      const id = shipmentIdIn(body['shipment_id']);
      if (id === null || !fake.awbs.has(id)) return json(400, { message: 'Invalid shipment id', status_code: 400 });
      fake.pickups.push(id);
      return json(200, { pickup_status: 1, response: {
        pickup_scheduled_date: '2026-11-24 12:39:54', pickup_token_number: `Reference No: TEST_${id}`, status: 3,
        pickup_generated_date: { date: '2026-11-23 12:39:54.034695', timezone_type: 3, timezone: 'Asia/Kolkata' },
        data: `Pickup is confirmed by Test Courier Surface For AWB :- ${fake.awbs.get(id) ?? ''}`,
      } });
    }
    if (req.method === 'POST' && path === '/v1/external/manifests/generate') {
      const id = shipmentIdIn(body['shipment_id']);
      if (id === null || !fake.pickups.includes(id)) return json(200, { status: 1, manifest_url: '' });
      fake.manifests.push(id);
      return json(200, { status: 1, manifest_url: `${origin}/docs/manifest-${id}.pdf` });
    }
    if (req.method === 'POST' && path === '/v1/external/courier/generate/label') {
      if (!Array.isArray(body['shipment_id'])) return json(422, { message: 'Oops! Invalid Data.', errors: { shipment_id: ['The shipment id must be an array.'] }, status_code: 422 });
      const id = shipmentIdIn(body['shipment_id']);
      if (id === null || !fake.awbs.has(id)) return json(200, { label_created: 0, not_created: [], response: 'No valid shipment ids to print label' });
      fake.labels.push(id);
      return json(200, { label_created: 1, label_url: `${origin}/docs/label-${id}-${fake.awbs.get(id) ?? ''}.pdf`, response: 'Label has been created and uploaded successfully!', not_created: [] });
    }
    const track = /^\/v1\/external\/courier\/track\/awb\/([^/]+)$/.exec(path);
    if (req.method === 'GET' && track?.[1] !== undefined) {
      const awb = decodeURIComponent(track[1]);
      const known = [...fake.awbs.values()].includes(awb);
      if (!known) return json(200, { tracking_data: { track_status: 0, error: 'Aahh! There is no activities found in our DB. Please have some patience it will be updated soon.' } });
      return json(200, fake.tracking.get(awb) ?? { tracking_data: {
        track_status: 1, shipment_status: 7,
        shipment_track: [{ id: 1, awb_code: awb, courier_company_id: 142, pickup_date: '2026-11-24 13:50:00', delivered_date: '2026-11-25 11:37:00',
          weight: '0.50', packages: 1, current_status: 'Delivered', delivered_to: 'Mumbai', destination: 'Mumbai', origin: 'Mumbai',
          courier_name: 'Test Courier Surface', edd: null, pod: 'Available' }],
        shipment_track_activities: [
          { date: '2026-11-25 11:37:00', status: 'DLVD', activity: 'Delivered', location: 'ANDHERI, Mumbai, MAHARASHTRA', 'sr-status': '7', 'sr-status-label': 'DELIVERED' },
          { date: '2026-11-25 08:57:00', status: 'OFD', activity: 'Out for Delivery', location: 'ANDHERI, Mumbai, MAHARASHTRA', 'sr-status': '17', 'sr-status-label': 'OUT FOR DELIVERY' },
          { date: '2026-11-24 13:50:00', status: 'PUD', activity: 'PickDone', location: 'GOREGAON, Mumbai, MAHARASHTRA', 'sr-status': '42', 'sr-status-label': 'PICKED UP' },
        ],
        track_url: `https://shiprocket.co//tracking/${awb}`, etd: '2026-11-26 19:28:00',
      } });
    }
    return json(404, { message: '404 Not Found', status_code: 404 });
  };

  const server = createServer((req, res) => { void handler(req, res); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  fake.origin = origin;
  fake.close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
  return fake;
}
