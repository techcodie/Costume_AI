/**
 * The production's own rates — the only input a user gives this feature.
 *
 * ── EVERY FIELD IS EMPTY UNTIL SOMEBODY TYPES IT ──
 *
 * No pre-filled "typical" rates, not even as placeholders that look like
 * suggestions. A default rate card produces entirely plausible figures for a
 * production that supplied none, which is the most expensive kind of wrong
 * because it looks right. The placeholders here are format hints (`0`), not
 * values.
 *
 * ── AMOUNTS ARE ENTERED IN MAJOR UNITS AND STORED IN MINOR ──
 *
 * A designer types 1500, meaning ₹1,500. The API stores 150000 paise. Doing
 * the conversion here, once, at the edge, keeps every figure downstream an
 * integer — a budget in floating point loses lines nobody can trace back to a
 * garment.
 *
 * Saving APPENDS A VERSION. It never edits: an estimate somebody has already
 * circulated must stay reproducible, so the old rates remain and the estimate
 * names the version it used.
 */
import { useState } from 'react';

import type { RateCard } from '../lib/api';

const FIELDS = [
  ['designSimple', 'Design fee — simple', 'everyday clothing, off the shelf'],
  ['designStandard', 'Design fee — standard', 'needs fitting, ageing or alteration'],
  ['designComplex', 'Design fee — complex', 'period, uniform, or built to a design'],
  ['designSpecialist', 'Design fee — specialist', 'stunt, effects, hero piece with duplicates'],
  ['fabricPerGarment', 'Fabric per garment', 'applied when a garment is made'],
  ['tailoringPerGarment', 'Tailoring per garment', 'applied when a garment is made'],
  ['rentalPerGarment', 'Rental per garment', 'applied when a garment is hired'],
] as const;

type FieldName = (typeof FIELDS)[number][0];

export function RateCardForm({
  current, onClose, onSaved,
}: {
  current: RateCard | null;
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const [currency, setCurrency] = useState(current?.currency ?? '');
  const [values, setValues] = useState<Record<string, string>>(() => {
    if (current === null) return {} as Record<string, string>;
    return {
      designSimple: String(current.design.simple / 100),
      designStandard: String(current.design.standard / 100),
      designComplex: String(current.design.complex / 100),
      designSpecialist: String(current.design.specialist / 100),
      fabricPerGarment: String(current.fabricPerGarment / 100),
      tailoringPerGarment: String(current.tailoringPerGarment / 100),
      rentalPerGarment: String(current.rentalPerGarment / 100),
    };
  });
  const [bufferPct, setBufferPct] = useState(
    current === null ? '' : String(current.bufferBps / 100),
  );
  const [totalBudget, setTotalBudget] = useState(
    current?.totalBudget == null ? '' : String(current.totalBudget / 100),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Major units in, minor units out. Rejects anything that is not a number. */
  const minor = (raw: string): number | null => {
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(n) || n < 0) return null;
    return Math.round(n * 100);
  };

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);

    const payload: Record<string, unknown> = { currency: currency.trim().toUpperCase() };
    for (const [name] of FIELDS) {
      const value = minor(values[name] ?? '');
      if (value === null) {
        setError(`Every rate is required, including zero. Missing: ${name}.`);
        return;
      }
      payload[name] = value;
    }
    const buffer = Number(bufferPct);
    if (bufferPct.trim() === '' || !Number.isFinite(buffer) || buffer < 0 || buffer > 100) {
      setError('Buffer must be a percentage between 0 and 100.');
      return;
    }
    payload['bufferBps'] = Math.round(buffer * 100);
    payload['totalBudget'] = totalBudget.trim() === '' ? null : minor(totalBudget);

    setBusy(true);
    try {
      // The project comes from the session, server-side. The client never
      // sees the id and therefore cannot ask for another production's rates.
      const response = await fetch('/api/rate-card', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) {
        // The API's own words. A friendlier message written here would be a
        // second explanation of a rule this component does not implement.
        setError(typeof out.detail === 'string' ? `${out.error}: ${out.detail}`
          : typeof out.error === 'string' ? out.error : `refused (${response.status})`);
        return;
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="rates" data-testid="rate-card-form" onSubmit={(e) => void save(e)}>
      <div className="rates__head">
        <h3>This production&apos;s rates</h3>
        <span className="rates__note">
          {current === null
            ? 'Nothing is pre-filled. Figures from another production are not an estimate of this one.'
            : `Saving appends version ${current.version + 1}. The old one stays, so estimates made against it remain reproducible.`}
        </span>
      </div>

      <label className="rates__field">
        <span>Currency</span>
        <input
          data-testid="rates-currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          placeholder="INR"
          maxLength={3}
          required
        />
        <em>Three-letter code. Not defaulted — a guessed currency reads as fact.</em>
      </label>

      {FIELDS.map(([name, label, hint]) => (
        <label className="rates__field" key={name}>
          <span>{label}</span>
          <input
            data-testid={`rates-${name}`}
            inputMode="decimal"
            value={values[name as FieldName] ?? ''}
            onChange={(e) => setValues({ ...values, [name]: e.target.value })}
            placeholder="0"
            required
          />
          <em>{hint}</em>
        </label>
      ))}

      <label className="rates__field">
        <span>Buffer %</span>
        <input
          data-testid="rates-buffer"
          inputMode="decimal"
          value={bufferPct}
          onChange={(e) => setBufferPct(e.target.value)}
          placeholder="15"
          required
        />
        <em>Contingency added to every costume.</em>
      </label>

      <label className="rates__field">
        <span>Wardrobe budget</span>
        <input
          data-testid="rates-total"
          inputMode="decimal"
          value={totalBudget}
          onChange={(e) => setTotalBudget(e.target.value)}
          placeholder="optional"
        />
        <em>Leave blank if there is no figure yet — blank is not zero.</em>
      </label>

      <div className="rates__actions">
        <button type="submit" className="button button--sm" data-testid="rates-save" disabled={busy}>
          {busy ? 'Saving…' : 'Save rates'}
        </button>
        <button type="button" className="button button--ghost button--sm" onClick={onClose}>
          Cancel
        </button>
      </div>
      {error !== null ? (
        <p className="sheet-bar__merge-error" data-testid="rates-error" role="alert">{error}</p>
      ) : null}
    </form>
  );
}
