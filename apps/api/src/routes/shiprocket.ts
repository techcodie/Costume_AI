/**
 * COURIER PARTNERS' SHIPROCKET CONNECTION — preview36 7834–7857.
 *
 *   GET    /v1/shiprocket/connection         this studio's connection, as the screen shows it; never a secret
 *   PUT    /v1/shiprocket/connection         connect, or connect again: the API user's email and password,
 *                                            checked by signing in to Shiprocket; owner or admin
 *   DELETE /v1/shiprocket/connection         disconnect; owner or admin
 *   GET    /v1/shiprocket/pickup-locations   the pickup addresses on the studio's Shiprocket account
 *   GET    /v1/shiprocket/bookings           this production's bookings, by shipment id
 *   POST   /v1/shipments/:id/shiprocket/book    the order, then the courier and its AWB; the AWB becomes
 *                                               the shipment's tracking reference
 *   POST   /v1/shipments/:id/shiprocket/pickup  the pickup, then the manifest Shiprocket asks for after it
 *   POST   /v1/shipments/:id/shiprocket/label   the label; answers its address
 *   POST   /v1/shipments/:id/shiprocket/track   the tracking, now
 *   POST   /v1/courier-updates/:connectionId    Shiprocket's tracking updates — no session; the update's
 *                                               x-api-key, matched against the studio's kept HMAC, is the credential
 *
 * ── ONE CONNECTION PER STUDIO ──
 *
 * The design connects "your Shiprocket account", and a studio's wallet, pickup
 * addresses and parcels are its own, so each studio brings its own API user.
 * Its sign-in is stored encrypted (couriers/shiprocket.ts); no response, error
 * or log line carries it, the token Shiprocket issues, or the update token.
 *
 * ── EVERY REFUSAL IS SHOWN, NEVER SWALLOWED ──
 *
 * When Shiprocket says no, its words are kept on the booking with the step it
 * stopped at, and returned: 422 for a refusal, 502 when Shiprocket did not
 * answer, 409 when the saved sign-in stopped working. The request still
 * commits, so the shipment says why.
 *
 * ── A BOOKING IS MADE ONCE ──
 *
 * The order is created once and its ids are kept; a booking that stopped
 * after the order only asks for the courier again. One booking per shipment,
 * and the AWB is unique within the studio — a tracking update can reach only
 * the booking whose AWB it names, in the studio whose address it arrived at.
 */
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import {
  AWB_SHAPE, SESSION_DAYS, activitiesFrom, dateOf, openLogin, openSession, sealLogin, sealSession, shipmentStatusFor,
  srAssignAwb, srCreateOrder, srGenerateLabel, srGenerateManifest, srLogin, srLogout, srPickupLocations, srRequestPickup,
  srTrack, updatesTokenHmac, updatesTokenMatches,
  type ShiprocketConfig, type SrAnswer, type TrackingActivity,
} from '../couriers/shiprocket.js';
import { UUID, projectIdOf, unknownFields } from '../library.js';
import { withOrgContext, type Membership, type OrgTx } from '../org-context.js';

export interface ShiprocketOptions {
  config: ShiprocketConfig | null;
  /** Where the web app is served; Shiprocket's updates reach the API at this origin (nginx forwards the path). */
  publicUrl: string;
}

export const SHIPROCKET_NOT_SET_UP = 'Shiprocket is not set up on this server yet.';
export const SHIPROCKET_NOT_CONNECTED = 'Shiprocket is not connected for this studio.';
export const SHIPROCKET_RECONNECT = 'Shiprocket no longer accepts the saved API user. Connect again.';
const NOT_YOURS = 'Only the studio’s owner or an admin can connect or disconnect Shiprocket.';
const MAY_MANAGE = new Set<Membership['role']>(['owner', 'admin']);

/**
 * Where Shiprocket's tracking updates arrive. Shiprocket's documentation asks
 * that a webhook address not contain "shiprocket", "kartrocket", "sr" or
 * "kr"; this one does not (test/shiprocket.test.ts).
 */
export const UPDATES_PATH = '/v1/courier-updates';

const iso = (d: Date | string | null): string | null => (d === null ? null : new Date(d).toISOString());

/* ── the connection ── */

interface ConnectionRow {
  id: string;
  login_secret_enc: string;
  session_token_enc: string | null;
  session_fresh: boolean;
  updates_token_hmac: string | null;
  status: 'active' | 'needs_reconnect';
  connected_at: Date;
  last_synced_at: Date | null;
}

async function readConnection(tx: OrgTx): Promise<ConnectionRow | null> {
  const [row] = await tx<ConnectionRow[]>`
    select id, login_secret_enc, session_token_enc,
           (session_expires_at is not null and session_expires_at > now()) as session_fresh,
           updates_token_hmac, status, connected_at, last_synced_at
    from shiprocket_connections`;
  return row ?? null;
}

async function markReconnect(tx: OrgTx, id: string): Promise<void> {
  await tx`update shiprocket_connections set status = 'needs_reconnect', session_token_enc = null, session_expires_at = null, updated_at = now()
           where id = ${id}::uuid`;
}

type Session = { kind: 'ok'; token: string } | { kind: 'reconnect' } | { kind: 'unavailable'; message: string };

/** Sign in with the saved API user and keep the new token. A sign-in Shiprocket refuses marks the connection for reconnecting. */
async function signIn(tx: OrgTx, config: ShiprocketConfig, conn: ConnectionRow): Promise<Session> {
  const login = openLogin(config, conn.login_secret_enc);
  if (login === null) {
    await markReconnect(tx, conn.id);
    return { kind: 'reconnect' };
  }
  const answer = await srLogin(config, login);
  if (answer.kind === 'ok') {
    await tx`update shiprocket_connections
             set session_token_enc = ${sealSession(config, answer.value.token)},
                 session_expires_at = now() + make_interval(days => ${SESSION_DAYS}::int), status = 'active', updated_at = now()
             where id = ${conn.id}::uuid`;
    return { kind: 'ok', token: answer.value.token };
  }
  if (answer.kind === 'unavailable') return answer;
  await markReconnect(tx, conn.id);
  return { kind: 'reconnect' };
}

async function session(tx: OrgTx, config: ShiprocketConfig, conn: ConnectionRow): Promise<Session> {
  if (conn.status === 'needs_reconnect') return { kind: 'reconnect' };
  if (conn.session_token_enc !== null && conn.session_fresh) {
    const token = openSession(config, conn.session_token_enc);
    if (token !== null) return { kind: 'ok', token };
  }
  return signIn(tx, config, conn);
}

type Failure = { kind: 'refused'; message: string } | { kind: 'unavailable'; message: string } | { kind: 'reconnect' } | { kind: 'unauthorized' };

/** Run one call with the studio's token; a 401 signs in again ONCE, and a second 401 marks the connection for reconnecting. */
async function withSession<T>(
  tx: OrgTx, config: ShiprocketConfig, conn: ConnectionRow, run: (token: string) => Promise<SrAnswer<T>>,
): Promise<{ kind: 'ok'; value: T } | Failure> {
  const first = await session(tx, config, conn);
  if (first.kind !== 'ok') return first;
  const answer = await run(first.token);
  if (answer.kind !== 'unauthorized') return answer;
  const second = await signIn(tx, config, conn);
  if (second.kind !== 'ok') return second;
  const retried = await run(second.token);
  if (retried.kind === 'unauthorized') {
    await markReconnect(tx, conn.id);
    return { kind: 'reconnect' };
  }
  return retried;
}

function failureWords(f: Failure): string {
  return f.kind === 'reconnect' || f.kind === 'unauthorized' ? SHIPROCKET_RECONNECT : f.message;
}

function sendFailure(reply: DeferredReply, f: Failure, extra: Record<string, unknown> = {}): DeferredReply {
  if (f.kind === 'reconnect' || f.kind === 'unauthorized') return reply.code(409).send({ error: 'shiprocket_reconnect', message: SHIPROCKET_RECONNECT, ...extra });
  if (f.kind === 'unavailable') return reply.code(502).send({ error: 'shiprocket_unavailable', message: f.message, ...extra });
  return reply.code(422).send({ error: 'shiprocket_refused', message: f.message, ...extra });
}

/* ── bookings ── */

interface BookingRow {
  id: string;
  shipment_id: string;
  sr_shipment_id: string | null;
  awb_code: string | null;
  courier_name: string | null;
  pickup_scheduled_for: string | null;
  pickup_reference: string | null;
  label_url: string | null;
  status_code: number | null;
  status_label: string | null;
  etd: string | null;
  activities: unknown;
  tracked_at: Date | null;
  last_error: string | null;
  last_error_step: string | null;
  last_error_at: Date | null;
  created_at: Date;
}

const BOOKING_COLUMNS = `b.id, b.shipment_id, b.sr_shipment_id::text, b.awb_code, b.courier_name, b.pickup_scheduled_for, b.pickup_reference,
  b.label_url, b.status_code, b.status_label, b.etd, b.activities, b.tracked_at, b.last_error, b.last_error_step, b.last_error_at, b.created_at`;

export interface BookingView {
  shipmentId: string;
  /** Shiprocket holds the order; the courier may still be missing. */
  ordered: boolean;
  awb: string | null;
  courierName: string | null;
  pickupScheduledFor: string | null;
  pickupReference: string | null;
  labelUrl: string | null;
  statusCode: number | null;
  statusLabel: string | null;
  etd: string | null;
  activities: TrackingActivity[];
  trackedAt: string | null;
  lastError: { step: string; message: string; at: string | null } | null;
  bookedAt: string | null;
}

function toBooking(r: BookingRow): BookingView {
  return {
    shipmentId: r.shipment_id,
    ordered: r.sr_shipment_id !== null,
    awb: r.awb_code,
    courierName: r.courier_name,
    pickupScheduledFor: r.pickup_scheduled_for,
    pickupReference: r.pickup_reference,
    labelUrl: r.label_url,
    statusCode: r.status_code,
    statusLabel: r.status_label,
    etd: r.etd,
    activities: Array.isArray(r.activities) ? r.activities as TrackingActivity[] : [],
    trackedAt: iso(r.tracked_at),
    lastError: r.last_error === null || r.last_error_step === null ? null : { step: r.last_error_step, message: r.last_error, at: iso(r.last_error_at) },
    bookedAt: iso(r.created_at),
  };
}

async function readBooking(tx: OrgTx, shipmentId: string): Promise<BookingRow | null> {
  const [row] = await tx.unsafe<BookingRow[]>(`select ${BOOKING_COLUMNS} from shiprocket_bookings b where b.shipment_id = $1::uuid`, [shipmentId]);
  return row ?? null;
}

async function recordError(tx: OrgTx, bookingId: string, step: 'book' | 'pickup' | 'label' | 'track', message: string): Promise<void> {
  const words = message.trim() === '' ? 'Shiprocket refused, and gave no reason.' : message.trim().slice(0, 500);
  await tx`update shiprocket_bookings set last_error = ${words}, last_error_step = ${step}, last_error_at = now(), updated_at = now()
           where id = ${bookingId}::uuid`;
}

/**
 * The shipment's own status, from Shiprocket's code (couriers/shiprocket.ts,
 * from the documentation's table). Delivered only with the date Shiprocket
 * gave: a shipment's delivery date is a fact the on-time count reads, and
 * the day this app happened to hear of it is not that fact.
 */
async function applyStatus(tx: OrgTx, shipmentId: string, code: number | null, deliveredDate: string | null): Promise<void> {
  const to = shipmentStatusFor(code);
  if (to === null) return;
  if (to === 'delivered') {
    const on = dateOf(deliveredDate);
    if (on === null) return;
    await tx`update shipments set status = 'delivered', delivered_on = ${on}::date, updated_at = now()
             where id = ${shipmentId}::uuid and (status <> 'delivered' or delivered_on is distinct from ${on}::date)`;
    return;
  }
  await tx`update shipments set status = ${to}, delivered_on = null, updated_at = now() where id = ${shipmentId}::uuid and status <> ${to}`;
}

/** The newest scan Shiprocket marked delivered, for an update that carries no delivery date of its own. */
function deliveredDateIn(activities: TrackingActivity[]): string | null {
  return activities.find((a) => a.label !== null && a.label.toUpperCase() === 'DELIVERED')?.date ?? null;
}

/* ── what a booking sends ── */

interface BookInput {
  pickupLocation: string;
  receiver: { name: string; address: string; city: string; state: string; pincode: string; email: string; phone: string };
  box: { lengthCm: number; widthCm: number; heightCm: number; weightKg: number };
  declaredValue: number;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readBook(body: Record<string, unknown>): BookInput | string {
  const extra = unknownFields(body, ['pickupLocation', 'receiver', 'box', 'declaredValue']);
  if (extra.length > 0) return `unknown field(s): ${extra.join(', ')}`;
  const str = (v: unknown, min: number, max: number): string | null =>
    (typeof v === 'string' && v.trim().length >= min && v.trim().length <= max ? v.trim() : null);
  const pickupLocation = str(body['pickupLocation'], 1, 200);
  if (pickupLocation === null) return 'Choose the pickup address on the studio’s Shiprocket account.';
  const r = (body['receiver'] ?? {}) as Record<string, unknown>;
  if (typeof r !== 'object' || r === null || Array.isArray(r)) return 'receiver must be an object';
  const rExtra = unknownFields(r, ['name', 'address', 'city', 'state', 'pincode', 'email', 'phone']);
  if (rExtra.length > 0) return `unknown receiver field(s): ${rExtra.join(', ')}`;
  const name = str(r['name'], 1, 100);
  if (name === null) return 'Give the receiver’s name.';
  const address = str(r['address'], 3, 300);
  if (address === null) return 'Give the delivery address.';
  // Shiprocket: "Billing address city. Max char: 30."
  const city = str(r['city'], 1, 30);
  if (city === null) return 'Give the city, in at most 30 characters.';
  const state = str(r['state'], 1, 60);
  if (state === null) return 'Give the state.';
  const pincode = typeof r['pincode'] === 'string' ? r['pincode'].replace(/\s+/g, '') : '';
  // An Indian PIN code: six digits, the first not zero.
  if (!/^[1-9][0-9]{5}$/.test(pincode)) return 'The PIN code must be six digits.';
  const email = str(r['email'], 3, 200);
  if (email === null || !EMAIL.test(email)) return 'Give the receiver’s email address.';
  const phone = typeof r['phone'] === 'string' ? r['phone'].replace(/[\s-]+/g, '') : '';
  if (!/^[0-9]{10}$/.test(phone)) return 'The phone number must be ten digits.';
  const b = (body['box'] ?? {}) as Record<string, unknown>;
  if (typeof b !== 'object' || b === null || Array.isArray(b)) return 'box must be an object';
  const bExtra = unknownFields(b, ['lengthCm', 'widthCm', 'heightCm', 'weightKg']);
  if (bExtra.length > 0) return `unknown box field(s): ${bExtra.join(', ')}`;
  const dims: number[] = [];
  for (const key of ['lengthCm', 'widthCm', 'heightCm'] as const) {
    const v = b[key];
    // Shiprocket: length, breadth and height in cm, "Must be more than 0.5".
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0.5 || v > 999) return 'Each side of the box is more than 0.5 cm and at most 999 cm.';
    dims.push(Math.round(v * 10) / 10);
  }
  const weight = b['weightKg'];
  // Shiprocket: weight in kg, "Must be more than 0".
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0 || weight > 999) return 'The weight is more than 0 kg and at most 999 kg.';
  const value = body['declaredValue'];
  // Shiprocket: the selling price per unit "in Rupee", an integer.
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 10_000_000) return 'The declared value is a whole number of rupees, at least ₹1.';
  return {
    pickupLocation,
    receiver: { name, address, city, state, pincode, email, phone },
    box: { lengthCm: dims[0] ?? 0, widthCm: dims[1] ?? 0, heightCm: dims[2] ?? 0, weightKg: Math.round(weight * 100) / 100 },
    declaredValue: value,
  };
}

/**
 * The order's reference at Shiprocket, from the shipment's identity: digits
 * only, as the documentation asks ("Avoid passing character values"), and at
 * most 19 of them — the first fifteen hex digits of the shipment's uuid.
 */
export function orderReference(shipmentId: string): string {
  return BigInt(`0x${shipmentId.replace(/-/g, '').slice(0, 15)}`).toString(10);
}

const todayInIndia = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/* ── the routes ── */

export function registerShiprocket(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: ShiprocketOptions): void {
  const { config, publicUrl } = options;
  const notSetUp = (reply: DeferredReply) => reply.code(503).send({ error: 'shiprocket_not_set_up', message: SHIPROCKET_NOT_SET_UP });

  const view = async (tx: OrgTx, membership: Membership) => {
    const mayManage = MAY_MANAGE.has(membership.role);
    if (config === null) {
      return { available: false, connected: false, status: null, connectedAt: null, lastSyncedAt: null, updates: null, mayManage };
    }
    const conn = await readConnection(tx);
    return {
      available: true,
      connected: conn !== null,
      status: conn?.status ?? null,
      connectedAt: conn === null ? null : iso(conn.connected_at),
      lastSyncedAt: conn === null ? null : iso(conn.last_synced_at),
      updates: conn === null ? null : { address: `${publicUrl.replace(/\/$/, '')}${UPDATES_PATH}/${conn.id}`, tokenSaved: conn.updates_token_hmac !== null },
      mayManage,
    };
  };

  app.get('/v1/shiprocket/connection', orgRoute(async ({ tx, membership }) => view(tx, membership)));

  app.put('/v1/shiprocket/connection', orgRoute(async ({ tx, membership, request, reply }) => {
    if (config === null) return notSetUp(reply);
    if (!MAY_MANAGE.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['email', 'password', 'updatesToken']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const email = typeof body['email'] === 'string' ? body['email'].trim() : '';
    if (email.length > 254 || !EMAIL.test(email)) return reply.code(400).send({ error: 'invalid', message: 'Give the API user’s email address.' });
    const password = typeof body['password'] === 'string' ? body['password'] : '';
    if (password === '' || password.length > 200) return reply.code(400).send({ error: 'invalid', message: 'Give the API user’s password.' });
    const updates = body['updatesToken'];
    if (updates !== undefined && updates !== null && (typeof updates !== 'string' || updates.length < 12 || updates.length > 200 || /\s/.test(updates))) {
      return reply.code(400).send({ error: 'invalid', message: 'The tracking-updates token is 12 to 200 characters, with no spaces.' });
    }

    // The email and password are checked by signing in to Shiprocket, never by a guess at their shape.
    const answer = await srLogin(config, { email, password });
    if (answer.kind === 'unavailable') return reply.code(502).send({ error: 'shiprocket_unavailable', message: answer.message });
    if (answer.kind !== 'ok') {
      const said = answer.kind === 'refused' ? ` Shiprocket said: ${answer.message}` : '';
      return reply.code(400).send({ error: 'shiprocket_refused', message: `Shiprocket did not accept that API user’s email and password.${said}` });
    }
    const hmac = typeof updates === 'string' ? updatesTokenHmac(config, updates) : null;
    await tx`
      insert into shiprocket_connections (org_id, login_secret_enc, session_token_enc, session_expires_at, updates_token_hmac, status, connected_by, connected_at)
      values (${membership.orgId}::uuid, ${sealLogin(config, { email, password })}, ${sealSession(config, answer.value.token)},
              now() + make_interval(days => ${SESSION_DAYS}::int), ${hmac}, 'active', ${membership.userId}::uuid, now())
      on conflict (org_id) do update set
        login_secret_enc = excluded.login_secret_enc,
        session_token_enc = excluded.session_token_enc,
        session_expires_at = excluded.session_expires_at,
        updates_token_hmac = case when ${updates === undefined} then shiprocket_connections.updates_token_hmac else excluded.updates_token_hmac end,
        status = 'active', connected_by = excluded.connected_by, connected_at = now(), updated_at = now()`;
    return view(tx, membership);
  }));

  app.delete('/v1/shiprocket/connection', orgRoute(async ({ tx, membership, reply }) => {
    if (!MAY_MANAGE.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    const conn = await readConnection(tx);
    if (conn === null) return reply.code(204).send(undefined);
    // Shiprocket's logout ends the token; best effort, and the connection goes either way.
    if (config !== null && conn.session_token_enc !== null && conn.session_fresh) {
      const token = openSession(config, conn.session_token_enc);
      if (token !== null) await srLogout(config, token);
    }
    await tx`delete from shiprocket_connections where id = ${conn.id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /** The connection a shipment action needs, or the refusal that says why there is none. */
  const connectionFor = async (tx: OrgTx, reply: DeferredReply): Promise<ConnectionRow | DeferredReply> => {
    if (config === null) return notSetUp(reply);
    const conn = await readConnection(tx);
    if (conn === null) return reply.code(409).send({ error: 'shiprocket_not_connected', message: SHIPROCKET_NOT_CONNECTED });
    if (conn.status === 'needs_reconnect') return reply.code(409).send({ error: 'shiprocket_reconnect', message: SHIPROCKET_RECONNECT });
    return conn;
  };
  const isConn = (v: ConnectionRow | DeferredReply): v is ConnectionRow => typeof (v as ConnectionRow).login_secret_enc === 'string';

  app.get('/v1/shiprocket/pickup-locations', orgRoute(async ({ tx, reply }) => {
    const conn = await connectionFor(tx, reply);
    if (!isConn(conn)) return conn;
    if (config === null) return notSetUp(reply);
    const answer = await withSession(tx, config, conn, (token) => srPickupLocations(config, token));
    if (answer.kind !== 'ok') return sendFailure(reply, answer);
    return { locations: answer.value };
  }));

  app.get('/v1/shiprocket/bookings', orgRoute(async ({ tx, request, reply }) => {
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const rows = await tx.unsafe<BookingRow[]>(
      `select ${BOOKING_COLUMNS} from shiprocket_bookings b join shipments s on s.id = b.shipment_id
       where s.project_id = $1::uuid order by b.shipment_id`, [projectId]);
    return { bookings: rows.map(toBooking) };
  }));

  /** The shipment named in the path, in this production, or a 404 that says nothing about other studios. */
  const shipmentFor = async (tx: OrgTx, request: { params: unknown; query: unknown }, reply: DeferredReply) => {
    const id = (request.params as { id?: string }).id ?? '';
    if (!UUID.test(id)) return reply.code(404).send({ error: 'shipment not found' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const [row] = await tx<{ id: string; title: string; status: string; tracking_ref: string | null }[]>`
      select id, title, status, tracking_ref from shipments where id = ${id}::uuid and project_id = ${projectId}::uuid`;
    if (row === undefined) return reply.code(404).send({ error: 'shipment not found' });
    return row;
  };
  const isShipment = (v: unknown): v is { id: string; title: string; status: string; tracking_ref: string | null } =>
    typeof (v as { title?: unknown }).title === 'string' && typeof (v as { id?: unknown }).id === 'string';

  app.post('/v1/shipments/:id/shiprocket/book', orgRoute(async ({ tx, membership, request, reply }) => {
    const shipment = await shipmentFor(tx, request, reply);
    if (!isShipment(shipment)) return shipment;
    const conn = await connectionFor(tx, reply);
    if (!isConn(conn)) return conn;
    if (config === null) return notSetUp(reply);
    let booking = await readBooking(tx, shipment.id);
    if (booking !== null && booking.awb_code !== null) {
      return reply.code(409).send({ error: 'already_booked', message: `Already booked with Shiprocket: AWB ${booking.awb_code}.`, booking: toBooking(booking) });
    }

    if (booking === null || booking.sr_shipment_id === null) {
      // A new order: only a shipment still waiting for its pickup, and not already with a courier.
      if (shipment.status !== 'pickup_pending') {
        return reply.code(409).send({ error: 'not_bookable', message: 'Only a shipment waiting for pickup can be booked with Shiprocket.' });
      }
      if (shipment.tracking_ref !== null) {
        return reply.code(409).send({ error: 'not_bookable', message: 'This shipment already has a tracking reference, so a courier already has it.' });
      }
      const input = readBook((request.body ?? {}) as Record<string, unknown>);
      if (typeof input === 'string') return reply.code(400).send({ error: 'invalid', message: input });
      if (booking === null) {
        await tx`insert into shiprocket_bookings (org_id, shipment_id, booked_by) values (${membership.orgId}::uuid, ${shipment.id}::uuid, ${membership.userId}::uuid)
                 on conflict (shipment_id) do nothing`;
        booking = await readBooking(tx, shipment.id);
        if (booking === null) throw new Error('shiprocket_bookings insert left no row');
      }
      const bookingId = booking.id;
      const order = await withSession(tx, config, conn, (token) => srCreateOrder(config, token, {
        orderId: orderReference(shipment.id),
        orderDate: todayInIndia(),
        pickupLocation: input.pickupLocation,
        receiver: input.receiver,
        item: { name: shipment.title, sku: `shipment-${shipment.id.slice(0, 8)}`, sellingPrice: input.declaredValue },
        box: { lengthCm: input.box.lengthCm, breadthCm: input.box.widthCm, heightCm: input.box.heightCm, weightKg: input.box.weightKg },
      }));
      if (order.kind !== 'ok') {
        await recordError(tx, bookingId, 'book', failureWords(order));
        const after = await readBooking(tx, shipment.id);
        return sendFailure(reply, order, { booking: after === null ? null : toBooking(after) });
      }
      await tx`update shiprocket_bookings set sr_order_id = ${order.value.orderId}, sr_shipment_id = ${order.value.shipmentId}, updated_at = now()
               where id = ${bookingId}::uuid`;
      booking = await readBooking(tx, shipment.id);
      if (booking === null || booking.sr_shipment_id === null) throw new Error('the order ids were not kept');
    }

    // The courier: Shiprocket's default ("The default courier is selected in case no id is specified").
    const bookingId = booking.id;
    const srShipmentId = Number(booking.sr_shipment_id);
    const awb = await withSession(tx, config, conn, (token) => srAssignAwb(config, token, srShipmentId));
    if (awb.kind !== 'ok') {
      await recordError(tx, bookingId, 'book', failureWords(awb));
      const after = await readBooking(tx, shipment.id);
      return sendFailure(reply, awb, { booking: after === null ? null : toBooking(after) });
    }
    try {
      await tx.savepoint(async (sp) => {
        await sp`update shiprocket_bookings set awb_code = ${awb.value.awb}, courier_name = ${awb.value.courierName},
                   last_error = null, last_error_step = null, last_error_at = null, updated_at = now()
                 where id = ${bookingId}::uuid`;
      });
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
      await recordError(tx, bookingId, 'book', `Shiprocket returned AWB ${awb.value.awb}, which another shipment in this studio already has.`);
      const after = await readBooking(tx, shipment.id);
      return reply.code(409).send({ error: 'awb_taken', message: `Shiprocket returned AWB ${awb.value.awb}, which another shipment in this studio already has.`, booking: after === null ? null : toBooking(after) });
    }
    // The AWB is the shipment's tracking reference from now on (it had none: a new booking requires that).
    await tx`update shipments set tracking_ref = ${awb.value.awb}, updated_at = now() where id = ${shipment.id}::uuid and tracking_ref is null`;
    const done = await readBooking(tx, shipment.id);
    return reply.code(201).send({ booking: done === null ? null : toBooking(done) });
  }));

  /** A booked shipment's booking, or the refusal that says it is not booked yet. */
  const bookedFor = async (tx: OrgTx, shipmentId: string, reply: DeferredReply): Promise<BookingRow | DeferredReply> => {
    const booking = await readBooking(tx, shipmentId);
    if (booking === null || booking.awb_code === null || booking.sr_shipment_id === null) {
      return reply.code(409).send({ error: 'not_booked', message: 'Book this shipment with Shiprocket first.' });
    }
    return booking;
  };
  const isBooking = (v: BookingRow | DeferredReply): v is BookingRow => typeof (v as BookingRow).shipment_id === 'string';

  app.post('/v1/shipments/:id/shiprocket/pickup', orgRoute(async ({ tx, request, reply }) => {
    const shipment = await shipmentFor(tx, request, reply);
    if (!isShipment(shipment)) return shipment;
    const conn = await connectionFor(tx, reply);
    if (!isConn(conn)) return conn;
    if (config === null) return notSetUp(reply);
    const booking = await bookedFor(tx, shipment.id, reply);
    if (!isBooking(booking)) return booking;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['pickupDate']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const date = body['pickupDate'] ?? null;
    if (date !== null && (typeof date !== 'string' || dateOf(date) !== date)) {
      return reply.code(400).send({ error: 'invalid', message: 'The pickup date is a date (YYYY-MM-DD).' });
    }
    const srShipmentId = Number(booking.sr_shipment_id);
    const pickup = await withSession(tx, config, conn, (token) => srRequestPickup(config, token, srShipmentId, date));
    if (pickup.kind !== 'ok') {
      await recordError(tx, booking.id, 'pickup', failureWords(pickup));
      const after = await readBooking(tx, shipment.id);
      return sendFailure(reply, pickup, { booking: after === null ? null : toBooking(after) });
    }
    await tx`update shiprocket_bookings set pickup_scheduled_for = ${pickup.value.scheduledFor}, pickup_reference = ${pickup.value.reference},
               last_error = null, last_error_step = null, last_error_at = null, updated_at = now()
             where id = ${booking.id}::uuid`;
    const pickupOn = dateOf(pickup.value.scheduledFor);
    if (pickupOn !== null) await tx`update shipments set pickup_on = ${pickupOn}::date, updated_at = now() where id = ${shipment.id}::uuid`;
    // "You will have to call the 'Generate Manifest' API after the successful response of this API."
    const manifest = await withSession(tx, config, conn, (token) => srGenerateManifest(config, token, srShipmentId));
    if (manifest.kind === 'ok') {
      if (manifest.value.url !== null) await tx`update shiprocket_bookings set manifest_url = ${manifest.value.url}, updated_at = now() where id = ${booking.id}::uuid`;
    } else {
      await recordError(tx, booking.id, 'pickup', `The pickup is booked, but Shiprocket did not make its manifest: ${failureWords(manifest)}`);
    }
    const after = await readBooking(tx, shipment.id);
    return { booking: after === null ? null : toBooking(after) };
  }));

  app.post('/v1/shipments/:id/shiprocket/label', orgRoute(async ({ tx, request, reply }) => {
    const shipment = await shipmentFor(tx, request, reply);
    if (!isShipment(shipment)) return shipment;
    const conn = await connectionFor(tx, reply);
    if (!isConn(conn)) return conn;
    if (config === null) return notSetUp(reply);
    const booking = await bookedFor(tx, shipment.id, reply);
    if (!isBooking(booking)) return booking;
    const srShipmentId = Number(booking.sr_shipment_id);
    const label = await withSession(tx, config, conn, (token) => srGenerateLabel(config, token, srShipmentId));
    if (label.kind !== 'ok') {
      await recordError(tx, booking.id, 'label', failureWords(label));
      const after = await readBooking(tx, shipment.id);
      return sendFailure(reply, label, { booking: after === null ? null : toBooking(after) });
    }
    await tx`update shiprocket_bookings set label_url = ${label.value.url}, last_error = null, last_error_step = null, last_error_at = null, updated_at = now()
             where id = ${booking.id}::uuid`;
    const after = await readBooking(tx, shipment.id);
    return { url: label.value.url, booking: after === null ? null : toBooking(after) };
  }));

  app.post('/v1/shipments/:id/shiprocket/track', orgRoute(async ({ tx, request, reply }) => {
    const shipment = await shipmentFor(tx, request, reply);
    if (!isShipment(shipment)) return shipment;
    const conn = await connectionFor(tx, reply);
    if (!isConn(conn)) return conn;
    if (config === null) return notSetUp(reply);
    const booking = await bookedFor(tx, shipment.id, reply);
    if (!isBooking(booking)) return booking;
    const awbCode = booking.awb_code ?? '';
    const tracking = await withSession(tx, config, conn, (token) => srTrack(config, token, awbCode));
    if (tracking.kind !== 'ok') {
      await recordError(tx, booking.id, 'track', failureWords(tracking));
      const after = await readBooking(tx, shipment.id);
      return sendFailure(reply, tracking, { booking: after === null ? null : toBooking(after) });
    }
    const t = tracking.value;
    await tx`update shiprocket_bookings set status_code = ${t.statusCode}, status_label = ${t.statusLabel}, etd = ${t.etd},
               activities = ${tx.json(t.activities as unknown as postgres.JSONValue)}, tracked_at = now(),
               last_error = null, last_error_step = null, last_error_at = null, updated_at = now()
             where id = ${booking.id}::uuid`;
    await applyStatus(tx, shipment.id, t.statusCode, t.deliveredDate ?? deliveredDateIn(t.activities));
    await tx`update shiprocket_connections set last_synced_at = now(), updated_at = now() where id = ${conn.id}::uuid`;
    const after = await readBooking(tx, shipment.id);
    const [s] = await tx<{ status: string; delivered_on: string | null }[]>`select status, delivered_on::text from shipments where id = ${shipment.id}::uuid`;
    return { booking: after === null ? null : toBooking(after), shipment: { id: shipment.id, status: s?.status ?? null, deliveredOn: s?.delivered_on ?? null } };
  }));

  /*
   * SHIPROCKET'S TRACKING UPDATES. No session: Shiprocket posts each new
   * tracking event to the address the studio gave it, with the studio's
   * security token in `x-api-key` (its documentation: "Security token should
   * be an x-api-key"). A missing server key, an unknown connection, a studio
   * that saved no token and a token that does not match are ONE answer, so
   * the refusal confirms nothing about which connections exist. A verified
   * update is answered 200 whether or not it names a booking here, as
   * Shiprocket asks ("The URL should be set to send only code 200").
   */
  app.post(`${UPDATES_PATH}/:connectionId`, { bodyLimit: 512 * 1024 }, async (request, reply) => {
    const refuse = () => reply.code(401).send({ error: 'not accepted' });
    if (config === null) return refuse();
    const connectionId = (request.params as { connectionId?: string }).connectionId ?? '';
    if (!UUID.test(connectionId)) return refuse();
    const [target] = await sql<{ org_id: string; acting_user: string; updates_token_hmac: string | null }[]>`
      select org_id, acting_user, updates_token_hmac from app.courier_update_target(${connectionId}::uuid)`;
    if (target === undefined || !updatesTokenMatches(config, request.headers['x-api-key'], target.updates_token_hmac)) return refuse();

    const body = (request.body ?? {}) as Record<string, unknown>;
    const rawAwb = body['awb'];
    const awb = typeof rawAwb === 'string' ? rawAwb.trim() : typeof rawAwb === 'number' ? String(rawAwb) : '';
    if (!AWB_SHAPE.test(awb)) return reply.code(200).send({ outcome: 'ignored' });
    const code = typeof body['shipment_status_id'] === 'number' && Number.isInteger(body['shipment_status_id'])
      && body['shipment_status_id'] >= 0 && body['shipment_status_id'] <= 999 ? body['shipment_status_id'] : null;
    const labelRaw = typeof body['shipment_status'] === 'string' ? body['shipment_status'] : typeof body['current_status'] === 'string' ? body['current_status'] : null;
    const label = labelRaw === null || labelRaw.trim() === '' ? null : labelRaw.trim().slice(0, 120);
    const etdRaw = typeof body['etd'] === 'string' && body['etd'].trim() !== '' ? body['etd'].trim().slice(0, 40) : null;
    // The update lists its scans oldest first; a booking keeps the newest first, as the tracking answer does.
    const activities = activitiesFrom(Array.isArray(body['scans']) ? [...body['scans']].reverse() : []);

    const outcome = await withOrgContext(sql, target.acting_user, target.org_id, async (tx) => {
      const [b] = await tx<{ id: string; shipment_id: string }[]>`select id, shipment_id from shiprocket_bookings where awb_code = ${awb}`;
      if (b === undefined) return 'unmatched' as const;
      await tx`update shiprocket_bookings set status_code = coalesce(${code}, status_code), status_label = coalesce(${label}, status_label),
                 etd = coalesce(${etdRaw}, etd),
                 activities = case when ${activities.length > 0} then ${tx.json(activities as unknown as postgres.JSONValue)} else activities end,
                 tracked_at = now(), updated_at = now()
               where id = ${b.id}::uuid`;
      await applyStatus(tx, b.shipment_id, code, deliveredDateIn(activities));
      await tx`update shiprocket_connections set last_synced_at = now(), updated_at = now() where id = ${connectionId}::uuid`;
      return 'applied' as const;
    });
    return reply.code(200).send({ outcome });
  });
}
