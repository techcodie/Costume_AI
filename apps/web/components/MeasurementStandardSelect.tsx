/**
 * The measurement standard: Current, US or UK.
 *
 * One control for "which unit am I reading", shared by the character
 * measurement form and the specification header so the two read the same.
 * Every option names its unit on its face — "US in", "UK cm" — and the line
 * under it says the unit in words, so nobody has to know the convention to
 * know what the numbers mean.
 *
 * Display only. `lib/units.ts` owns what each standard means and every
 * conversion; this component converts nothing and stores nothing.
 */
'use client';

import {
  MEASUREMENT_STANDARDS, unitForStandard, unitName,
  type MeasurementStandard, type MeasurementUnit,
} from '../lib/units';

export function MeasurementStandardSelect({
  value, savedUnit, onChange, testIdPrefix, disabled = false, weightNote = false,
}: {
  value: MeasurementStandard;
  /** The unit the record was saved in — what "Current" shows. */
  savedUnit: MeasurementUnit;
  onChange: (standard: MeasurementStandard, unit: MeasurementUnit) => void;
  testIdPrefix: string;
  disabled?: boolean;
  /** Say that weight stays in kilograms, on a form that has a weight. */
  weightNote?: boolean;
}): React.ReactElement {
  const shown = unitForStandard(value, savedUnit);
  return (
    <div
      className="unit-standard"
      data-testid={`${testIdPrefix}-standard`}
      data-standard={value}
      data-unit={shown}
    >
      <div className="unit-toggle" role="group" aria-label="Measurement standard">
        {MEASUREMENT_STANDARDS.map((option) => {
          const unit = unitForStandard(option.id, savedUnit);
          return (
            <button
              key={option.id}
              type="button"
              className={`unit-toggle__option${value === option.id ? ' is-active' : ''}`}
              data-testid={`${testIdPrefix}-${option.id}`}
              aria-pressed={value === option.id}
              disabled={disabled}
              title={option.id === 'current'
                ? `As saved — ${unitName(unit)}`
                : `${option.label} — ${unitName(unit)}`}
              onClick={() => onChange(option.id, unit)}
            >
              {option.label}
              <span className="unit-toggle__unit">{unit}</span>
            </button>
          );
        })}
      </div>
      <span className="unit-standard__note" data-testid={`${testIdPrefix}-note`}>
        Lengths in {unitName(shown)}{weightNote ? ' · weight in kg' : ''}
      </span>
    </div>
  );
}
