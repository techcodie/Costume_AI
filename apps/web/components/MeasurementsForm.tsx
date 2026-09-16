/**
 * A character's measurement profile.
 *
 * THE FORM RENDERS FROM `MEASUREMENT_FIELDS`, not from eleven hand-written
 * rows. A field added to that list appears here, in the validator and in the
 * summary table with no edit in this file — which is the only version of this
 * that stays correct once somebody adds "cuff" in six months.
 *
 * State is held in CENTIMETRES throughout, exactly as stored. The cm/in toggle
 * converts on the way into the input and back on the way out, so switching
 * units mid-edit cannot change the value being saved. Holding inches in state
 * and converting on save is the shape that eventually stores 92 inches for a
 * chest measured at 92 centimetres.
 */
'use client';

import { useCallback, useMemo, useState } from 'react';

import type { CharacterMeasurements } from '../lib/api';
import {
  MEASUREMENT_FIELDS, fromInput, toDisplay, unitLabel, type MeasurementUnit,
} from '../lib/units';
import { webFetch } from '../lib/base-path';

/** Every numeric field, as the user is currently typing it. */
type Draft = Record<string, string>;

function draftFrom(
  measurements: CharacterMeasurements | null,
  unit: MeasurementUnit,
): Draft {
  const draft: Draft = {};
  for (const field of MEASUREMENT_FIELDS) {
    const value = measurements === null
      ? null
      : (measurements[field.key as keyof CharacterMeasurements] as number | null);
    draft[field.key] = toDisplay(value ?? null, unit, field.kind);
  }
  draft['bodyType'] = measurements?.bodyType ?? '';
  draft['shoeSize'] = measurements?.shoeSize ?? '';
  draft['notes'] = measurements?.notes ?? '';
  return draft;
}

export function MeasurementsForm({
  characterId, initial,
}: {
  characterId: string;
  initial: CharacterMeasurements | null;
}): React.ReactElement {
  const [unit, setUnit] = useState<MeasurementUnit>(initial?.preferredUnit ?? 'cm');
  const [saved, setSaved] = useState<CharacterMeasurements | null>(initial);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(initial, initial?.preferredUnit ?? 'cm'));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const pristine = useMemo(() => draftFrom(saved, unit), [saved, unit]);
  const dirty = useMemo(
    () => Object.keys(draft).some((key) => (draft[key] ?? '') !== (pristine[key] ?? '')),
    [draft, pristine],
  );

  /**
   * Per-field validation, evaluated on every render rather than on blur.
   *
   * The Save button reads it, so an invalid field disables saving instead of
   * producing a 400 the user has to interpret. The server validates too — this
   * is a courtesy, not the guarantee.
   */
  const problems = useMemo(() => {
    const found: Record<string, string> = {};
    for (const field of MEASUREMENT_FIELDS) {
      const raw = draft[field.key] ?? '';
      if (raw.trim() === '') continue;
      const cm = fromInput(raw, unit, field.kind);
      if (cm === null) continue;
      if (Number.isNaN(cm)) found[field.key] = 'must be a number';
      else if (cm < 0) found[field.key] = 'cannot be negative';
      else if (cm > field.max) found[field.key] = 'out of range';
    }
    return found;
  }, [draft, unit]);

  const hasProblems = Object.keys(problems).length > 0;

  /**
   * Switching units re-renders the SAME cm values in the new unit. It is not an
   * edit and must not mark the form dirty — which falls out of converting the
   * draft through cm rather than reformatting the strings.
   */
  const switchUnit = useCallback((next: MeasurementUnit) => {
    setDraft((current) => {
      const converted: Draft = { ...current };
      for (const field of MEASUREMENT_FIELDS) {
        if (field.kind === 'weight') continue;
        const cm = fromInput(current[field.key] ?? '', unit, field.kind);
        converted[field.key] = cm === null || Number.isNaN(cm)
          ? (current[field.key] ?? '')
          : toDisplay(cm, next, field.kind);
      }
      return converted;
    });
    setUnit(next);
  }, [unit]);

  const set = useCallback((key: string, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setState('idle');
  }, []);

  const save = useCallback(async () => {
    setState('saving');
    setError(null);
    const payload: Record<string, unknown> = {
      bodyType: draft['bodyType'] ?? '',
      shoeSize: draft['shoeSize'] ?? '',
      notes: draft['notes'] ?? '',
      preferredUnit: unit,
    };
    for (const field of MEASUREMENT_FIELDS) {
      const cm = fromInput(draft[field.key] ?? '', unit, field.kind);
      // NaN never reaches the wire: the button is disabled while any field is
      // unparseable, and this is the second line of that defence.
      payload[field.key] = cm === null || Number.isNaN(cm) ? null : cm;
    }

    try {
      const response = await webFetch(`/api/characters/${characterId}/measurements`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          Array.isArray(body.detail) ? body.detail.join('; ')
            : typeof body.error === 'string' ? body.error
              : 'Could not save the measurements.',
        );
        setState('error');
        return;
      }
      setSaved(body.measurements);
      setDraft(draftFrom(body.measurements, unit));
      setState('saved');
    } catch (cause) {
      // A network failure is a state with a remedy, never a silent no-op.
      setError(cause instanceof Error ? cause.message : String(cause));
      setState('error');
    }
  }, [characterId, draft, unit]);

  const reset = useCallback(() => {
    setDraft(draftFrom(saved, unit));
    setState('idle');
    setError(null);
  }, [saved, unit]);

  const basic = MEASUREMENT_FIELDS.filter((f) => f.group === 'basic');
  const body = MEASUREMENT_FIELDS.filter((f) => f.group === 'body');

  return (
    <section className="measure" data-testid="measurements-form">
      <header className="measure__head">
        <div>
          <h2 className="section__title">Measurements</h2>
          <p className="section__detail">
            {saved === null
              ? 'Nobody has been measured yet. Empty fields stay empty — they are not zero.'
              : `Last saved ${new Date(saved.updatedAt).toLocaleDateString()}.`}
          </p>
        </div>

        {/* Display only. Everything is stored in centimetres either way. */}
        <div className="unit-toggle" role="group" aria-label="Units">
          {(['cm', 'in'] as const).map((option) => (
            <button
              key={option}
              type="button"
              className={`unit-toggle__option${unit === option ? ' is-active' : ''}`}
              onClick={() => switchUnit(option)}
              data-testid={`unit-${option}`}
              aria-pressed={unit === option}
            >
              {option}
            </button>
          ))}
        </div>
      </header>

      <div className="measure__group">
        <div className="measure__group-label">BASIC</div>
        <div className="measure__grid">
          {basic.map((field) => (
            <Field
              key={field.key}
              id={field.key}
              label={field.label}
              suffix={unitLabel(field.kind, unit)}
              value={draft[field.key] ?? ''}
              problem={problems[field.key]}
              onChange={(v) => set(field.key, v)}
            />
          ))}
          <TextField
            id="bodyType"
            label="Body type"
            placeholder="Athletic, slim, broad…"
            value={draft['bodyType'] ?? ''}
            onChange={(v) => set('bodyType', v)}
          />
        </div>
      </div>

      <div className="measure__group">
        <div className="measure__group-label">BODY</div>
        <div className="measure__grid">
          {body.map((field) => (
            <Field
              key={field.key}
              id={field.key}
              label={field.label}
              suffix={unitLabel(field.kind, unit)}
              value={draft[field.key] ?? ''}
              problem={problems[field.key]}
              onChange={(v) => set(field.key, v)}
            />
          ))}
          {/* Free text on purpose: a shoe size is a points system, not a
              length, so it is the one field the cm/in toggle cannot touch. */}
          <TextField
            id="shoeSize"
            label="Shoe size"
            placeholder="9 US, 42 EU"
            value={draft['shoeSize'] ?? ''}
            onChange={(v) => set('shoeSize', v)}
          />
        </div>
      </div>

      <label className="field field--wide">
        <span className="field__label">Notes</span>
        <textarea
          className="field__input field__input--area"
          value={draft['notes'] ?? ''}
          onChange={(e) => set('notes', e.target.value)}
          placeholder="Fitting notes, preferences, anything the tailor needs."
          rows={2}
        />
      </label>

      <footer className="measure__foot">
        <button
          type="button"
          className="button button--primary"
          onClick={() => void save()}
          disabled={!dirty || hasProblems || state === 'saving'}
          data-testid="save-measurements"
        >
          {state === 'saving' ? 'Saving…' : 'Save measurements'}
        </button>
        <button
          type="button"
          className="button button--ghost"
          onClick={reset}
          disabled={!dirty || state === 'saving'}
        >
          Reset
        </button>

        {hasProblems ? (
          <span className="measure__status is-bad">Fix the highlighted fields first.</span>
        ) : dirty ? (
          <span className="measure__status" data-testid="unsaved">Unsaved changes</span>
        ) : state === 'saved' ? (
          <span className="measure__status is-good" data-testid="saved">Saved</span>
        ) : null}

        {state === 'error' && error !== null ? (
          <span className="measure__status is-bad" data-testid="save-error">{error}</span>
        ) : null}
      </footer>
    </section>
  );
}

function Field({
  id, label, suffix, value, problem, onChange,
}: {
  id: string; label: string; suffix: string; value: string;
  problem: string | undefined; onChange: (value: string) => void;
}) {
  return (
    <label className={`field${problem === undefined ? '' : ' is-bad'}`} htmlFor={id}>
      <span className="field__label">{label}</span>
      <span className="field__wrap">
        <input
          id={id}
          className="field__input"
          data-testid={`field-${id}`}
          value={value}
          inputMode="decimal"
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={problem !== undefined}
          placeholder="—"
        />
        <span className="field__suffix">{suffix}</span>
      </span>
      {problem === undefined ? null : <span className="field__problem">{problem}</span>}
    </label>
  );
}

function TextField({
  id, label, placeholder, value, onChange,
}: {
  id: string; label: string; placeholder: string; value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field" htmlFor={id}>
      <span className="field__label">{label}</span>
      <span className="field__wrap">
        <input
          id={id}
          className="field__input"
          data-testid={`field-${id}`}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
    </label>
  );
}
