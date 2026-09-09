/**
 * Deterministic grading: the value of one POM at every size in a
 * specification's range.
 *
 * ONE RULE, stated once so it never drifts between the places that apply it:
 * a size's value is the base value plus the grade increment multiplied by how
 * many size steps it sits from the base, in either direction. No per-step
 * schedule, no model judgement — a real grade rule is exactly this shape
 * ("chest grades +4cm/size"), and the whole point of building it this way is
 * that a costume supervisor can look at any cell and reconstruct why it holds
 * the value it does without asking anything.
 *
 * `gradeIncrementCm: null` means ungraded — every size reads as the base
 * value until a grade is set. That is a fact the calculated cells show
 * (they're all equal) rather than a state this module has to represent
 * separately.
 */
import type { OrgTx } from './org-context.js';

/**
 * Grid-unit distance between two sketch points, converted to centimetres by
 * the specification's own scale. Pure geometry: Pythagoras, then multiply —
 * nothing here reads the database or knows about POMs, which is what makes
 * it safe to call from both the create and the drag-to-move path without
 * either one drifting from the other.
 */
export function distanceCm(
  scaleCmPerUnit: number, startX: number, startY: number, endX: number, endY: number,
): number {
  const gridUnits = Math.hypot(endX - startX, endY - startY);
  return roundCm(gridUnits * scaleCmPerUnit);
}

/**
 * The marker-label PAIR for position `index` in a specification's sketch
 * queue: 0 → A/B, 1 → C/D, 2 → E/F … Base-26 past Z (AA/AB, …) so a spec with
 * more than thirteen sketch measurements does not run out rather than
 * collide.
 *
 * Used two ways, by two different callers: creation passes the CURRENT count
 * of existing sketch-placed POMs to append the next pair; `relabelSketchPoms`
 * passes every surviving row's position after a deletion, to re-sequence the
 * whole queue. Labels are therefore stable only BETWEEN deletions, not
 * forever — the product decision is that a label names a measurement's
 * position in the queue, and removing an earlier one shifts the rest down,
 * the same way removing item 2 of 5 makes the old item 3 the new item 2.
 */
export function nextMarkerLabels(existingSketchPomCount: number): { start: string; end: string } {
  return {
    start: letterAt(existingSketchPomCount * 2),
    end: letterAt(existingSketchPomCount * 2 + 1),
  };
}

function letterAt(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** `numeric(6,2)` is the storage precision; rounding here keeps the value the
 * caller sees identical to the value that lands in the column. */
export function roundCm(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * What one unit of ACTOR SPACE is worth in centimetres, from a calibration.
 *
 * Actor space is the reference image normalised to [0,1] on both axes, so a
 * "unit" is the full width (or height) of the photograph. The scale is the
 * known real distance divided by the normalised distance the two calibration
 * points span:
 *
 *     cmPerUnit = knownCm / hypot(bx - ax, by - ay)
 *
 * Derived here rather than stored, so the numbers a person entered stay
 * readable and correctable — `specification_calibrations` keeps the evidence.
 *
 * The zero-distance case cannot arrive from the database:
 * `specification_calibrations_points_distinct` refuses two identical points,
 * precisely because this division would otherwise produce Infinity and every
 * measurement derived from it would be a number no arithmetic survives. It is
 * re-checked here anyway and THROWS rather than returning Infinity — a scale
 * that is not a number makes every value computed from it confidently wrong,
 * which is the throw case rather than the count case.
 */
export function calibrationCmPerUnit(
  ax: number, ay: number, bx: number, by: number, knownCm: number,
): number {
  const span = Math.hypot(bx - ax, by - ay);
  if (span === 0) {
    throw new Error(
      'impossible: a calibration with two identical points reached calibrationCmPerUnit — '
      + 'specification_calibrations_points_distinct exists to make this unreachable',
    );
  }
  return knownCm / span;
}

export function calculateSizeValues(
  sizeLabels: string[],
  baseSizeLabel: string,
  baseValueCm: number,
  gradeIncrementCm: number | null,
): Map<string, number> {
  const baseIndex = sizeLabels.indexOf(baseSizeLabel);
  const increment = gradeIncrementCm ?? 0;
  const values = new Map<string, number>();
  for (const [index, label] of sizeLabels.entries()) {
    // baseIndex === -1 cannot happen for a persisted specification — the
    // `measurement_specifications_base_in_sizes` check enforces it — but a
    // caller validating a NEW spec before insert may call this against a
    // candidate range where it briefly does not hold yet.
    const raw = baseIndex === -1 ? baseValueCm : baseValueCm + increment * (index - baseIndex);
    // A negative graded value is not a garment measurement; clamp rather than
    // store something a tailor cannot use, and let the size range or grade be
    // corrected instead.
    values.set(label, roundCm(Math.max(0, raw)));
  }
  return values;
}

/**
 * Write calculated values for ONE POM row, for exactly the sizes its
 * specification currently lists.
 *
 * Overridden cells are left untouched — this is the entire reason
 * `specification_pom_values.source` exists. Recalculation writes only rows
 * still marked 'calculated'; a row a user has hand-edited never gets silently
 * replaced just because the base or grade changed elsewhere in the table.
 *
 * A cell for a size no longer in the spec's range is deleted outright,
 * override or not — nothing should reference a size the spec has dropped.
 */
export async function recalculatePomValues(
  tx: OrgTx,
  args: {
    orgId: string;
    specificationPomId: string;
    sizeLabels: string[];
    baseSizeLabel: string;
    baseValueCm: number;
    gradeIncrementCm: number | null;
  },
): Promise<void> {
  const calculated = calculateSizeValues(
    args.sizeLabels, args.baseSizeLabel, args.baseValueCm, args.gradeIncrementCm,
  );

  const existing = await tx<{ size_label: string; source: string }[]>`
    select size_label, source from specification_pom_values
    where specification_pom_id = ${args.specificationPomId}::uuid`;
  const overridden = new Set(
    existing.filter((r) => r.source === 'override').map((r) => r.size_label),
  );

  const keep = new Set(args.sizeLabels);
  const stale = existing.map((r) => r.size_label).filter((label) => !keep.has(label));
  if (stale.length > 0) {
    await tx`
      delete from specification_pom_values
      where specification_pom_id = ${args.specificationPomId}::uuid
        and size_label = any(${tx.array(stale)})`;
  }

  for (const [sizeLabel, valueCm] of calculated) {
    if (overridden.has(sizeLabel)) continue;
    await tx`
      insert into specification_pom_values (
        org_id, specification_pom_id, size_label, value_cm, source
      ) values (
        ${args.orgId}::uuid, ${args.specificationPomId}::uuid, ${sizeLabel}, ${valueCm}, 'calculated'
      )
      on conflict (specification_pom_id, size_label) do update set
        value_cm = excluded.value_cm, source = 'calculated', updated_at = now()`;
  }
}

/** Recalculate every POM row under one specification — the fan-out a size
 * range or base-size change requires, since every row's cells depend on both. */
export async function recalculateAllPomsForSpecification(
  tx: OrgTx,
  args: { orgId: string; specificationId: string; sizeLabels: string[]; baseSizeLabel: string },
): Promise<void> {
  const poms = await tx<{ id: string; base_value_cm: string; grade_increment_cm: string | null }[]>`
    select id, base_value_cm, grade_increment_cm from specification_poms
    where specification_id = ${args.specificationId}::uuid`;

  for (const pom of poms) {
    await recalculatePomValues(tx, {
      orgId: args.orgId,
      specificationPomId: pom.id,
      sizeLabels: args.sizeLabels,
      baseSizeLabel: args.baseSizeLabel,
      baseValueCm: Number(pom.base_value_cm),
      gradeIncrementCm: pom.grade_increment_cm === null ? null : Number(pom.grade_increment_cm),
    });
  }
}

/**
 * Re-sequence every sketch-placed POM in a specification to a dense A/B,
 * C/D, E/F… run, in creation order. Called after a deletion so the surviving
 * measurements close the gap rather than leaving "A-B, [gone], E-F" on the
 * sketch — the product decision here is that labels track POSITION IN THE
 * QUEUE, not the specific measurement that first held them.
 *
 * This is the opposite call than `nextMarkerLabels` alone would make on
 * creation: creation only ever APPENDS the next pair; this REWRITES every
 * remaining pair. Both use the same base-26 `nextMarkerLabels` so a spec is
 * never left with a scheme the other function would not also produce.
 */
export async function relabelSketchPoms(tx: OrgTx, specificationId: string): Promise<void> {
  const rows = await tx<{ id: string }[]>`
    select id from specification_poms
    where specification_id = ${specificationId}::uuid and start_label is not null
    order by sort_order asc, created_at asc, id asc`;

  for (const [index, row] of rows.entries()) {
    const labels = nextMarkerLabels(index);
    await tx`
      update specification_poms set start_label = ${labels.start}, end_label = ${labels.end}
      where id = ${row.id}::uuid`;
  }
}
