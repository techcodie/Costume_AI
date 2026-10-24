/**
 * ══ A REFERENCE PERSON, AT THE MODEL LEVEL — PHASE 9 ══
 *
 * Every claim here is about what a reference CAN and CANNOT reach. That the
 * marks are the Phase 1 landmarks and not a second point system; that a
 * proportion is the marks' own arithmetic and nothing else; that a picture
 * gives no girth and no height; that an estimate goes through the one write
 * rule a body type uses; that once applied it is an ordinary measurement the
 * engine draws like any other; and that the face region is not body geometry.
 *
 * No image exists at this level and nothing here claims one was analysed. The
 * marks are built the way a person places them — by moving them — or, where a
 * test needs every mark placed where it already sits, by saying so.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { bodyFromMeasurements } from '../lib/body-engine';
import {
  BODY_MEASUREMENTS, measurementDef, readMeasurement,
  type Binding, type BodyMeasurementId, type BodyMeasurements,
} from '../lib/body-measurements';
import {
  BODY_POINT_IDS, DEFAULT_POSITIONS, movePoint, symmetryHolds, type BodyPointId,
} from '../lib/body-points';
import {
  DEFAULT_REFERENCE_MARKS, MIN_STATURE, NOT_FROM_A_PICTURE, PROPOSABLE, REFERENCE_MARKS,
  changedReferenceMarks, moveReferenceLevel, moveReferencePoint, planReference, proposeFromReference,
  referenceMarksFrom, referenceProportions, storedReferenceMark,
  type Proposal, type ReferenceMarks,
} from '../lib/body-reference';
import { defaultFaceRegion, moveFaceRegion } from '../lib/reference-face';
import type { StoredReferenceMark } from '../lib/api';
import {
  bodyTypePreset, planMeasurement, planPreset, presetDifferences, replacesSaved,
} from '../lib/body-types';
import {
  addCustomPoint, baseFrame, customMarkers, mintCustomPointId, resolve,
} from '../lib/body-custom-points';
import { HEAD_ASPECT, viewBody } from '../lib/body-views';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D = DEFAULT_REFERENCE_MARKS;

/** Every mark placed exactly where it sits — a person who moved each one onto
 * a reference that happened to match the stand-in. */
function allPlaced(m: ReferenceMarks): ReferenceMarks {
  return { ...m, placed: REFERENCE_MARKS };
}

/** A body with nothing stored: every measurement held for the session, as on a
 * specification with no measurements in its table yet. */
function sessionBound(values: BodyMeasurements = {}): Record<BodyMeasurementId, Binding> {
  const out = {} as Record<BodyMeasurementId, Binding>;
  for (const d of BODY_MEASUREMENTS) {
    out[d.id] = d.region === null
      ? { state: 'unstored', valueCm: values[d.id] ?? null }
      : { state: 'unmeasured', region: d.region, valueCm: values[d.id] ?? null };
  }
  return out;
}

/** A reference whose marks a person has moved: crown, floor, shoulders, wrist
 * and hip, at hand-chosen places so every proportion can be checked against
 * arithmetic done here rather than by the code under test. */
function marked(): ReferenceMarks {
  let m = D;
  m = moveReferenceLevel(m, 'crown', 0.1);
  m = moveReferenceLevel(m, 'floor', 0.9);
  m = moveReferencePoint(m, 'left-shoulder', { x: 0.4, y: 0.25 });
  m = moveReferencePoint(m, 'left-wrist', { x: 0.35, y: 0.5 });
  m = moveReferencePoint(m, 'left-hip', { x: 0.42, y: 0.5 });
  return m;
}

function estimates(proposals: readonly Proposal[]): Partial<Record<BodyMeasurementId, number>> {
  const out: Partial<Record<BodyMeasurementId, number>> = {};
  for (const p of proposals) if (p.state === 'estimate') out[p.id] = p.valueCm;
  return out;
}

function ratioOf(m: ReferenceMarks, aspect: number, id: string): number {
  const p = referenceProportions(m, aspect).find((q) => q.id === id);
  if (p === undefined || p.ratio === null) throw new Error(`no ${id} proportion`);
  return p.ratio;
}

/** Source with comments removed, so a guard reads code and not prose ABOUT
 * the code — a header saying "no getImageData" must not trip a scan for it. */
function code(file: string): string {
  return readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

test.describe('a reference person — the model', () => {
  test('the marks are the Phase 1 landmarks plus the two ends of the stature — no second point system', () => {
    expect(D.points).toBe(DEFAULT_POSITIONS);
    expect(Object.keys(D.points).sort()).toEqual([...BODY_POINT_IDS].sort());
    expect(REFERENCE_MARKS).toEqual([...BODY_POINT_IDS, 'crown', 'floor']);
    /* The crown and floor start where the ENGINE puts the stand-in's. */
    const v = bodyFromMeasurements(DEFAULT_POSITIONS, {}, {}).vertical;
    expect(D.crownY).toBeCloseTo(v.crownY, 6);
    expect(D.floorY).toBeCloseTo(v.floorY, 6);
    expect(D.placed).toEqual([]);
  });

  test('moving a mark IS movePoint: a pair moves and is placed together, and the axis places nothing else', () => {
    const to = { x: 0.3, y: 0.21 };
    const m = moveReferencePoint(D, 'left-shoulder', to);
    expect(m.points).toEqual(movePoint(D.points, 'left-shoulder', to));
    expect(symmetryHolds(m.points)).toBe(true);
    expect(m.points['right-shoulder'].x).toBeCloseTo(0.7, 6);
    expect(m.placed).toEqual(['left-shoulder', 'right-shoulder']);

    /* A centre mark stays on the axis. */
    const waist = moveReferencePoint(D, 'waist', { x: 0.7, y: 0.4 });
    expect(waist.points['waist']).toEqual({ x: 0.5, y: 0.4 });
    expect(waist.placed).toEqual(['waist']);

    /* The axis carries an UNPLACED figure sideways — which places none of it. */
    const axis = moveReferencePoint(D, 'body-centre', { x: 0.55, y: 0.5 });
    expect(axis.placed).toEqual(['body-centre']);
    for (const id of BODY_POINT_IDS) {
      expect(axis.points[id].x - D.points[id].x, id).toBeCloseTo(0.05, 6);
    }
  });

  test('crown and floor are levels, and are never closer than the minimum stature', () => {
    const crown = moveReferenceLevel(D, 'crown', 0.9);
    expect(crown.crownY).toBeCloseTo(D.floorY - MIN_STATURE, 6);
    expect(crown.placed).toEqual(['crown']);
    const floor = moveReferenceLevel(D, 'floor', 0);
    expect(floor.floorY).toBeCloseTo(D.crownY + MIN_STATURE, 6);
    expect(moveReferenceLevel(D, 'crown', Number.NaN)).toBe(D);
  });

  test('nothing is read from a mark nobody placed — the stand-in is never passed off as the reference', () => {
    const proportions = referenceProportions(D, 0.75);
    expect(proportions).toHaveLength(PROPOSABLE.length);
    for (const p of proportions) {
      expect(p.ratio, p.id).toBeNull();
      expect(p.blockedBy, p.id).toBe('marks');
    }
    expect(proportions.find((p) => p.id === 'leg-length')?.missing).toEqual(['left-hip', 'crown', 'floor']);

    const proposals = proposeFromReference(proportions, 170);
    expect(proposals).toHaveLength(3);
    expect(proposals.every((p) => p.state === 'unavailable' && p.why === 'marks')).toBe(true);

    /* Placing the stature alone still leaves every span unread. */
    const levels = moveReferenceLevel(moveReferenceLevel(D, 'crown', D.crownY), 'floor', D.floorY);
    expect(referenceProportions(levels, 0.75).find((p) => p.id === 'leg-length')?.missing).toEqual(['left-hip']);
  });

  test('a proportion is the marks’ own arithmetic, with widths put into the image’s height units', () => {
    const m = marked();
    const aspect = 0.5;
    /* Shoulders 0.4 and 0.6 of a picture half as wide as it is tall, over a
       stature of 0.8 of its height. */
    expect(ratioOf(m, aspect, 'shoulder-width')).toBeCloseTo((0.2 * 0.5) / 0.8, 9);
    expect(ratioOf(m, aspect, 'arm')).toBeCloseTo(Math.hypot(0.05 * 0.5, 0.25) / 0.8, 9);
    expect(ratioOf(m, aspect, 'leg-length')).toBeCloseTo(0.4 / 0.8, 9);
  });

  test('the same body in a wider crop, or drawn smaller, has the same proportions', () => {
    const m = marked();
    const remap = (fx: (x: number) => number, fy: (y: number) => number): ReferenceMarks => {
      const points = {} as Record<BodyPointId, { x: number; y: number }>;
      for (const id of BODY_POINT_IDS) points[id] = { x: fx(m.points[id].x), y: fy(m.points[id].y) };
      return { ...m, points, crownY: fy(m.crownY), floorY: fy(m.floorY) };
    };
    /* Padded left and right to twice the width: x squeezes, the aspect doubles. */
    const wider = remap((x) => 0.25 + 0.5 * x, (y) => y);
    /* The figure drawn at 60% in a corner of the same frame. */
    const smaller = remap((x) => 0.1 + 0.6 * x, (y) => 0.2 + 0.6 * y);
    for (const id of PROPOSABLE) {
      expect(ratioOf(wider, 1.0, id), `${id} wider`).toBeCloseTo(ratioOf(m, 0.5, id), 9);
      expect(ratioOf(smaller, 0.5, id), `${id} smaller`).toBeCloseTo(ratioOf(m, 0.5, id), 9);
    }
    /* A vertical needs no aspect; a width does, and says so rather than
       guessing one. */
    const unknown = referenceProportions(m, 0);
    expect(unknown.find((p) => p.id === 'leg-length')?.ratio).toBeCloseTo(0.5, 9);
    expect(unknown.find((p) => p.id === 'shoulder-width')?.blockedBy).toBe('aspect');
    expect(unknown.find((p) => p.id === 'arm')?.blockedBy).toBe('aspect');
  });

  test('no height, no estimate — never the standard figure’s 168cm standing in for this body’s', () => {
    const proportions = referenceProportions(marked(), 0.5);
    for (const h of [null, 0, Number.NaN, -170]) {
      const proposals = proposeFromReference(proportions, h);
      expect(proposals, String(h)).toHaveLength(3);
      for (const p of proposals) {
        expect(p.state, `${p.id} at ${String(h)}`).toBe('unavailable');
        if (p.state === 'unavailable') expect(p.why).toBe('height');
      }
    }
  });

  test('on the stand-in’s own marks, the leg estimate at 168cm is the engine’s own leg', () => {
    const [leg] = proposeFromReference(
      referenceProportions(allPlaced(D), 0.75).filter((p) => p.id === 'leg-length'), 168,
    );
    const engineLeg = bodyFromMeasurements(DEFAULT_POSITIONS, { height: 168 }, {}).vertical.legCm;
    expect(leg?.state).toBe('estimate');
    if (leg?.state !== 'estimate') return;
    expect(leg.valueCm).toBe(readMeasurement(String(engineLeg), 'cm', measurementDef('leg-length')).value);
    expect(leg.valueCm).toBe(84.5);
  });

  test('a front picture gives no girth and never the height', () => {
    const fromPicture = BODY_MEASUREMENTS
      .filter((d) => d.kind !== 'circumference' && d.kind !== 'height')
      .map((d) => d.id);
    expect([...PROPOSABLE].sort()).toEqual([...fromPicture].sort());
    expect(NOT_FROM_A_PICTURE).toEqual(['upper-bust', 'bust', 'under-bust', 'waist', 'hip', 'thigh']);

    /* Whatever the marks, no proposal is ever for a girth or the height. */
    let seen = 0;
    for (const dx of [-0.08, -0.03, 0, 0.04]) {
      for (const h of [150, 170, 195]) {
        let m = marked();
        m = moveReferencePoint(m, 'left-shoulder', { x: 0.4 + dx, y: 0.25 });
        for (const p of proposeFromReference(referenceProportions(m, 0.5), h)) {
          expect(NOT_FROM_A_PICTURE as readonly string[]).not.toContain(p.id);
          expect(p.id).not.toBe('height');
          seen += 1;
        }
      }
    }
    expect(seen).toBe(4 * 3 * 3);
  });

  test('marks that describe no body are refused, never clamped; every estimate is a value the Measure panel accepts', () => {
    let m = marked();
    /* Hip dragged below the floor: a negative leg. */
    m = moveReferencePoint(m, 'left-hip', { x: 0.42, y: 0.95 });
    /* Shoulders out to the frame's edges, on a picture twice as wide as tall. */
    m = moveReferencePoint(m, 'left-shoulder', { x: 0, y: 0.25 });
    const byId = new Map(proposeFromReference(referenceProportions(m, 2), 200).map((p) => [p.id, p]));
    const leg = byId.get('leg-length');
    const shoulder = byId.get('shoulder-width');
    expect(leg?.state).toBe('refused');
    if (leg?.state === 'refused') expect(leg.why).toBe('too-small');
    expect(shoulder?.state).toBe('refused');
    if (shoulder?.state === 'refused') {
      expect(shoulder.why).toBe('too-large');
      expect(shoulder.rawCm).toBeCloseTo((1 * 2 / 0.8) * 200, 6);
    }

    /* Across a sweep of heights, every proposal is one of two things and never
       a third: an estimate the Measure panel would accept exactly as it
       stands, or a refusal whose raw value really is outside the bounds. A
       refusal INSIDE the bounds, or an estimate outside them, is what a clamp
       or a bad rounding would produce, and is impossible here. (The narrow
       shoulders of `marked()` at 152.4cm come to 19.05cm, under the 20cm
       floor — so the sweep contains a genuine refusal to check.) */
    let estimatesSeen = 0;
    let refusedSeen = 0;
    for (const h of [152.4, 166, 170, 183.5, 201]) {
      for (const p of proposeFromReference(referenceProportions(marked(), 0.5), h)) {
        const def = measurementDef(p.id);
        if (p.state === 'estimate') {
          const read = readMeasurement(String(p.valueCm), 'cm', def);
          expect(read.validity, `${p.id} at ${h}`).toBe('ok');
          expect(read.value, `${p.id} at ${h}`).toBe(p.valueCm);
          estimatesSeen += 1;
        } else if (p.state === 'refused') {
          const outside = p.rawCm < def.minCm || p.rawCm > def.maxCm;
          if (!outside) throw new Error(`impossible: ${p.id} refused at ${p.rawCm}cm, inside ${def.minCm}–${def.maxCm}`);
          refusedSeen += 1;
        } else {
          throw new Error(`impossible: ${p.id} unavailable at ${h} with every mark placed`);
        }
      }
    }
    expect(estimatesSeen + refusedSeen).toBe(5 * 3);
    expect(refusedSeen).toBeGreaterThan(0);
    expect(estimatesSeen).toBeGreaterThan(10);
  });

  test('an estimate goes through planMeasurement — the one write rule a body type uses', () => {
    const proposals = proposeFromReference(referenceProportions(marked(), 0.5), 170);
    const e = estimates(proposals);
    expect(Object.keys(e).sort()).toEqual([...PROPOSABLE].sort());

    const bound = sessionBound({ height: 170 });
    const plan = planReference(proposals, PROPOSABLE, bound, true);
    expect(plan).toHaveLength(3);
    for (const w of plan) {
      expect(w).toEqual(planMeasurement(measurementDef(w.id), e[w.id] ?? -1, bound[w.id], true));
      expect(w.via).toBe('session');
    }
    /* Only what was chosen. */
    expect(planReference(proposals, ['leg-length'], bound, true).map((w) => w.id)).toEqual(['leg-length']);

    /* A stored shoulder is written to its own measurement, and replacing a
       saved value is flagged to be asked about — as a preset's is. */
    const stored: Record<BodyMeasurementId, Binding> = {
      ...bound, 'shoulder-width': { state: 'bound', pomId: 'pom-1', pomName: 'Shoulder', valueCm: 40 },
    };
    const storedPlan = planReference(proposals, PROPOSABLE, stored, true);
    const sw = storedPlan.find((w) => w.id === 'shoulder-width');
    expect(sw).toMatchObject({ via: 'stored', pomId: 'pom-1', from: 40 });
    expect(replacesSaved(storedPlan).map((w) => w.id)).toEqual(['shoulder-width']);
    expect(planReference(proposals, PROPOSABLE, stored, false).find((w) => w.id === 'shoulder-width'))
      .toMatchObject({ via: 'blocked', why: 'read-only' });
    const several: Record<BodyMeasurementId, Binding> = {
      ...bound, arm: { state: 'several', count: 2, valueCm: 58 },
    };
    expect(planReference(proposals, PROPOSABLE, several, true).find((w) => w.id === 'arm'))
      .toMatchObject({ via: 'blocked', why: 'several', count: 2 });

    /* And the preset is still exactly the same rule, measurement by measurement. */
    const regular = bodyTypePreset('regular');
    expect(planPreset(regular, bound, true)).toEqual(
      BODY_MEASUREMENTS.map((d) => planMeasurement(d, regular.measurements[d.id], bound[d.id], true)),
    );
  });

  test('applied, an estimate is a measurement: the engine draws it as it draws a typed one, and never reads the marks', () => {
    const m = marked();
    const applied: BodyMeasurements = {
      height: 170, ...estimates(proposeFromReference(referenceProportions(m, 0.5), 170)),
    };
    const body = bodyFromMeasurements(DEFAULT_POSITIONS, applied, {});
    const typed = bodyFromMeasurements(DEFAULT_POSITIONS, JSON.parse(JSON.stringify(applied)) as BodyMeasurements, {});
    expect(body).toEqual(typed);

    /* Measurement-driven: the shoulder is its measurement against the standard. */
    const driver = body.drivers.find((d) => d.id === 'shoulder-width');
    expect(driver?.ratio).toBeCloseTo((applied['shoulder-width'] ?? 0) / measurementDef('shoulder-width').standardCm, 9);
    expect(body.armScale).toBeCloseTo((applied.arm ?? 0) / measurementDef('arm').standardCm, 9);
    expect(body.vertical.legCm).toBe(applied['leg-length']);

    /* The reference's own geometry plays no part: move its marks wildly and
       the body from the SAME numbers is the same body. */
    const moved = moveReferencePoint(m, 'left-knee', { x: 0.2, y: 0.8 });
    expect(moved.points).not.toEqual(m.points);
    expect(bodyFromMeasurements(DEFAULT_POSITIONS, applied, {})).toEqual(body);

    /* And a manual edit afterwards is what the body follows. */
    const edited = bodyFromMeasurements(DEFAULT_POSITIONS, { ...applied, 'shoulder-width': 41.5 }, {});
    expect(edited.drivers.find((d) => d.id === 'shoulder-width')?.ratio).toBeCloseTo(41.5 / 39.5, 9);
  });

  test('front and back, body types and custom points all hold on a body a reference measured', () => {
    const applied: BodyMeasurements = {
      height: 170, ...estimates(proposeFromReference(referenceProportions(marked(), 0.5), 170)),
    };
    const body = bodyFromMeasurements(DEFAULT_POSITIONS, applied, {});

    /* Back: the same widths, the same landmarks bar the nape. */
    const back = viewBody(body, 'back');
    expect(back.halfWidth).toEqual(body.halfWidth);
    for (const id of BODY_POINT_IDS) {
      if (id === 'neck') continue;
      expect(back.positions[id], id).toEqual(body.positions[id]);
    }
    expect(symmetryHolds(body.positions)).toBe(true);

    /* A body type sees exactly the measurements the reference changed. */
    const regular = bodyTypePreset('regular');
    const current = { ...regular.measurements, ...applied };
    expect(presetDifferences(regular, current).sort())
      .toEqual(Object.keys(applied).filter((k) => {
        const id = k as BodyMeasurementId;
        return Math.abs((applied[id] ?? 0) - regular.measurements[id]) > 0.05;
      }).sort());

    /* A custom point placed on the unmeasured body is drawn where its
       attachment says on the measured one — it moved with the body. */
    const placed = baseFrame(DEFAULT_POSITIONS);
    const id = mintCustomPointId();
    const points = addCustomPoint([], placed, id, {
      label: 'Pocket opening', view: 'front', symmetry: 'left', measurement: null,
    }, { x: 0.43, y: DEFAULT_POSITIONS['waist'].y + 0.02 }) ?? [];
    const point = points[0];
    expect(point).toBeDefined();
    if (point === undefined) return;
    const [marker] = customMarkers(point, body);
    expect(marker?.at).toEqual(resolve(body, point.attachment));
    expect(marker?.at).not.toEqual(resolve(placed, point.attachment));
  });

  test('the face region is where the head is, and nothing that reads the body can read it', () => {
    const crownY = 0.1;
    const neck = { x: 0.5, y: 0.2 };
    const face = defaultFaceRegion(crownY, neck, 0.5);
    expect(face.cy - face.ry).toBeCloseTo(crownY, 6);
    expect(face.cy + face.ry).toBeCloseTo(neck.y, 6);
    expect(face.rx).toBeCloseTo((HEAD_ASPECT * face.ry) / 0.5, 6);

    const moved = moveFaceRegion(face, { x: 2, y: -1 });
    expect(moved).toEqual({ ...face, cx: 1, cy: 0 });

    /* The signature has no place for a face: marks and an aspect, nothing else. */
    expect(referenceProportions.length).toBe(2);

    /* No module that draws or measures a body imports the face. */
    const lib = path.join(HERE, '..', 'lib');
    const bodyModules = [
      'body-engine', 'body-deform', 'body-warp', 'body-measurements', 'body-points',
      'body-views', 'body-types', 'body-custom-points', 'body-grid', 'body-reference',
    ];
    for (const name of bodyModules) {
      expect(code(path.join(lib, `${name}.ts`)), name).not.toMatch(/reference-face/);
    }
    /* And nothing the body is built from imports the reference at all. */
    for (const name of bodyModules.filter((n) => n !== 'body-reference')) {
      expect(code(path.join(lib, `${name}.ts`)), name).not.toMatch(/body-reference/);
    }
    const components = path.join(HERE, '..', 'components');
    for (const name of ['BodyPointCanvas', 'ActorBodySimulator', 'BodySimulationPanel']) {
      expect(code(path.join(components, `${name}.tsx`)), name)
        .not.toMatch(/reference-face|body-reference|ReferencePersonCanvas/);
    }
  });

  test('the reference surface reads no pixels — every mark is where a person put it', () => {
    const source = code(path.join(HERE, '..', 'components', 'ReferencePersonCanvas.tsx'));
    expect(source).not.toMatch(/getImageData|toDataURL|getContext|<canvas|fetch\(/);
    const model = code(path.join(HERE, '..', 'lib', 'body-reference.ts'));
    expect(model).not.toMatch(/fetch\(|getImageData|@costume\/llm/);
  });
});

/**
 * ══ THE STORED FORM — 0069 ══
 *
 * What a mark is stored as, and what comes back. Absence is the starting
 * place, unplaced; `placed` is carried as a fact; a level has no x. The
 * round trip is the claim: marks -> rows -> marks loses nothing a picture
 * could be read from.
 */
test.describe('a reference person — the stored form', () => {
  const rowsOf = (m: ReferenceMarks): Record<string, StoredReferenceMark> => {
    const rows: Record<string, StoredReferenceMark> = {};
    for (const mark of REFERENCE_MARKS) {
      const row = storedReferenceMark(m, mark);
      if (row !== null) rows[mark] = row;
    }
    return rows;
  };

  test('a mark nobody moved has nothing to store, and comes back at its starting place', () => {
    expect(rowsOf(D)).toEqual({});
    expect(referenceMarksFrom({})).toEqual(D);
  });

  test('a placed pair is two rows, a level is a row with no x, and all of it comes back', () => {
    let m = moveReferenceLevel(D, 'crown', 0.1);
    m = moveReferenceLevel(m, 'floor', 0.9);
    m = moveReferencePoint(m, 'left-shoulder', { x: 0.4, y: 0.25 });
    const rows = rowsOf(m);
    expect(Object.keys(rows).sort()).toEqual(['crown', 'floor', 'left-shoulder', 'right-shoulder']);
    expect(rows['crown']).toEqual({ x: null, y: 0.1, placed: true });
    expect(rows['floor']).toEqual({ x: null, y: 0.9, placed: true });
    expect(rows['left-shoulder']?.placed).toBe(true);
    expect(rows['right-shoulder']?.placed).toBe(true);
    expect(referenceMarksFrom(rows)).toEqual(m);
  });

  /** The axis drag moves every landmark and places only the axis itself:
   * twenty-one rows that say "moved, not placed" — none of them read — and
   * one that says placed. Both facts come back. */
  test('a mark moved but not placed is stored as exactly that', () => {
    const m = moveReferencePoint(D, 'body-centre', { x: 0.6, y: D.points['body-centre'].y });
    expect(m.placed).toEqual(['body-centre']);
    const rows = rowsOf(m);
    expect(Object.keys(rows).length).toBeGreaterThan(1);
    for (const [key, row] of Object.entries(rows)) expect(row.placed, key).toBe(key === 'body-centre');
    const back = referenceMarksFrom(rows);
    expect(back.points).toEqual(m.points);
    expect(back.placed).toEqual(['body-centre']);
  });

  test('what changed is decided in stored form — a pair moved together is two marks', () => {
    const m = moveReferencePoint(D, 'left-hip', { x: 0.42, y: 0.6 });
    expect(changedReferenceMarks(D, m).sort()).toEqual(['left-hip', 'right-hip']);
    expect(changedReferenceMarks(m, m)).toEqual([]);
    /* And putting everything back is every stored mark, so each row is deleted. */
    expect(changedReferenceMarks(m, D).sort()).toEqual(['left-hip', 'right-hip']);
  });

  /** A stored row is refused nothing the model would refuse: a level below
   * the other by less than the minimum stature never reaches the store. */
  test('a level keeps the model\'s minimum stature on the way in and out', () => {
    const m = moveReferenceLevel(moveReferenceLevel(D, 'crown', 0.5), 'floor', 0.5);
    expect(m.floorY - m.crownY).toBeGreaterThanOrEqual(MIN_STATURE - 1e-9);
    expect(referenceMarksFrom(rowsOf(m))).toEqual(m);
  });
});
