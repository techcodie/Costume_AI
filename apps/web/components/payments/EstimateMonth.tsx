'use client';

/**
 * SIR'S "ESTIMATE YOUR MONTH" (10 December Payments), under the price list
 * where his sits: three sliders (images a month, team seats, space), each
 * plan's month with what it would add, and the best fit.
 *
 * The sum is `estimateMonth` (lib/payments.ts), his `calc()`; every price is
 * the catalogue's, as the server answered. Nothing here is charged: it is an
 * estimate before GST, and says so.
 */
import { useState } from 'react';

import { estimateMonth, type EstimatePlan, type EstimatePrices } from '../../lib/payments';
import { rupeesShort } from '../../lib/plans';

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export function EstimateMonth({ plans, prices, creditsPerImage, start }: {
  plans: EstimatePlan[]; prices: EstimatePrices; creditsPerImage: number;
  /** Where the sliders start: what the studio uses now, when it was read. */
  start: { images: number; seats: number; gb: number };
}): React.ReactElement {
  const [images, setImages] = useState(clamp(Math.round(start.images / 5) * 5, 0, 600));
  const [seats, setSeats] = useState(clamp(start.seats, 1, 30));
  const [gb, setGb] = useState(clamp(start.gb, 1, 300));
  const e = estimateMonth(plans, prices, { images, seats, gb }, creditsPerImage);
  const top = Math.max(1, ...e.lines.map((l) => l.totalMinor ?? 0));
  const b = e.best;
  const extras = b === null ? [] : [
    b.extraSeats > 0 ? `${b.extraSeats} extra ${b.extraSeats === 1 ? 'seat' : 'seats'} · ${rupeesShort(b.seatsMinor)}` : null,
    b.extraCredits > 0 ? `${b.extraCredits.toLocaleString('en-IN')} top-up credits · ${rupeesShort(b.creditsMinor)}` : null,
    b.extraGb > 0 ? `${b.extraGb} GB extra space · ${rupeesShort(b.gbMinor)}` : null,
  ].filter((x): x is string => x !== null);

  const slider = (label: string, value: number, set: (n: number) => void, min: number, max: number, step: number, testid: string): React.ReactElement => (
    <label className="pay__sl">
      <b>{label}</b>
      <output data-testid={`${testid}-value`}>{value}</output>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(ev) => set(Number(ev.target.value))} data-testid={testid} />
    </label>
  );

  return (
    <section className="pay__box pay__es" aria-label="Estimate your month" data-testid="estimate">
      <div className="pay__eh">
        <div>
          <h4>Estimate your month</h4>
          <p className="know__hint">Move the sliders to see which plan costs least, and what you would pay for extras. Prices before GST; nothing is charged here.</p>
        </div>
        {b === null || b.totalMinor === null ? (
          <div className="pay__rc" data-testid="estimate-best-none"><small>BEST FIT</small><span>No plan can be priced for this just now.</span></div>
        ) : (
          <div className="pay__rc" data-testid="estimate-best" data-plan={b.plan.key}><small>BEST FIT</small><b>{b.plan.name}</b><span>{rupeesShort(b.totalMinor)} a month</span></div>
        )}
      </div>
      <div className="pay__eg">
        <div>
          {slider('AI images a month', images, setImages, 0, 600, 5, 'estimate-images')}
          {slider('Team seats', seats, setSeats, 1, 30, 1, 'estimate-seats')}
          {slider('Space needed (GB)', gb, setGb, 1, 300, 1, 'estimate-gb')}
        </div>
        <div className="pay__rs">
          {e.lines.map((l) => (
            <div key={l.plan.key} className={`pay__rb${b !== null && l.plan.key === b.plan.key ? ' best' : ''}`} data-testid="estimate-plan" data-plan={l.plan.key} data-total={l.totalMinor ?? ''}>
              <span>{l.plan.name}</span>
              <i aria-hidden="true"><u style={{ transform: `scaleX(${l.totalMinor === null ? 0 : Math.max(0.02, l.totalMinor / top)})` }} /></i>
              <b>{l.totalMinor === null ? 'Not priced' : rupeesShort(l.totalMinor)}</b>
            </div>
          ))}
          <p className="know__hint" data-testid="estimate-extras">
            {b === null ? null : extras.length > 0 ? `On ${b.plan.name} you add: ${extras.join(', ')}.` : `${b.plan.name} covers all of this with no extras.`}
            {' '}Images need {e.credits.toLocaleString('en-IN')} credits a month, at {creditsPerImage} an image.
          </p>
        </div>
      </div>
    </section>
  );
}
