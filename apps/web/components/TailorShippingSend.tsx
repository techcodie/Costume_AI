'use client';

/**
 * THE SHIPPING TAB (preview25 `tpShip`, design line 16274; Update 3, Prompt
 * 3b): a shipment from this workshop — the pickup, the box, a courier partner
 * and a slot — and a label card for each shipment.
 *
 * ── NOTHING ON A LABEL IS INVENTED ──
 *
 * The design priced every courier from a constant and printed an AWB and a
 * barcode from the clock. Here a courier shows its usual cost only when your
 * team entered one; the AWB is the courier's reference only once the courier
 * issued it, and until then the card says who will; and there is no barcode,
 * because a barcode drawn from digits that are not a real AWB is a picture of
 * a claim. The courier's API is not connected, and the page says so.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { money } from '../lib/money';
import { dayText } from '../lib/tailor-requests';
import { hrefFor } from '../lib/entities';

interface Courier { id: string; name: string; service: string | null; usualDays: string | null; usualCostMinor: number | null; currency: string | null }
interface Shipment {
  id: string; title: string; courierName: string | null; trackingRef: string | null; status: string; createdAt: string;
  fromLabel: string; toLabel: string; lengthCm: number | null; widthCm: number | null; heightCm: number | null; weightKg: number | null;
  pickupOn: string | null; pickupSlot: string | null; pickupAddress: string | null; deliverAddress: string | null;
}
type Phase = 'loading' | 'ready' | 'failed';

/** The design's three pickup windows. */
const SLOTS = ['10:00–13:00', '13:00–16:00', '16:00–19:00'] as const;
const STATUS_LABEL: Record<string, string> = { pickup_pending: 'Pickup scheduled', in_transit: 'In transit', delivered: 'Delivered', cancelled: 'Cancelled' };

/** Courier volumetric weight: L × W × H in cm over 5,000 is kilograms; one decimal. */
export function volumetricKg(l: number, w: number, h: number): number {
  return Math.round((l * w * h / 5000) * 10) / 10;
}

const num = (v: string): number | null => { const n = Number(v); return v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null; };

export function ShipmentLabelCard({ s, vendorName, vendorId }: { s: Shipment; vendorName: string; vendorId: string }): React.ReactElement {
  return (
    <article className="tshp__label" data-testid="shipment-label" data-shipment={s.id}>
      <div className="tshp__label-head">
        <b>{s.courierName ?? 'No courier assigned'}</b>
        <span className="tsend__mono" data-testid="shipment-awb">
          {s.trackingRef === null ? `AWB to be assigned by ${s.courierName ?? 'the courier'}` : `AWB ${s.trackingRef}`}
        </span>
      </div>
      <div className="tshp__label-body">
        <div><small>From</small>{vendorName}{s.pickupAddress === null ? null : <><br />{s.pickupAddress}</>}</div>
        <div><small>To</small>{s.deliverAddress ?? s.toLabel}</div>
      </div>
      <div className="tshp__label-foot">
        <span>
          {s.lengthCm === null || s.widthCm === null || s.heightCm === null ? 'Box not recorded' : `${s.lengthCm}×${s.widthCm}×${s.heightCm} cm`}
          {s.weightKg === null ? '' : ` · ${s.weightKg} kg`}
        </span>
        <span>Pickup {s.pickupOn === null ? 'date to be confirmed' : dayText(s.pickupOn)}{s.pickupSlot === null ? '' : ` · ${s.pickupSlot}`}</span>
      </div>
      <div className="tshp__label-acts">
        <span className={`tsend__badge${s.status === 'delivered' ? ' is-ok' : ' is-ochre'}`}>{STATUS_LABEL[s.status] ?? s.status}</span>
        <Link className="button button--ghost button--sm" href={hrefFor('shipment', s.id, { parent: vendorId })} data-testid="shipment-print">Print label</Link>
      </div>
    </article>
  );
}

export function TailorShippingSend({ vendorId, vendorName, vendorAddress, vendorPhone }: {
  vendorId: string; vendorName: string; vendorAddress: string | null; vendorPhone: string | null;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [to, setTo] = useState('');
  const [box, setBox] = useState({ l: '', w: '', h: '', kg: '' });
  const [courierId, setCourierId] = useState('');
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState<string>(SLOTS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async (prefill: boolean) => {
    const [c, s] = await Promise.all([
      fetch('/api/couriers').catch(() => null),
      fetch(`/api/project-shipments?vendorId=${vendorId}`).catch(() => null),
    ]);
    if (c === null || !c.ok || s === null || !s.ok) { setPhase('failed'); return; }
    setCouriers(((await c.json()) as { couriers: Courier[] }).couriers);
    const list = ((await s.json()) as { shipments: Shipment[] }).shipments;
    setShipments(list);
    if (prefill) {
      /* Deliver to: the newest shipment's address in this production, chosen by its date, not its place in the list. */
      const newest = list.filter((x) => x.deliverAddress !== null)
        .reduce<Shipment | undefined>((best, x) => (best === undefined || x.createdAt > best.createdAt ? x : best), undefined);
      if (newest?.deliverAddress != null) setTo(newest.deliverAddress);
    }
    setPhase('ready');
  }, [vendorId]);
  useEffect(() => { void load(true); }, [load]);

  const l = num(box.l); const w = num(box.w); const h = num(box.h); const kg = num(box.kg);
  const vol = useMemo(() => (l === null || w === null || h === null ? null : volumetricKg(l, w, h)), [l, w, h]);

  const create = async (): Promise<void> => {
    setError(null); setDone(null);
    if (to.trim() === '') { setError('Say where it is delivered to.'); return; }
    if (l === null || w === null || h === null || kg === null) { setError('Give the box length, width and height in centimetres and its weight in kilograms.'); return; }
    if (courierId === '') { setError('Choose a courier partner.'); return; }
    setBusy(true);
    try {
      const r = await fetch(`/api/tailors/${vendorId}/shipments`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          deliverAddress: to.trim(), lengthCm: l, widthCm: w, heightCm: h, weightKg: kg, courierId,
          pickupSlot: slot, ...(date === '' ? {} : { pickupOn: date }),
        }),
      });
      const body = await r.json().catch(() => ({})) as { requestId?: string; error?: string };
      if (!r.ok || body.requestId === undefined) { setError(body.error ?? `Not scheduled (${r.status}).`); return; }
      setDone(body.requestId);
      await load(false);
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="ship-failed"><p className="tsend__error" role="alert">The couriers or shipments could not be read. This is a failed request, not an empty list.</p></section>;
  }
  return (
    <div className="tshp__layout">
      <section className="tsend" data-testid="ship-form" data-phase={phase}>
        <h3 className="tsend__title">Ship from {vendorName}</h3>
        <div className="tshp__addr">
          <div>
            <span className="tsend__label">Pickup from</span>
            <b>{vendorName}</b>
            {vendorAddress === null
              ? <p data-testid="ship-no-address">Address not on profile — add it under <Link href={hrefFor('vendor', vendorId, { query: { details: 'open' }, hash: 'workshop-details' })}>Workshop details</Link>.</p>
              : <p data-testid="ship-pickup-address">{vendorAddress}</p>}
            {vendorPhone === null ? null : <small>{vendorPhone}</small>}
          </div>
          <label>
            <span className="tsend__label">Deliver to</span>
            <textarea className="phx__input" value={to} maxLength={300} rows={3} data-testid="ship-to" onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        <div className="tsend__grid is-four">
          {([['l', 'Length (cm)'], ['w', 'Width (cm)'], ['h', 'Height (cm)'], ['kg', 'Weight (kg)']] as const).map(([k, label]) => (
            <label key={k} className="tsend__field"><span className="tsend__label">{label}</span>
              <input className="phx__input" value={box[k]} inputMode="decimal" data-testid={`ship-${k}`}
                onChange={(e) => setBox((b) => ({ ...b, [k]: e.target.value }))} /></label>
          ))}
        </div>
        <p className="tsend__hint" data-testid="ship-weights">
          {vol === null ? 'Volumetric weight is worked out from the box.' : `Volumetric weight ${vol} kg · chargeable ${Math.max(vol, kg ?? 0)} kg`}
        </p>
        <span className="tsend__label">Courier partner</span>
        {couriers.length === 0 ? (
          <p className="tsend__empty" data-testid="ship-no-couriers">No courier partners yet. <Link href="/designer/couriers">Add one under Courier Partners</Link>.</p>
        ) : (
          <div className="tshp__couriers" role="radiogroup" aria-label="Courier partner">
            {couriers.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={courierId === c.id} className={`tshp__courier${courierId === c.id ? ' is-on' : ''}`}
                data-testid="ship-courier" data-courier={c.id} onClick={() => setCourierId(c.id)}>
                <b>{c.name}</b>
                <small>{[c.service, c.usualDays].filter((x) => x !== null).join(' · ') || 'No service recorded'}</small>
                <span className="tsend__mono" data-testid="ship-courier-rate">
                  {c.usualCostMinor === null || c.currency === null ? 'no rate on file' : `${money(c.usualCostMinor, c.currency)} usual`}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="tsend__grid">
          <label className="tsend__field"><span className="tsend__label">Pickup date</span>
            <input type="date" className="phx__input" value={date} data-testid="ship-date" onChange={(e) => setDate(e.target.value)} /></label>
          <label className="tsend__field"><span className="tsend__label">Pickup slot</span>
            <select className="phx__input" value={slot} data-testid="ship-slot" onChange={(e) => setSlot(e.target.value)}>
              {SLOTS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select></label>
        </div>
        {error === null ? null : <p className="tsend__error" role="alert" data-testid="ship-error">{error}</p>}
        <div className="tsend__foot tshp__foot">
          <span className="tsend__hint">Courier API not connected — the label is a preview.</span>
          <button type="button" className="button" disabled={busy || !hydrated} data-testid="ship-create" onClick={() => { void create(); }}>
            {busy ? 'Scheduling…' : 'Assign & generate shipping label'}
          </button>
        </div>
        {done === null ? null : <p className="tsend__done" role="status" data-testid="ship-sent">Scheduled. <Link href={hrefFor('tailor-request', done)}>Open the request</Link></p>}
      </section>
      <section className="tsend" data-testid="ship-list">
        <h3 className="tsend__title">Shipments</h3>
        {phase === 'ready' && shipments.length === 0 ? (
          <p className="tsend__empty" data-testid="ship-empty">No shipments yet.</p>
        ) : shipments.map((s) => <ShipmentLabelCard key={s.id} s={s} vendorName={vendorName} vendorId={vendorId} />)}
      </section>
    </div>
  );
}
