'use client';

/**
 * SHIPPING (design 10390–10479; Designer Home's Courier Partners, 6237–6260).
 *
 * Left, couriers your team uses — service, usual days and cost when entered,
 * and "On time N of M" computed from this production's shipments. Right,
 * shipments recorded by hand, with Track (the courier's own page, from the
 * pattern the team entered) or Copy reference, and this month's courier spend
 * and average per shipment, computed by the API.
 *
 * Above both, the design's Shiprocket integration (preview36 7834–7857):
 * Connected or Not connected, the studio's own account connected by an owner
 * or admin, and on each shipment booking, pickup, label and tracking through
 * it (components/Shiprocket.tsx). Recording by hand stays as it was.
 *
 * Two layouts. `board` (the default, a workshop's Shipping tab): couriers and
 * shipments side by side. `p36` (the designer's Courier Partners, as preview36
 * draws `dw-courier`, design 7834–7860): the banner, then "Active Shipments"
 * as one-line rows — the parcel, what and its route, courier and reference,
 * cost, a status pill and the row's actions — then the couriers under them.
 */
import { useCallback, useEffect, useState } from 'react';

import { money } from '../lib/money';
import { addedBy, dueText } from '../lib/tailors';
import { ConfirmAction } from './ConfirmAction';
import { ShiprocketBanner, ShiprocketShipment, useShiprocket } from './Shiprocket';
import { TitleHead } from './TitleHead';
import { TOAST_EVENT } from './Toast';

interface Courier {
  id: string; name: string; service: string | null; usualDays: string | null; usualCostMinor: number | null;
  currency: string | null; trackingUrlPattern: string | null; onTime: { n: number; of: number } | null; createdBy: string; createdAt: string;
}
interface Shipment {
  id: string; title: string; fromLabel: string; toLabel: string; vendorName: string | null; courierId: string | null; courierName: string | null;
  trackingRef: string | null; trackingUrl: string | null; costMinor: number | null; currency: string | null; status: string;
  shippedOn: string | null; dueOn: string | null; deliveredOn: string | null; dueInDays: number | null; createdBy: string; createdAt: string;
  /** The box and the destination (0113), which a Shiprocket booking starts from. */
  lengthCm?: number | null; widthCm?: number | null; heightCm?: number | null; weightKg?: number | null; deliverAddress?: string | null;
}

const STATUS_LABEL: Record<string, string> = { pickup_pending: 'Pickup pending', in_transit: 'In transit', delivered: 'Delivered', cancelled: 'Cancelled' };

export function ShippingBoard({ vendorId = null, vendorName = null, testid = 'shipping', layout = 'board' }: {
  vendorId?: string | null; vendorName?: string | null; testid?: string;
  /** `p36`: preview36's Courier Partners rows (see above). The default keeps the board. */
  layout?: 'board' | 'p36';
}): React.ReactElement {
  const [couriers, setCouriers] = useState<Courier[] | null>(null);
  const [shipments, setShipments] = useState<Shipment[] | null>(null);
  const [month, setMonth] = useState<{ currency: string; totalMinor: number; shipments: number; averageMinor: number }[]>([]);
  const [failed, setFailed] = useState(false);
  const [courierForm, setCourierForm] = useState<{ open: boolean; name: string; service: string; usualDays: string; cost: string; pattern: string }>(
    { open: false, name: '', service: '', usualDays: '', cost: '', pattern: '' });
  const [ship, setShip] = useState({ open: false, title: '', fromLabel: vendorName ?? '', toLabel: '', courierId: '', trackingRef: '', cost: '', dueOn: '' });
  const [error, setError] = useState<string | null>(null);
  const sr = useShiprocket();

  const load = useCallback(async () => {
    const [c, s] = await Promise.all([
      fetch('/api/couriers').catch(() => null),
      fetch(vendorId === null ? '/api/project-shipments' : `/api/project-shipments?vendorId=${vendorId}`).catch(() => null),
    ]);
    if (c === null || s === null || !c.ok || !s.ok) { setFailed(true); return; }
    setCouriers(((await c.json()) as { couriers: Courier[] }).couriers);
    const body = (await s.json()) as { shipments: Shipment[]; thisMonth: typeof month };
    setShipments(body.shipments);
    setMonth(body.thisMonth);
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const addCourier = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (courierForm.name.trim() === '') { setError('Give the courier a name.'); return; }
    const cost = courierForm.cost.trim() === '' ? null : Math.round(Number(courierForm.cost) * 100);
    const r = await fetch('/api/couriers', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: courierForm.name.trim(), service: courierForm.service.trim() || null, usualDays: courierForm.usualDays.trim() || null,
        trackingUrlPattern: courierForm.pattern.trim() || null, usualCostMinor: cost, currency: cost === null ? null : 'INR',
      }),
    });
    if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
    setCourierForm({ open: false, name: '', service: '', usualDays: '', cost: '', pattern: '' }); setError(null);
    await load();
  };

  const record = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (ship.title.trim() === '' || ship.fromLabel.trim() === '' || ship.toLabel.trim() === '') {
      setError('A shipment needs a title, where it is from and where it is going.'); return;
    }
    const cost = ship.cost.trim() === '' ? null : Math.round(Number(ship.cost) * 100);
    const r = await fetch('/api/project-shipments', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: ship.title.trim(), fromLabel: ship.fromLabel.trim(), toLabel: ship.toLabel.trim(), vendorId,
        courierId: ship.courierId === '' ? null : ship.courierId, trackingRef: ship.trackingRef.trim() || null,
        costMinor: cost, currency: cost === null ? null : 'INR', shippedOn: new Date().toISOString().slice(0, 10),
        dueOn: ship.dueOn === '' ? null : ship.dueOn,
      }),
    });
    if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
    setShip({ open: false, title: '', fromLabel: vendorName ?? '', toLabel: '', courierId: '', trackingRef: '', cost: '', dueOn: '' }); setError(null);
    await load();
  };

  const move = async (id: string, status: string): Promise<void> => {
    await fetch(`/api/shipments/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }) });
    await load();
  };

  const copy = async (ref: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(ref);
      window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: 'Reference copied' }));
    } catch {
      window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: `Copy failed — the reference is ${ref}` }));
    }
  };

  const couriersPanel = (
      <section className="tprof__panel" data-testid={`${testid}-couriers`}>
        <div className="tprof__panel-head">
          <h3 className="tprof__panel-title">Couriers {couriers === null ? null : <span className="tprof__pill">{couriers.length}</span>}</h3>
          <button type="button" className="button button--sm" data-testid={`${testid}-courier-add`}
            onClick={() => setCourierForm((f) => ({ ...f, open: !f.open }))}>{courierForm.open ? 'Close' : '+ Add courier'}</button>
        </div>
        {courierForm.open ? (
          <form className="libgrid__form" onSubmit={(e) => { void addCourier(e); }} data-testid={`${testid}-courier-form`}>
            <label className="libgrid__field"><span className="phx__label">Name</span>
              <input className="phx__input" value={courierForm.name} maxLength={80} data-testid={`${testid}-courier-name`}
                onChange={(e) => setCourierForm((f) => ({ ...f, name: e.target.value }))} /></label>
            <label className="libgrid__field"><span className="phx__label">Service (optional)</span>
              <input className="phx__input" value={courierForm.service} maxLength={80} onChange={(e) => setCourierForm((f) => ({ ...f, service: e.target.value }))} /></label>
            <label className="libgrid__field"><span className="phx__label">Usual days (optional)</span>
              <input className="phx__input" value={courierForm.usualDays} maxLength={40} placeholder="e.g. 2–3 days" onChange={(e) => setCourierForm((f) => ({ ...f, usualDays: e.target.value }))} /></label>
            <label className="libgrid__field"><span className="phx__label">Usual cost, INR (optional)</span>
              <input className="phx__input" inputMode="decimal" value={courierForm.cost} onChange={(e) => setCourierForm((f) => ({ ...f, cost: e.target.value }))} /></label>
            <label className="libgrid__field"><span className="phx__label">Tracking link with {'{ref}'} (optional)</span>
              <input className="phx__input" value={courierForm.pattern} maxLength={300} placeholder="https://…/{ref}" data-testid={`${testid}-courier-pattern`}
                onChange={(e) => setCourierForm((f) => ({ ...f, pattern: e.target.value }))} /></label>
            <button type="submit" className="button button--sm" data-testid={`${testid}-courier-save`}>Save courier</button>
          </form>
        ) : null}
        {couriers !== null && couriers.length === 0 ? <p className="tprof__muted" data-testid={`${testid}-couriers-empty`}>No couriers yet. Add the ones your team books.</p> : null}
        <ul className="tprof__orders">
          {(couriers ?? []).map((c) => (
            <li key={c.id} className="tprof__order" data-testid={`${testid}-courier`} data-courier={c.id}>
              <div className="tprof__order-main"><b>{c.name}</b>{c.service === null ? null : <span>{c.service}</span>}</div>
              <div className="tprof__order-meta">
                {c.usualDays === null ? null : <span>{c.usualDays}</span>}
                {c.usualCostMinor === null || c.currency === null ? null : <span className="tprof__mono">usually {money(c.usualCostMinor, c.currency)}</span>}
                {c.onTime === null ? null : <span className="tprof__mono" data-testid={`${testid}-courier-ontime`}>On time {c.onTime.n} of {c.onTime.of}</span>}
                <span className="tprof__who">{addedBy(c.createdBy, c.createdAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
  );

  const recordButton = (
    <button type="button" className="button button--sm" data-testid={`${testid}-record`}
      onClick={() => setShip((s) => ({ ...s, open: !s.open }))}>{ship.open ? 'Close' : '+ Record shipment'}</button>
  );
  const p36 = layout === 'p36';

  const shipmentsPanel = (
      <section className={p36 ? 'pvo-ship__shipments' : 'tprof__panel'} data-testid={`${testid}-shipments`}>
        {p36 ? (
          /* preview36's `h3.title` "Active Shipments" — recording one by hand stays, as the row's action. */
          <TitleHead title="Active Shipments" aside={recordButton} />
        ) : (
          <div className="tprof__panel-head">
            <h3 className="tprof__panel-title">Shipments {shipments === null ? null : <span className="tprof__pill">{shipments.length}</span>}</h3>
            {recordButton}
          </div>
        )}
        {month.length === 0 ? null : (
          <p className="tship__spend tprof__mono" data-testid={`${testid}-spend`}>
            {month.map((m) => `Courier spend this month ${money(m.totalMinor, m.currency)} · Average per shipment ${money(m.averageMinor, m.currency)}`).join(' · ')}
          </p>
        )}
        {ship.open ? (
          <form className="libgrid__form" onSubmit={(e) => { void record(e); }} data-testid={`${testid}-form`}>
            <label className="libgrid__field"><span className="phx__label">What</span>
              <input className="phx__input" value={ship.title} maxLength={200} data-testid={`${testid}-title`} onChange={(e) => setShip((s) => ({ ...s, title: e.target.value }))} /></label>
            <label className="libgrid__field"><span className="phx__label">From</span>
              <input className="phx__input" value={ship.fromLabel} maxLength={120} data-testid={`${testid}-from`} onChange={(e) => setShip((s) => ({ ...s, fromLabel: e.target.value }))} /></label>
            <label className="libgrid__field"><span className="phx__label">To</span>
              <input className="phx__input" value={ship.toLabel} maxLength={120} data-testid={`${testid}-to`} onChange={(e) => setShip((s) => ({ ...s, toLabel: e.target.value }))} /></label>
            <label className="libgrid__field"><span className="phx__label">Courier</span>
              <select className="pid__select" value={ship.courierId} data-testid={`${testid}-ship-courier`} onChange={(e) => setShip((s) => ({ ...s, courierId: e.target.value }))}>
                <option value="">None recorded</option>
                {(couriers ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>
            <label className="libgrid__field"><span className="phx__label">Tracking reference (optional)</span>
              <input className="phx__input" value={ship.trackingRef} maxLength={80} data-testid={`${testid}-ref`} onChange={(e) => setShip((s) => ({ ...s, trackingRef: e.target.value }))} /></label>
            <label className="libgrid__field"><span className="phx__label">Cost, INR (optional)</span>
              <input className="phx__input" inputMode="decimal" value={ship.cost} data-testid={`${testid}-cost`} onChange={(e) => setShip((s) => ({ ...s, cost: e.target.value }))} /></label>
            <label className="libgrid__field"><span className="phx__label">Due (optional)</span>
              <input type="date" className="phx__input" value={ship.dueOn} onChange={(e) => setShip((s) => ({ ...s, dueOn: e.target.value }))} /></label>
            <button type="submit" className="button button--sm" data-testid={`${testid}-save`}>Record</button>
          </form>
        ) : null}
        {error === null ? null : <p className="tprof__error" role="alert" data-testid={`${testid}-error`}>{error}</p>}
        {failed ? <p className="tprof__error" role="alert">Shipping could not be read. That is a failed request, not an empty list.</p> : null}
        {shipments !== null && shipments.length === 0 ? <p className="tprof__muted" data-testid={`${testid}-empty`}>No shipments recorded in this production yet.</p> : null}
        <ul className={p36 ? 'pvo-ship__rows' : 'tprof__orders'}>
          {(shipments ?? []).map((s) => {
            const due = dueText(s.dueInDays);
            const actions = (
              <>
                {s.trackingUrl !== null ? (
                  <a className="button button--ghost button--small" href={s.trackingUrl} target="_blank" rel="noopener noreferrer" data-testid={`${testid}-track-${s.id}`}>Track</a>
                ) : s.trackingRef !== null ? (
                  <button type="button" className="button button--ghost button--small" data-testid={`${testid}-copy-${s.id}`}
                    onClick={() => { void copy(s.trackingRef ?? ''); }}>Copy reference</button>
                ) : null}
                {s.status === 'pickup_pending' ? <button type="button" className="button button--ghost button--small" onClick={() => { void move(s.id, 'in_transit'); }}>Mark in transit</button> : null}
                {s.status === 'in_transit' || s.status === 'pickup_pending' ? (
                  <button type="button" className="button button--ghost button--small" data-testid={`${testid}-deliver-${s.id}`}
                    onClick={() => { void move(s.id, 'delivered'); }}>Mark delivered</button>
                ) : null}
                <ConfirmAction label="Delete" confirmLabel="Delete shipment" consequence={`Remove “${s.title}”? It cannot be undone.`}
                  onConfirm={() => { void fetch(`/api/shipments/${s.id}`, { method: 'DELETE' }).then(load); }}
                  testid={`${testid}-delete-${s.id}`} className="button button--ghost button--small" />
              </>
            );
            if (p36) {
              /* preview36's `.ship-table-row`: 📦 · what and its route · courier and reference · cost · status · actions. */
              return (
                <li key={s.id} className="pvo-ship__row" data-testid={`${testid}-row`} data-shipment={s.id} data-status={s.status}>
                  <span className="pvo-ship__icon" aria-hidden="true">📦</span>
                  <div className="pvo-ship__name">
                    <b>{s.title}</b>
                    <small>{s.fromLabel} → {s.toLabel}</small>
                    <small className="pvo-ship__who">{addedBy(s.createdBy, s.createdAt)}{due === null ? null : <span className={`tprof__due${(s.dueInDays ?? 0) < 0 ? ' is-late' : ''}`}> · {due}</span>}</small>
                  </div>
                  <div className="pvo-ship__txt">{[s.courierName, s.trackingRef].filter((x): x is string => x !== null).join(' · ') || 'No courier recorded'}</div>
                  <div className="pvo-ship__txt">{s.costMinor === null || s.currency === null ? '—' : money(s.costMinor, s.currency)}</div>
                  <span className={`pvo-ship__pill is-${s.status}`}>{STATUS_LABEL[s.status] ?? s.status}</span>
                  <div className="pvo-ship__acts">{actions}</div>
                  <div className="pvo-ship__more"><ShiprocketShipment shipment={s} sr={sr} testid={testid} onShipmentChanged={load} /></div>
                </li>
              );
            }
            return (
              <li key={s.id} className="tprof__order" data-testid={`${testid}-row`} data-shipment={s.id} data-status={s.status}>
                <div className="tprof__order-main">
                  <b>{s.title}</b>
                  <span>{s.fromLabel} → {s.toLabel}</span>
                  <span className={`tprof__status is-${s.status}`}>{STATUS_LABEL[s.status] ?? s.status}</span>
                  {due === null ? null : <span className={`tprof__due${(s.dueInDays ?? 0) < 0 ? ' is-late' : ''}`}>{due}</span>}
                </div>
                <div className="tprof__order-meta">
                  {s.courierName === null ? null : <span>{s.courierName}</span>}
                  {s.costMinor === null || s.currency === null ? null : <span className="tprof__mono">{money(s.costMinor, s.currency)}</span>}
                  <span className="tprof__who">{addedBy(s.createdBy, s.createdAt)}</span>
                </div>
                <div className="tprof__order-actions">{actions}</div>
                <ShiprocketShipment shipment={s} sr={sr} testid={testid} onShipmentChanged={load} />
              </li>
            );
          })}
        </ul>
      </section>
  );

  return p36 ? (
    <div className="pvo-ship" data-testid={testid}>
      <ShiprocketBanner sr={sr} testid={testid} />
      {shipmentsPanel}
      {couriersPanel}
    </div>
  ) : (
    <div className="tship" data-testid={testid}>
      <ShiprocketBanner sr={sr} testid={testid} />
      {couriersPanel}
      {shipmentsPanel}
    </div>
  );
}
