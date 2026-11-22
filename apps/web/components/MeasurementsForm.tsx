/**
 * A character's measurement profile.
 *
 * THE FORM RENDERS FROM `MEASUREMENT_FIELDS`, not from eleven hand-written
 * rows. A field added to that list appears here, in the validator and in the
 * summary table with no edit in this file — which is the only version of this
 * that stays correct once somebody adds "cuff" in six months.
 *
 * State is held in CENTIMETRES throughout, exactly as stored. The unit
 * selector (US in / UK cm / Current) converts on the way into the input and back on the way out, so switching
 * units mid-edit cannot change the value being saved. Holding inches in state
 * and converting on save is the shape that eventually stores 92 inches for a
 * chest measured at 92 centimetres.
 */
'use client';

import { useCallback, useMemo, useState } from 'react';

import type { CharacterMeasurements } from '../lib/api';
import type { BodyNumbers, FigureBuild } from '../lib/body-figure';
import { utcDateTime } from '../lib/format';
import {
  MEASUREMENT_FIELDS, MEASUREMENT_SECTIONS, fieldProblem, fromInput, toDisplay, unitLabel,
  type MeasurementField, type MeasurementSection, type MeasurementStandard, type MeasurementUnit,
} from '../lib/units';
import { MeasurementStandardSelect } from './MeasurementStandardSelect';

/** Every numeric field, as the user is currently typing it. */
type Draft = Record<string, string>;

/** 0131's facts, held in the draft as text like every other field. */
const FACT_KEYS = ['build', 'shirtSize', 'trouserSize', 'measuredOn', 'measuredBy'] as const;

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
  /* 0131: the build (chosen beside the form, on the Body view), the sizes as a
     person wrote them, and when and by whom the numbers were taken. */
  for (const key of FACT_KEYS) draft[key] = measurements?.[key] ?? '';
  return draft;
}

/**
 * WHAT THE FORM HOLDS RIGHT NOW, for whatever is drawn beside it (the Body
 * view, Update 5 Prompt 14c): every number as typed, in centimetres, the
 * build, whether any of it is unsaved, and the one write the Body view may
 * make — choosing the build.
 */
export interface LiveMeasurements {
  numbers: BodyNumbers;
  build: FigureBuild | null;
  measuredOn: string | null;
  measuredBy: string | null;
  sizes: { shirt: string | null; trouser: string | null; shoe: string | null };
  unit: MeasurementUnit;
  dirty: boolean;
  saved: CharacterMeasurements | null;
  /**
   * Choose the build. With nothing else unsaved it is saved at once — a choice
   * survives a reload the moment it is made; otherwise it joins the unsaved
   * changes, and Save stores it with them.
   */
  chooseBuild: (build: FigureBuild) => void;
}

const BUILD_VALUES: readonly string[] = ['man', 'woman', 'child'];

export function MeasurementsForm({
  characterId, initial, aside,
}: {
  characterId: string;
  initial: CharacterMeasurements | null;
  /** Drawn beside the form from 1280px, below it on narrower screens. */
  aside?: (live: LiveMeasurements) => React.ReactNode;
}): React.ReactElement {
  const [unit, setUnit] = useState<MeasurementUnit>(initial?.preferredUnit ?? 'cm');
  /* Opens on Current: the record as it was saved. */
  const [standard, setStandard] = useState<MeasurementStandard>('current');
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
    const heightCm = fromInput(draft['heightCm'] ?? '', unit, 'length');
    const height = heightCm === null || Number.isNaN(heightCm) ? null : heightCm;
    for (const field of MEASUREMENT_FIELDS) {
      const raw = draft[field.key] ?? '';
      if (raw.trim() === '') continue;
      const cm = fromInput(raw, unit, field.kind);
      if (cm === null) continue;
      const problem = fieldProblem(field, cm, height);
      if (problem !== null) found[field.key] = problem;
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
    /* Same unit, nothing to convert — and converting anyway would round a
       value typed in inches through centimetres and change what is shown. */
    if (next === unit) return;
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

  const save = useCallback(async (from: Draft = draft) => {
    setState('saving');
    setError(null);
    const payload: Record<string, unknown> = {
      bodyType: from['bodyType'] ?? '',
      shoeSize: from['shoeSize'] ?? '',
      notes: from['notes'] ?? '',
      preferredUnit: unit,
    };
    for (const key of FACT_KEYS) payload[key] = from[key] ?? '';
    for (const field of MEASUREMENT_FIELDS) {
      const cm = fromInput(from[field.key] ?? '', unit, field.kind);
      // NaN never reaches the wire: the button is disabled while any field is
      // unparseable, and this is the second line of that defence.
      payload[field.key] = cm === null || Number.isNaN(cm) ? null : cm;
    }

    try {
      const response = await fetch(`/api/characters/${characterId}/measurements`, {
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

  /* What the Body view draws: the numbers as typed this moment, never the last
     save — the figure moves with the keystroke, and says "Unsaved" meanwhile. */
  const live = useMemo((): Omit<LiveMeasurements, 'chooseBuild'> => {
    const numbers: BodyNumbers = {};
    for (const field of MEASUREMENT_FIELDS) {
      const cm = fromInput(draft[field.key] ?? '', unit, field.kind);
      if (cm !== null && !Number.isNaN(cm) && cm > 0 && problems[field.key] === undefined) {
        numbers[field.key as keyof BodyNumbers] = cm;
      }
    }
    const build = draft['build'] ?? '';
    const text = (key: string): string | null => {
      const v = (draft[key] ?? '').trim();
      return v === '' ? null : v;
    };
    return {
      numbers,
      build: BUILD_VALUES.includes(build) ? build as FigureBuild : null,
      measuredOn: text('measuredOn'),
      measuredBy: text('measuredBy'),
      sizes: { shirt: text('shirtSize'), trouser: text('trouserSize'), shoe: text('shoeSize') },
      unit,
      dirty,
      saved,
    };
  }, [draft, unit, dirty, saved, problems]);

  const chooseBuild = useCallback((build: FigureBuild) => {
    const next = { ...draft, build };
    if (!dirty && !hasProblems) { void save(next); return; }
    setDraft(next);
    setState('idle');
  }, [draft, dirty, hasProblems, save]);

  const reset = useCallback(() => {
    setDraft(draftFrom(saved, unit));
    setState('idle');
    setError(null);
  }, [saved, unit]);

  const inSection = (id: MeasurementSection): MeasurementField[] =>
    MEASUREMENT_FIELDS.filter((f) => f.group === id);
  const titleOf = (id: MeasurementSection): string =>
    MEASUREMENT_SECTIONS.find((sec) => sec.id === id)?.title ?? id;
  const numericField = (field: MeasurementField): React.ReactElement => (
    <Field
      key={field.key}
      id={field.key}
      label={field.label}
      suffix={unitLabel(field.kind, unit)}
      value={draft[field.key] ?? ''}
      problem={problems[field.key]}
      onChange={(v) => set(field.key, v)}
    />
  );

  const form = (
    <section className="measure" data-testid="measurements-form">
      <header className="measure__head">
        <div>
          <h2 className="section__title">Measurements</h2>
          <p className="section__detail">
            {saved === null
              ? 'Nobody has been measured yet. Empty fields stay empty — they are not zero.'
              : `Last saved ${utcDateTime(saved.updatedAt)}.`}
          </p>
        </div>

        {/* Display only. Everything is stored in centimetres either way. */}
        <MeasurementStandardSelect
          value={standard}
          savedUnit={saved?.preferredUnit ?? 'cm'}
          testIdPrefix="unit"
          weightNote
          onChange={(next, nextUnit) => { setStandard(next); switchUnit(nextUnit); }}
        />
      </header>

      {/*
        ── FOUR SECTIONS, READ DOWN A BODY ──

        Basic, then upper and lower body side by side where there is room —
        the two halves of a tape sheet — then everything that is not a
        length. The sections are presentation only: every input keeps its
        field id, and the draft, validation and payload are keyed exactly as
        before.
      */}
      <div className="measure__body">
        <Section id="basic" title={titleOf('basic')}>
          {inSection('basic').map(numericField)}
          <TextField
            id="bodyType"
            label="Body type"
            placeholder="Athletic, slim, broad…"
            value={draft['bodyType'] ?? ''}
            onChange={(v) => set('bodyType', v)}
          />
        </Section>

        <div className="measure__halves">
          <Section id="upper" title={titleOf('upper')}>
            {inSection('upper').map(numericField)}
          </Section>
          <Section id="lower" title={titleOf('lower')}>
            {inSection('lower').map(numericField)}
          </Section>
        </div>

        <Section id="other" title="Other" wide>
          {/* Free text on purpose: a shoe size is a points system, not a
              length, so it is the one field the unit selector cannot touch. */}
          <TextField
            id="shoeSize"
            label="Shoe size"
            placeholder="9 US, 42 EU"
            value={draft['shoeSize'] ?? ''}
            onChange={(v) => set('shoeSize', v)}
          />
          {/* The sizes as a person wrote them — the prototype's "Shirt size"
              and "Trouser size" — free text, like the shoe size. */}
          <TextField
            id="shirtSize"
            label="Shirt size"
            placeholder="40, M"
            value={draft['shirtSize'] ?? ''}
            onChange={(v) => set('shirtSize', v)}
          />
          <TextField
            id="trouserSize"
            label="Trouser size"
            placeholder="32/32"
            value={draft['trouserSize'] ?? ''}
            onChange={(v) => set('trouserSize', v)}
          />
          {/* When the numbers were TAKEN and by whom — what lets a cutter trust
              a number. Not when they were typed: that is "Last saved". */}
          <label className="field" htmlFor="measuredOn">
            <span className="field__label">Measured on</span>
            <span className="field__wrap">
              <input
                id="measuredOn"
                type="date"
                className="field__input"
                data-testid="field-measuredOn"
                value={draft['measuredOn'] ?? ''}
                onChange={(e) => set('measuredOn', e.target.value)}
              />
            </span>
          </label>
          <TextField
            id="measuredBy"
            label="Measured by"
            placeholder="Wardrobe — fitting 2"
            value={draft['measuredBy'] ?? ''}
            onChange={(v) => set('measuredBy', v)}
          />
          <label className="field measure__notes" htmlFor="measure-notes">
            <span className="field__label">Notes</span>
            <textarea
              id="measure-notes"
              className="field__input field__input--area"
              data-testid="field-notes"
              value={draft['notes'] ?? ''}
              onChange={(e) => set('notes', e.target.value)}
              placeholder="Fitting notes, preferences, anything the tailor needs."
              rows={2}
            />
          </label>
        </Section>
      </div>

      <footer className="measure__foot">
        <button
          type="button"
          className="button button--primary"
          onClick={() => void save(draft)}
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
  if (aside === undefined) return form;
  return (
    <div className="bodyv__pair" data-testid="measurements-and-body">
      {form}
      {aside({ ...live, chooseBuild })}
    </div>
  );
}

function Section({
  id, title, wide = false, children,
}: {
  id: string; title: string; wide?: boolean; children: React.ReactNode;
}): React.ReactElement {
  return (
    <section
      className="measure__group"
      aria-labelledby={`measure-section-${id}-title`}
      data-testid={`measure-section-${id}`}
    >
      <h3 className="measure__group-label" id={`measure-section-${id}-title`}>{title}</h3>
      <div className={`measure__grid${wide ? ' measure__grid--other' : ''}`}>{children}</div>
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
