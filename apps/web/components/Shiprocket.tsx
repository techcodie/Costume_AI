'use client';

/**
 * COURIER PARTNERS' SHIPROCKET CONNECTION (preview36 7834–7857).
 *
 * The design's integration banner — Shiprocket, Connected or Not connected,
 * and "Open Dashboard" — and, on each shipment, what the design's Track and
 * Schedule buttons stand for: booking it with Shiprocket (the courier
 * Shiprocket assigns and its AWB), asking for the pickup, the label, and the
 * tracking. Each studio connects its own Shiprocket account by its API user.
 *
 * Nothing here is invented. A courier name, an AWB, a status or a scan is
 * shown only when Shiprocket returned it for this shipment; the design's
 * "17 couriers" and "Last sync 4 min ago" become the real time of the last
 * update, or nothing. When Shiprocket refuses, its words are on the shipment.
 */
import { useCallback, useEffect, useState } from 'react';

import { ConfirmAction } from './ConfirmAction';

export interface ShiprocketConnection {
  /** False when the server holds no key for connections (SHIPROCKET_CREDENTIALS_KEY). */
  available: boolean;
  connected: boolean;
  status: 'active' | 'needs_reconnect' | null;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  updates: { address: string; tokenSaved: boolean } | null;
  mayManage: boolean;
}

export interface ShiprocketActivity { date: string | null; activity: string | null; location: string | null; label: string | null }

export interface ShiprocketBooking {
  shipmentId: string;
  ordered: boolean;
  awb: string | null;
  courierName: string | null;
  pickupScheduledFor: string | null;
  pickupReference: string | null;
  labelUrl: string | null;
  statusCode: number | null;
  statusLabel: string | null;
  etd: string | null;
  activities: ShiprocketActivity[];
  trackedAt: string | null;
  lastError: { step: string; message: string; at: string | null } | null;
  bookedAt: string | null;
}

/** What the per-shipment block needs from a shipment row. */
export interface ShiprocketShipmentRow {
  id: string; title: string; status: string; trackingRef: string | null; toLabel: string;
  lengthCm?: number | null; widthCm?: number | null; heightCm?: number | null; weightKg?: number | null; deliverAddress?: string | null;
}

export interface ShiprocketState {
  connection: ShiprocketConnection | null;
  bookings: Map<string, ShiprocketBooking>;
  failed: boolean;
  reload: () => Promise<void>;
  keep: (booking: ShiprocketBooking) => void;
}

/** The connection and this production's bookings, by shipment id. */
export function useShiprocket(): ShiprocketState {
  const [connection, setConnection] = useState<ShiprocketConnection | null>(null);
  const [bookings, setBookings] = useState<Map<string, ShiprocketBooking>>(new Map());
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const [c, b] = await Promise.all([fetch('/api/shiprocket/connection').catch(() => null), fetch('/api/shiprocket/bookings').catch(() => null)]);
    if (c === null || b === null || !c.ok || !b.ok) { setFailed(true); return; }
    setFailed(false);
    setConnection((await c.json()) as ShiprocketConnection);
    const list = ((await b.json()) as { bookings: ShiprocketBooking[] }).bookings;
    setBookings(new Map(list.map((x) => [x.shipmentId, x])));
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  const keep = useCallback((booking: ShiprocketBooking) => {
    setBookings((m) => new Map(m).set(booking.shipmentId, booking));
  }, []);
  return { connection, bookings, failed, reload, keep };
}

function ago(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

async function said(r: Response, fallback: string): Promise<string> {
  const body = (await r.json().catch(() => ({}))) as { message?: unknown; error?: unknown };
  return typeof body.message === 'string' ? body.message : typeof body.error === 'string' ? body.error : fallback;
}

/* ── the banner ── */

export function ShiprocketBanner({ sr, testid }: { sr: ShiprocketState; testid: string }): React.ReactElement {
  const c = sr.connection;
  const [form, setForm] = useState<{ open: boolean; email: string; password: string; token: string; busy: boolean; error: string | null }>(
    { open: false, email: '', password: '', token: '', busy: false, error: null });

  const connect = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setForm((f) => ({ ...f, busy: true, error: null }));
    const r = await fetch('/api/shiprocket/connection', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: form.email.trim(), password: form.password, ...(form.token.trim() === '' ? {} : { updatesToken: form.token.trim() }) }),
    }).catch(() => null);
    if (r === null || !r.ok) {
      const message = r === null ? 'The connection could not be saved. Try again.' : await said(r, 'The connection could not be saved.');
      // The password is never kept after an attempt.
      setForm((f) => ({ ...f, busy: false, password: '', error: message }));
      return;
    }
    setForm({ open: false, email: '', password: '', token: '', busy: false, error: null });
    await sr.reload();
  };

  const disconnect = async (): Promise<void> => {
    await fetch('/api/shiprocket/connection', { method: 'DELETE' }).catch(() => null);
    await sr.reload();
  };

  const connected = c !== null && c.connected && c.status === 'active';
  const reconnect = c !== null && c.connected && c.status === 'needs_reconnect';
  let line: React.ReactNode = null;
  if (c !== null && !c.available) line = 'Shiprocket is not set up on this server yet — the platform team sets it up.';
  else if (c !== null && reconnect) line = 'Shiprocket no longer accepts the saved API user — connect again.';
  else if (c !== null && !c.connected) {
    line = c.mayManage
      ? 'To connect, the studio needs a Shiprocket account and its API user.'
      : 'To connect, the studio’s owner or an admin needs a Shiprocket account and its API user.';
  }

  return (
    <section className="shiprocket" data-testid={`${testid}-shiprocket`} data-state={c === null ? 'loading' : connected ? 'connected' : reconnect ? 'reconnect' : c.available ? 'not-connected' : 'unavailable'}>
      <div className="shiprocket__logo" aria-hidden="true">SR</div>
      <div className="shiprocket__body">
        <b className="shiprocket__title">Shiprocket integration</b>
        {c === null ? null : connected ? (
          <span className="shiprocket__status is-on" data-testid={`${testid}-shiprocket-status`}>
            Connected{c.lastSyncedAt === null ? '' : ` · Last sync ${ago(c.lastSyncedAt)}`}
          </span>
        ) : (
          <span className={reconnect ? 'shiprocket__status is-warn' : 'shiprocket__status is-off'} data-testid={`${testid}-shiprocket-status`}>
            {reconnect ? 'Needs connecting again' : 'Not connected'}
          </span>
        )}
        {line === null ? null : <small className="shiprocket__line" data-testid={`${testid}-shiprocket-line`}>{line}</small>}
        {sr.failed ? <small className="tprof__error" role="alert">Shiprocket’s connection could not be read. That is a failed request, not a missing connection.</small> : null}
      </div>
      <div className="shiprocket__actions">
        {connected ? (
          <a className="button button--ghost button--sm" href="https://app.shiprocket.in/" target="_blank" rel="noopener noreferrer" data-testid={`${testid}-shiprocket-dashboard`}>Open dashboard</a>
        ) : null}
        {c !== null && c.available && c.mayManage && !connected && !form.open ? (
          <button type="button" className="button button--sm" data-testid={`${testid}-shiprocket-connect`}
            onClick={() => setForm((f) => ({ ...f, open: true, error: null }))}>{reconnect ? 'Connect again' : 'Connect'}</button>
        ) : null}
        {connected && c.mayManage ? (
          <ConfirmAction label="Disconnect" confirmLabel="Disconnect Shiprocket" testid={`${testid}-shiprocket-disconnect`}
            consequence="Bookings made so far stay on their shipments; new ones need Shiprocket connected again."
            onConfirm={() => { void disconnect(); }} className="button button--ghost button--sm" />
        ) : null}
      </div>

      {form.open ? (
        <form className="shiprocket__form" onSubmit={(e) => { void connect(e); }} data-testid={`${testid}-shiprocket-form`}>
          <p className="shiprocket__hint">Create the API user in Shiprocket under Settings › API.</p>
          <label className="libgrid__field"><span className="phx__label">API user email</span>
            <input className="phx__input" type="email" autoComplete="off" value={form.email} maxLength={254} data-testid={`${testid}-shiprocket-email`}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">API user password</span>
            <input className="phx__input" type="password" autoComplete="new-password" value={form.password} maxLength={200} data-testid={`${testid}-shiprocket-password`}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">Tracking updates token (optional)</span>
            <input className="phx__input" type="password" autoComplete="new-password" value={form.token} maxLength={200} data-testid={`${testid}-shiprocket-token`}
              onChange={(e) => setForm((f) => ({ ...f, token: e.target.value }))} /></label>
          <div className="shiprocket__form-actions">
            <button type="submit" className="button button--sm" disabled={form.busy} data-testid={`${testid}-shiprocket-save`}>{form.busy ? 'Connecting…' : 'Connect'}</button>
            <button type="button" className="button button--ghost button--sm" onClick={() => setForm({ open: false, email: '', password: '', token: '', busy: false, error: null })}>Cancel</button>
          </div>
          {form.error === null ? null : <p className="tprof__error" role="alert" data-testid={`${testid}-shiprocket-error`}>{form.error}</p>}
        </form>
      ) : null}

      {connected && c.mayManage && c.updates !== null ? (
        <details className="shiprocket__updates" data-testid={`${testid}-shiprocket-updates`}>
          <summary>Tracking updates</summary>
          <p>In Shiprocket, Settings › API › Webhooks: add this address with the same token.</p>
          <code className="shiprocket__address">{c.updates.address}</code>
          <p>{c.updates.tokenSaved ? 'A token is saved.' : 'No token is saved, so updates are refused until the studio connects again with one.'}</p>
        </details>
      ) : null}
    </section>
  );
}

/* ── one shipment ── */

const STEP: Record<string, string> = { book: 'Booking', pickup: 'Pickup', label: 'Label', track: 'Tracking' };

interface BookForm {
  pickupLocation: string; name: string; phone: string; email: string; address: string; city: string; state: string; pincode: string;
  lengthCm: string; widthCm: string; heightCm: string; weightKg: string; value: string;
}

export function ShiprocketShipment({ shipment, sr, testid, onShipmentChanged }: {
  shipment: ShiprocketShipmentRow; sr: ShiprocketState; testid: string; onShipmentChanged: () => Promise<void>;
}): React.ReactElement | null {
  const c = sr.connection;
  const booking = sr.bookings.get(shipment.id) ?? null;
  const live = c !== null && c.connected && c.status === 'active';
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<BookForm | null>(null);
  const [locations, setLocations] = useState<{ name: string; city: string | null }[] | null>(null);
  const [locationsError, setLocationsError] = useState<string | null>(null);

  const bookable = live && booking === null && shipment.status === 'pickup_pending' && shipment.trackingRef === null;
  const unfinished = live && booking !== null && booking.ordered && booking.awb === null;
  // Nothing Shiprocket holds for this shipment and nothing to ask of it: no block at all.
  if (booking === null && !bookable && form === null && error === null) return null;

  const open = async (): Promise<void> => {
    const n = (v: number | null | undefined): string => (v === null || v === undefined ? '' : String(v));
    setForm({
      pickupLocation: '', name: shipment.toLabel, phone: '', email: '', address: shipment.deliverAddress ?? '', city: '', state: '', pincode: '',
      lengthCm: n(shipment.lengthCm), widthCm: n(shipment.widthCm), heightCm: n(shipment.heightCm), weightKg: n(shipment.weightKg), value: '',
    });
    setError(null);
    setLocationsError(null);
    const r = await fetch('/api/shiprocket/pickup-locations').catch(() => null);
    if (r === null || !r.ok) { setLocationsError(r === null ? 'Shiprocket’s pickup addresses could not be read.' : await said(r, 'Shiprocket’s pickup addresses could not be read.')); return; }
    const list = ((await r.json()) as { locations: { name: string; city: string | null }[] }).locations;
    setLocations(list);
    // Chosen by the person — unless the account has exactly one, which is then the only answer, not a guess by position.
    const only = list.length === 1 ? list[0]?.name ?? '' : '';
    setForm((f) => (f === null ? f : { ...f, pickupLocation: f.pickupLocation === '' ? only : f.pickupLocation }));
  };

  /** One action against the API; the booking it answers with is kept, and its refusal shown in words. */
  const act = async (step: string, path: string, body?: unknown): Promise<{ url?: string } | null> => {
    setBusy(step);
    setError(null);
    const r = await fetch(`/api/shipments/${shipment.id}/shiprocket/${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}),
    }).catch(() => null);
    setBusy(null);
    if (r === null) { setError('The request did not reach the server. Try again.'); return null; }
    const answer = (await r.json().catch(() => ({}))) as { booking?: ShiprocketBooking | null; message?: string; error?: string; url?: string };
    if (answer.booking !== undefined && answer.booking !== null) sr.keep(answer.booking);
    if (!r.ok) {
      // A refusal kept on the booking shows there; anything else shows here.
      if (answer.booking === undefined || answer.booking === null) setError(answer.message ?? answer.error ?? 'Shiprocket could not be reached.');
      if (answer.error === 'shiprocket_reconnect' || answer.error === 'shiprocket_not_connected') await sr.reload();
      return null;
    }
    return answer;
  };

  const book = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (form === null) return;
    const num = (v: string): number => Number(v.replace(',', '.'));
    const done = await act('book', 'book', {
      pickupLocation: form.pickupLocation,
      receiver: { name: form.name, phone: form.phone, email: form.email, address: form.address, city: form.city, state: form.state, pincode: form.pincode },
      box: { lengthCm: num(form.lengthCm), widthCm: num(form.widthCm), heightCm: num(form.heightCm), weightKg: num(form.weightKg) },
      declaredValue: Math.round(num(form.value)),
    });
    if (done !== null) { setForm(null); await onShipmentChanged(); }
  };

  const field = (key: keyof BookForm, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}): React.ReactElement => (
    <label className="libgrid__field"><span className="phx__label">{label}</span>
      <input className="phx__input" value={form?.[key] ?? ''} data-testid={`${testid}-sr-${key}`} {...props}
        onChange={(e) => { const v = e.target.value; setForm((f) => (f === null ? f : { ...f, [key]: v })); }} /></label>
  );

  return (
    <div className="shiprocket-ship" data-testid={`${testid}-sr`}>
      {booking !== null && booking.awb !== null ? (
        <p className="shiprocket-ship__line" data-testid={`${testid}-sr-booked`}>
          <span>Shiprocket</span>
          {booking.courierName === null ? null : <span>{booking.courierName}</span>}
          <span className="tprof__mono" data-testid={`${testid}-sr-awb`}>AWB {booking.awb}</span>
          {booking.statusLabel === null ? null : <span className="shiprocket-ship__state" data-testid={`${testid}-sr-state`}>{booking.statusLabel}</span>}
          {booking.etd === null ? null : <span>Expected {booking.etd.slice(0, 10)}</span>}
          {booking.pickupScheduledFor === null ? null : <span data-testid={`${testid}-sr-pickup-on`}>Pickup {booking.pickupScheduledFor.slice(0, 16)}</span>}
        </p>
      ) : null}

      {live ? (
        <div className="shiprocket-ship__actions">
          {bookable && form === null ? (
            <button type="button" className="button button--ghost button--small" data-testid={`${testid}-sr-book`} onClick={() => { void open(); }}>Book with Shiprocket</button>
          ) : null}
          {unfinished ? (
            <button type="button" className="button button--ghost button--small" disabled={busy !== null} data-testid={`${testid}-sr-retry`}
              onClick={() => { void act('book', 'book').then((d) => (d === null ? undefined : onShipmentChanged())); }}>{busy === 'book' ? 'Booking…' : 'Try booking again'}</button>
          ) : null}
          {booking !== null && booking.awb !== null ? (
            <>
              {booking.pickupScheduledFor === null ? (
                <button type="button" className="button button--ghost button--small" disabled={busy !== null} data-testid={`${testid}-sr-pickup`}
                  onClick={() => { void act('pickup', 'pickup').then(() => onShipmentChanged()); }}>{busy === 'pickup' ? 'Requesting…' : 'Request pickup'}</button>
              ) : null}
              {booking.labelUrl === null ? (
                <button type="button" className="button button--ghost button--small" disabled={busy !== null} data-testid={`${testid}-sr-label`}
                  onClick={() => { void act('label', 'label'); }}>{busy === 'label' ? 'Making…' : 'Make label'}</button>
              ) : (
                <a className="button button--ghost button--small" href={booking.labelUrl} target="_blank" rel="noopener noreferrer" data-testid={`${testid}-sr-label-open`}>Open label</a>
              )}
              <button type="button" className="button button--ghost button--small" disabled={busy !== null} data-testid={`${testid}-sr-track`}
                onClick={() => { void act('track', 'track').then(() => onShipmentChanged()); }}>{busy === 'track' ? 'Tracking…' : 'Track'}</button>
            </>
          ) : null}
        </div>
      ) : null}

      {form !== null ? (
        <form className="shiprocket-ship__form" onSubmit={(e) => { void book(e); }} data-testid={`${testid}-sr-form`}>
          <label className="libgrid__field"><span className="phx__label">Pickup address</span>
            <select className="pid__select" value={form.pickupLocation} data-testid={`${testid}-sr-pickupLocation`}
              onChange={(e) => { const v = e.target.value; setForm((f) => (f === null ? f : { ...f, pickupLocation: v })); }}>
              <option value="">{locations === null ? 'Reading Shiprocket…' : 'Choose'}</option>
              {(locations ?? []).map((l) => <option key={l.name} value={l.name}>{l.city === null ? l.name : `${l.name} · ${l.city}`}</option>)}
            </select></label>
          {field('name', 'Receiver', { maxLength: 100 })}
          {field('phone', 'Phone (10 digits)', { inputMode: 'tel', maxLength: 14 })}
          {field('email', 'Email', { type: 'email', maxLength: 200 })}
          {field('address', 'Delivery address', { maxLength: 300 })}
          {field('city', 'City', { maxLength: 30 })}
          {field('state', 'State', { maxLength: 60 })}
          {field('pincode', 'PIN code', { inputMode: 'numeric', maxLength: 7 })}
          {field('lengthCm', 'Length, cm', { inputMode: 'decimal' })}
          {field('widthCm', 'Width, cm', { inputMode: 'decimal' })}
          {field('heightCm', 'Height, cm', { inputMode: 'decimal' })}
          {field('weightKg', 'Weight, kg', { inputMode: 'decimal' })}
          {field('value', 'Declared value, ₹', { inputMode: 'numeric' })}
          <div className="shiprocket__form-actions">
            <button type="submit" className="button button--sm" disabled={busy !== null || locations === null || locations.length === 0} data-testid={`${testid}-sr-submit`}>
              {busy === 'book' ? 'Booking…' : 'Book'}</button>
            <button type="button" className="button button--ghost button--sm" onClick={() => setForm(null)}>Cancel</button>
          </div>
          {locationsError === null ? null : <p className="tprof__error" role="alert">{locationsError}</p>}
          {locations !== null && locations.length === 0 ? <p className="tprof__muted">Add a pickup address in Shiprocket first.</p> : null}
        </form>
      ) : null}

      {error === null ? null : <p className="tprof__error" role="alert" data-testid={`${testid}-sr-error`}>{error}</p>}
      {booking === null || booking.lastError === null ? null : (
        <p className="tprof__error" role="alert" data-testid={`${testid}-sr-refusal`} data-step={booking.lastError.step}>
          {STEP[booking.lastError.step] ?? 'Shiprocket'}: {booking.lastError.message}
        </p>
      )}

      {booking !== null && booking.activities.length > 0 ? (
        <details className="shiprocket-ship__tracking" data-testid={`${testid}-sr-tracking`}>
          <summary>Tracking · {booking.activities.length} {booking.activities.length === 1 ? 'scan' : 'scans'}</summary>
          <ol className="shiprocket-ship__scans">
            {booking.activities.map((a, i) => (
              // Shiprocket's scans carry no id of their own, and this list is never edited or reordered here.
              <li key={`${a.date ?? ''}|${a.activity ?? ''}|${i}`} data-testid={`${testid}-sr-scan`}>
                <span className="tprof__mono">{a.date ?? ''}</span> {a.activity ?? a.label ?? ''}{a.location === null ? '' : ` · ${a.location}`}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}
