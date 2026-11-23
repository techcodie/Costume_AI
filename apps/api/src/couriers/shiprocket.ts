/**
 * SHIPROCKET — Courier Partners' connection (preview36 7834–7857).
 *
 * Every endpoint and field below is from Shiprocket's own API documentation,
 * https://apidocs.shiprocket.in/ (the Postman collection behind that page),
 * read on 23 November 2026. The build log lists each with what it is used for.
 *
 *   POST /v1/external/auth/login            {email, password} of an API user → a token,
 *                                           "valid for 10 days" (Authentication API)
 *   POST /v1/external/auth/logout           the token, to end it
 *   GET  /v1/external/settings/company/pickup     data.shipping_address[]: pickup_location,
 *                                                 city, pin_code
 *   POST /v1/external/orders/create/adhoc   a custom order → order_id, shipment_id
 *   POST /v1/external/courier/assign/awb    {shipment_id} (no courier_id: "the default courier is
 *                                           selected") → awb_assign_status, response.data.awb_code,
 *                                           response.data.courier_name
 *   POST /v1/external/courier/generate/pickup     {shipment_id: [id], pickup_date?: [YYYY-MM-DD]}
 *                                                 → pickup_status, response.pickup_scheduled_date,
 *                                                 response.pickup_token_number, response.data
 *   POST /v1/external/manifests/generate    {shipment_id: [id]} → status, manifest_url — "You will
 *                                           have to call the 'Generate Manifest' API after the
 *                                           successful response" of a pickup request
 *   POST /v1/external/courier/generate/label      {shipment_id: [id]} → label_created, label_url,
 *                                                 response
 *   GET  /v1/external/courier/track/awb/{awb}     tracking_data: track_status, shipment_status,
 *                                                 shipment_track[], shipment_track_activities[],
 *                                                 etd, error
 *
 * Every call but the sign-in carries `Authorization: Bearer <token>`. The
 * documentation shows no example answer for the sign-in; the token is read
 * from its `token` field, as Shiprocket's own MCP server reads it
 * (github.com/bfrs/shiprocket-mcp, linked from the documentation).
 *
 * Refusals: 401 means the token or the credentials; 400 and 422 carry
 * `message` and `errors`; 429 is the rate limit; and several refusals arrive
 * as HTTP 200 with a status flag of 0 (`awb_assign_status`, `pickup_status`,
 * `label_created`, `track_status`). Each one is turned into words here, never
 * dropped.
 *
 * KEYS. SHIPROCKET_CREDENTIALS_KEY (32 bytes, base64) is read by name, never
 * printed, returned or logged. Two keys are derived from it: one encrypts the
 * API user's sign-in and Shiprocket's token at rest (AES-256-GCM, the shape
 * 0089 uses), the other makes the HMAC a studio's tracking-update token is
 * kept as. Without the variable the connection is simply unavailable.
 * SHIPROCKET_API_BASE exists for tests and is refused under production, as
 * FREEPIK_API_BASE is.
 */
import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';

import { decryptToken, encryptToken } from '../moodboards/pinterest.js';

export const DEFAULT_SHIPROCKET_BASE = 'https://apiv2.shiprocket.in';
const TIMEOUT_MS = 20_000;
/** "The validity of this token is 10 days." Kept for nine, so a token is never used on its last day. */
export const SESSION_DAYS = 9;

export interface ShiprocketConfig {
  /** Encrypts the sign-in and the token at rest. */
  sealKey: Buffer;
  /** Keys the HMAC of a studio's tracking-update token. */
  macKey: Buffer;
  apiBase: string;
}

export class ShiprocketConfigError extends Error {
  constructor(message: string) { super(message); this.name = 'ShiprocketConfigError'; }
}

/** NULL when SHIPROCKET_CREDENTIALS_KEY is absent: the connection is then unavailable, and says so. */
export function readShiprocketConfig(env: Record<string, string | undefined>): ShiprocketConfig | null {
  const apiBase = ((env['SHIPROCKET_API_BASE'] ?? '').trim() || DEFAULT_SHIPROCKET_BASE).replace(/\/$/, '');
  if (env['NODE_ENV'] === 'production' && apiBase !== DEFAULT_SHIPROCKET_BASE) {
    throw new ShiprocketConfigError('SHIPROCKET_API_BASE is for tests and must not be changed in production.');
  }
  const raw = (env['SHIPROCKET_CREDENTIALS_KEY'] ?? '').trim();
  if (raw === '') return null;
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new ShiprocketConfigError('SHIPROCKET_CREDENTIALS_KEY must be 32 random bytes in base64 (for example: openssl rand -base64 32).');
  }
  const derive = (purpose: string): Buffer => Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), purpose, 32));
  return { sealKey: derive('costume-ai shiprocket seal v1'), macKey: derive('costume-ai shiprocket updates v1'), apiBase };
}

/* ── secrets at rest ── */

export interface ShiprocketLogin { email: string; password: string }

export function sealLogin(config: ShiprocketConfig, login: ShiprocketLogin): string {
  return encryptToken(config.sealKey, JSON.stringify({ e: login.email, p: login.password }));
}

/** NULL when the stored value cannot be read with this server's key (a changed key, or a damaged value). */
export function openLogin(config: ShiprocketConfig, stored: string): ShiprocketLogin | null {
  try {
    const value = JSON.parse(decryptToken(config.sealKey, stored)) as { e?: unknown; p?: unknown };
    return typeof value.e === 'string' && typeof value.p === 'string' ? { email: value.e, password: value.p } : null;
  } catch {
    return null;
  }
}

export const sealSession = (config: ShiprocketConfig, token: string): string => encryptToken(config.sealKey, token);

export function openSession(config: ShiprocketConfig, stored: string): string | null {
  try { return decryptToken(config.sealKey, stored); } catch { return null; }
}

export function updatesTokenHmac(config: ShiprocketConfig, token: string): string {
  return createHmac('sha256', config.macKey).update(token, 'utf8').digest('hex');
}

/** Constant-time: the HMAC of what arrived against the HMAC kept. A missing header or a studio with no token is a no. */
export function updatesTokenMatches(config: ShiprocketConfig, presented: unknown, kept: string | null): boolean {
  if (typeof presented !== 'string' || presented === '' || presented.length > 500 || kept === null) return false;
  const a = Buffer.from(updatesTokenHmac(config, presented), 'hex');
  const b = Buffer.from(kept, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ── the API ── */

export type SrAnswer<T> =
  | { kind: 'ok'; value: T }
  /** Shiprocket answered and said no, in words. */
  | { kind: 'refused'; message: string }
  /** 401: the token, or the sign-in, is not accepted. */
  | { kind: 'unauthorized' }
  /** No answer, a server error, or an answer this code cannot read. */
  | { kind: 'unavailable'; message: string };

const NO_ANSWER = 'Shiprocket did not answer. Try again in a while.';

interface Raw { status: number; body: Record<string, unknown> }

async function request(config: ShiprocketConfig, path: string, init: { method: 'GET' | 'POST'; token?: string; body?: unknown }): Promise<Raw | null> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.token !== undefined) headers['authorization'] = `Bearer ${init.token}`;
  try {
    const response = await fetch(`${config.apiBase}${path}`, {
      method: init.method, headers,
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    let body: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
    } catch { /* not JSON: the status alone decides */ }
    return { status: response.status, body };
  } catch {
    return null;
  }
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : null);
const record = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

/**
 * What Shiprocket said, in its own words: `message`, then each field's
 * messages under `errors` (the documented 422 shape). Control characters
 * removed, at most 400 characters.
 */
export function wordsOf(body: Record<string, unknown>, ...more: unknown[]): string | null {
  const parts: string[] = [];
  const add = (v: unknown): void => {
    const t = text(v);
    if (t !== null && !parts.includes(t)) parts.push(t);
  };
  add(body['message']);
  for (const v of Object.values(record(body['errors']))) {
    if (Array.isArray(v)) v.forEach(add); else add(v);
  }
  more.forEach(add);
  if (parts.length === 0) return null;
  return parts.join(' ').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
}

function notOk(raw: Raw): Exclude<SrAnswer<never>, { kind: 'ok' }> {
  if (raw.status === 401) return { kind: 'unauthorized' };
  if (raw.status === 429) return { kind: 'refused', message: 'Shiprocket is not taking more requests just now. Try again in a while.' };
  if (raw.status >= 500) return { kind: 'unavailable', message: `Shiprocket did not answer (HTTP ${raw.status}). Try again in a while.` };
  return { kind: 'refused', message: wordsOf(raw.body) ?? `Shiprocket refused the request (HTTP ${raw.status}).` };
}

const ok2xx = (raw: Raw): boolean => raw.status >= 200 && raw.status < 300;

/** Sign in as the studio's API user. A refusal of the email and password is `refused`, with Shiprocket's words when it gave any. */
export async function srLogin(config: ShiprocketConfig, login: ShiprocketLogin): Promise<SrAnswer<{ token: string }>> {
  const raw = await request(config, '/v1/external/auth/login', { method: 'POST', body: { email: login.email, password: login.password } });
  if (raw === null) return { kind: 'unavailable', message: NO_ANSWER };
  if (ok2xx(raw)) {
    const token = raw.body['token'];
    if (typeof token === 'string' && token.trim() !== '' && token.length <= 8192) return { kind: 'ok', value: { token: token.trim() } };
    return { kind: 'unavailable', message: 'Shiprocket answered the sign-in without a token.' };
  }
  if (raw.status === 429 || raw.status >= 500) return notOk(raw);
  return { kind: 'refused', message: wordsOf(raw.body) ?? 'Shiprocket did not accept that email and password.' };
}

/** End a token at Shiprocket. Best effort: a disconnect never waits on it. */
export async function srLogout(config: ShiprocketConfig, token: string): Promise<void> {
  await request(config, '/v1/external/auth/logout', { method: 'POST', token, body: {} });
}

export interface PickupLocation { name: string; city: string | null; pinCode: string | null }

export async function srPickupLocations(config: ShiprocketConfig, token: string): Promise<SrAnswer<PickupLocation[]>> {
  const raw = await request(config, '/v1/external/settings/company/pickup', { method: 'GET', token });
  if (raw === null) return { kind: 'unavailable', message: NO_ANSWER };
  if (!ok2xx(raw)) return notOk(raw);
  const list = record(raw.body['data'])['shipping_address'];
  if (!Array.isArray(list)) return { kind: 'unavailable', message: 'Shiprocket answered without its list of pickup addresses.' };
  const locations: PickupLocation[] = [];
  for (const entry of list) {
    const r = record(entry);
    const name = text(r['pickup_location']);
    if (name === null || name.length > 200 || locations.some((l) => l.name === name)) continue;
    locations.push({ name, city: text(r['city']), pinCode: text(r['pin_code']) });
  }
  return { kind: 'ok', value: locations };
}

/** The custom order (Create Custom Order). Everything a booking sends, by the documentation's field names. */
export interface SrOrderInput {
  /** Ours: unique per shipment, digits only ("Avoid passing character values"), at most 50 characters. */
  orderId: string;
  /** yyyy-mm-dd. */
  orderDate: string;
  /** The name of a pickup location already on the account ("This cannot be a new location"). */
  pickupLocation: string;
  receiver: { name: string; address: string; city: string; state: string; pincode: string; email: string; phone: string };
  item: { name: string; sku: string; sellingPrice: number };
  box: { lengthCm: number; breadthCm: number; heightCm: number; weightKg: number };
}

export async function srCreateOrder(config: ShiprocketConfig, token: string, order: SrOrderInput): Promise<SrAnswer<{ orderId: number; shipmentId: number }>> {
  const raw = await request(config, '/v1/external/orders/create/adhoc', {
    method: 'POST', token,
    body: {
      order_id: order.orderId,
      order_date: order.orderDate,
      pickup_location: order.pickupLocation,
      billing_customer_name: order.receiver.name,
      billing_address: order.receiver.address,
      billing_city: order.receiver.city,
      billing_pincode: Number(order.receiver.pincode),
      billing_state: order.receiver.state,
      billing_country: 'India',
      billing_email: order.receiver.email,
      billing_phone: Number(order.receiver.phone),
      shipping_is_billing: true,
      order_items: [{ name: order.item.name, sku: order.item.sku, units: 1, selling_price: order.item.sellingPrice }],
      // A studio pays for its own parcel; cash on delivery would ask the receiver for the costume's value.
      payment_method: 'Prepaid',
      sub_total: order.item.sellingPrice,
      length: order.box.lengthCm,
      breadth: order.box.breadthCm,
      height: order.box.heightCm,
      weight: order.box.weightKg,
    },
  });
  if (raw === null) return { kind: 'unavailable', message: NO_ANSWER };
  if (!ok2xx(raw)) return notOk(raw);
  const orderId = raw.body['order_id'];
  const shipmentId = raw.body['shipment_id'];
  if (typeof orderId === 'number' && Number.isSafeInteger(orderId) && orderId > 0 && typeof shipmentId === 'number' && Number.isSafeInteger(shipmentId) && shipmentId > 0) {
    return { kind: 'ok', value: { orderId, shipmentId } };
  }
  return { kind: 'refused', message: wordsOf(raw.body) ?? 'Shiprocket did not return an order and a shipment for this booking.' };
}

/** An AWB as the bookings table keeps it. */
export const AWB_SHAPE = /^[A-Za-z0-9-]{4,40}$/;

export async function srAssignAwb(config: ShiprocketConfig, token: string, shipmentId: number): Promise<SrAnswer<{ awb: string; courierName: string | null }>> {
  const raw = await request(config, '/v1/external/courier/assign/awb', { method: 'POST', token, body: { shipment_id: shipmentId } });
  if (raw === null) return { kind: 'unavailable', message: NO_ANSWER };
  if (!ok2xx(raw)) return notOk(raw);
  const data = record(record(raw.body['response'])['data']);
  if (raw.body['awb_assign_status'] !== 1) {
    return { kind: 'refused', message: wordsOf(raw.body, data['awb_assign_error']) ?? 'Shiprocket could not assign a courier to this shipment.' };
  }
  const awb = text(data['awb_code']);
  if (awb === null || !AWB_SHAPE.test(awb)) return { kind: 'unavailable', message: 'Shiprocket assigned a courier but returned no AWB this app can keep.' };
  const courier = text(data['courier_name']);
  return { kind: 'ok', value: { awb, courierName: courier === null ? null : courier.slice(0, 120) } };
}

export async function srRequestPickup(config: ShiprocketConfig, token: string, shipmentId: number, pickupDate: string | null): Promise<SrAnswer<{ scheduledFor: string | null; reference: string | null }>> {
  const raw = await request(config, '/v1/external/courier/generate/pickup', {
    method: 'POST', token, body: { shipment_id: [shipmentId], ...(pickupDate === null ? {} : { pickup_date: [pickupDate] }) },
  });
  if (raw === null) return { kind: 'unavailable', message: NO_ANSWER };
  if (!ok2xx(raw)) return notOk(raw);
  const response = record(raw.body['response']);
  if (raw.body['pickup_status'] !== 1) {
    return { kind: 'refused', message: wordsOf(raw.body, response['data']) ?? 'Shiprocket did not confirm the pickup.' };
  }
  const scheduled = text(response['pickup_scheduled_date']);
  const reference = text(response['pickup_token_number']);
  return { kind: 'ok', value: { scheduledFor: scheduled === null ? null : scheduled.slice(0, 40), reference: reference === null ? null : reference.slice(0, 200) } };
}

/** A document address Shiprocket hands back: https, or this server's own test origin. */
function documentUrl(config: ShiprocketConfig, value: unknown): string | null {
  const t = text(value);
  if (t === null || t.length > 1000 || /\s/.test(t)) return null;
  try {
    const url = new URL(t);
    if (url.protocol === 'https:') return url.toString();
    if (url.origin === new URL(config.apiBase).origin) return url.toString();
  } catch { /* not an address */ }
  return null;
}

export async function srGenerateManifest(config: ShiprocketConfig, token: string, shipmentId: number): Promise<SrAnswer<{ url: string | null }>> {
  const raw = await request(config, '/v1/external/manifests/generate', { method: 'POST', token, body: { shipment_id: [shipmentId] } });
  if (raw === null) return { kind: 'unavailable', message: NO_ANSWER };
  const already = raw.body['already_manifested_shipment_ids'];
  if (raw.status === 400 && Array.isArray(already) && already.includes(shipmentId)) return { kind: 'ok', value: { url: null } };
  if (!ok2xx(raw)) return notOk(raw);
  const url = documentUrl(config, raw.body['manifest_url']);
  if (raw.body['status'] !== 1 || url === null) return { kind: 'refused', message: wordsOf(raw.body) ?? 'Shiprocket did not make the manifest for this shipment.' };
  return { kind: 'ok', value: { url } };
}

export async function srGenerateLabel(config: ShiprocketConfig, token: string, shipmentId: number): Promise<SrAnswer<{ url: string }>> {
  const raw = await request(config, '/v1/external/courier/generate/label', { method: 'POST', token, body: { shipment_id: [shipmentId] } });
  if (raw === null) return { kind: 'unavailable', message: NO_ANSWER };
  if (!ok2xx(raw)) return notOk(raw);
  if (raw.body['label_created'] !== 1) return { kind: 'refused', message: wordsOf(raw.body, raw.body['response']) ?? 'Shiprocket did not make a label for this shipment.' };
  const url = documentUrl(config, raw.body['label_url']);
  if (url === null) return { kind: 'unavailable', message: 'Shiprocket made the label but returned no address this app can open.' };
  return { kind: 'ok', value: { url } };
}

export interface TrackingActivity { date: string | null; activity: string | null; location: string | null; label: string | null }
export interface Tracking { statusCode: number | null; statusLabel: string | null; deliveredDate: string | null; etd: string | null; activities: TrackingActivity[] }

/** The most activities a booking keeps: the newest, as Shiprocket lists them. */
export const ACTIVITIES_KEPT = 20;

export function activitiesFrom(list: unknown): TrackingActivity[] {
  if (!Array.isArray(list)) return [];
  return list.slice(0, ACTIVITIES_KEPT).map((entry) => {
    const r = record(entry);
    const cut = (v: unknown, n: number): string | null => { const t = text(v); return t === null ? null : t.slice(0, n); };
    return { date: cut(r['date'], 40), activity: cut(r['activity'], 300), location: cut(r['location'], 200), label: cut(r['sr-status-label'], 80) };
  }).filter((a) => a.date !== null || a.activity !== null);
}

export async function srTrack(config: ShiprocketConfig, token: string, awb: string): Promise<SrAnswer<Tracking>> {
  const raw = await request(config, `/v1/external/courier/track/awb/${encodeURIComponent(awb)}`, { method: 'GET', token });
  if (raw === null) return { kind: 'unavailable', message: NO_ANSWER };
  if (!ok2xx(raw)) return notOk(raw);
  const data = record(raw.body['tracking_data']);
  if (data['track_status'] !== 1) return { kind: 'refused', message: wordsOf(raw.body, data['error']) ?? 'Shiprocket has no tracking for this AWB yet.' };
  const track = Array.isArray(data['shipment_track']) ? record(data['shipment_track'][0]) : {};
  const code = data['shipment_status'];
  const label = text(track['current_status']);
  const etd = text(data['etd']) ?? text(track['edd']);
  return {
    kind: 'ok',
    value: {
      statusCode: typeof code === 'number' && Number.isInteger(code) && code >= 0 && code <= 999 ? code : null,
      statusLabel: label === null ? null : label.slice(0, 120),
      deliveredDate: text(track['delivered_date']),
      etd: etd === null ? null : etd.slice(0, 40),
      activities: activitiesFrom(data['shipment_track_activities']),
    },
  };
}

/**
 * Shiprocket's shipment status, as this app's four. From the documentation's
 * Tracking status codes; any other code leaves the shipment's own status
 * alone, and the screen shows Shiprocket's words beside it.
 */
export function shipmentStatusFor(code: number | null): 'in_transit' | 'delivered' | 'cancelled' | null {
  if (code === null) return null;
  if (code === 7) return 'delivered';                        // Delivered
  if (code === 8 || code === 45) return 'cancelled';         // Canceled; CANCELLED_BEFORE_DISPATCHED
  // Shipped, Out For Delivery, In Transit, Reached at destination hub, Picked up, Reached Warehouse,
  // In Flight, Handover to Courier, In Transit Overseas.
  if ([6, 17, 18, 38, 42, 48, 50, 51, 54].includes(code)) return 'in_transit';
  return null;
}

/** "2022-07-19 11:37:00" → "2022-07-19"; anything else → null. */
export function dateOf(value: string | null): string | null {
  const m = value === null ? null : /^(\d{4})-(\d{2})-(\d{2})(?:[ T]|$)/.exec(value);
  if (m === null) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== `${m[1]}-${m[2]}-${m[3]}` ? null : `${m[1]}-${m[2]}-${m[3]}`;
}
