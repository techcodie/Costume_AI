/**
 * THE CROQUIS, CAPTURED BEFORE ITS FIGURE MATHS MOVED — and held to it after.
 *
 * Update 5, Prompt 14a moves the croquis's figure maths out of
 * `BodySimulationPanel.tsx` into `lib/body-figure.ts`, and `Silhouette` into
 * `components/body/Silhouette.tsx`. A move is supposed to change nothing, and
 * "nothing" needs a definition that nobody chose. This file is that
 * definition: the croquis's own output, read off the running app in the commit
 * BEFORE the move and written to `tests/fixtures/body-figure-golden.json`.
 * After the move the same states are read again and must equal the file.
 *
 * ── WHAT IS READ, PER STATE ──
 *
 *   - the figure's `data-metrics` blob, parsed (every joint, width, depth and
 *     the garment layers' drawn extents);
 *   - every shape inside the figure and inside the callout layer, in document
 *     order: its tag, its class and its geometry (`d`, `cx`, `r`, `x1` …), and
 *     a text element's words. Never a `style` or `fill`, which carry React's
 *     generated ids rather than geometry;
 *   - the legend's drawn centimetres per region, and the status line.
 *
 * A path's `d` is compared with runs of whitespace collapsed to one space. The
 * whitespace inside a template literal changes when code is re-indented, and
 * it draws nothing; every number and every command still has to match exactly.
 *
 * ── WHICH STATES ──
 *
 * Both demo specifications (`scripts/seed-demo.mts`, tier C), rebuilt in a
 * fresh org with the demo's own POMs, graded cells, garments, garment pieces
 * and allowances: the principal's service uniform (S M L XL, base M) and the
 * supporting day wear (XS S M, base S, no measurements). For each: Men, Women
 * and Kids, front and side, at every size chip — 24 + 18 = 42 states, each
 * keyed by what it IS (`spec/kind/view/size`), never by the order it was read.
 *
 * Two deliberate differences from the demo, neither of which reaches the
 * geometry: both specifications are drafts (the demo's uniform is final, and a
 * final specification would refuse the body-kind change this walks through),
 * and neither is linked to a character or a scene, which a fresh org has none
 * of.
 *
 * ── HOW TO USE IT ──
 *
 *   BODY_FIGURE_GOLDEN=write  pnpm exec playwright test tests/body-figure-golden.spec.ts
 *       on the commit before a change that must not move the croquis;
 *   pnpm exec playwright test tests/body-figure-golden.spec.ts
 *       on every commit after it.
 *
 * A missing golden file is a failure, never a pass: a comparison against
 * nothing would be the test standing down.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import postgres from 'postgres';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN_PATH = path.join(HERE, 'fixtures', 'body-figure-golden.json');
const WRITE = process.env['BODY_FIGURE_GOLDEN'] === 'write';

type Kind = 'man' | 'woman' | 'kid';
type View = 'front' | 'side';
const KINDS: readonly Kind[] = ['man', 'woman', 'kid'];
const VIEWS: readonly View[] = ['front', 'side'];
/** How the croquis names each build in its default-source line. */
const KIND_READING: Record<Kind, string> = { man: 'adult man’s', woman: 'adult woman’s', kid: 'child’s' };

interface Shape {
  tag: string;
  cls: string;
  geometry: Record<string, string>;
  text?: string;
}

interface State {
  metrics: unknown;
  figure: Shape[];
  callouts: Shape[];
  legend: Record<string, string>;
  status: string;
}

interface SpecPlan {
  key: string;
  id: string;
  sizes: readonly string[];
}

/**
 * A GARMENT'S ROW ID IS NOT PART OF THE DRAWING.
 *
 * `data-metrics` reports each garment layer with its `specification_garments`
 * id, and that id is minted fresh for every seeded org — the first comparison
 * after the move differed in nothing else. So each garment is named by what it
 * is, its name, which is unique within a specification (asserted, because a
 * label that two garments share would let one stand in for the other). Applied
 * to every read before it is compared or written.
 */
function withGarmentsByName(metrics: unknown): unknown {
  if (typeof metrics !== 'object' || metrics === null) return metrics;
  const m = metrics as Record<string, unknown> & {
    garment?: Record<string, unknown> | null; garments?: Record<string, unknown>[];
  };
  const relabel = (g: Record<string, unknown>): Record<string, unknown> => ({ ...g, id: `garment: ${String(g['name'])}` });
  if (Array.isArray(m.garments)) {
    const names = m.garments.map((g) => String(g['name']));
    if (new Set(names).size !== names.length) throw new Error(`two garments share a name: ${names.join(', ')}`);
  }
  return {
    ...m,
    ...(m.garment === undefined || m.garment === null ? {} : { garment: relabel(m.garment) }),
    ...(Array.isArray(m.garments) ? { garments: m.garments.map(relabel) } : {}),
  };
}

/** The geometry attributes a shape can carry. Nothing else is read. */
const GEOMETRY =['d', 'cx', 'cy', 'rx', 'ry', 'r', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points'];

/**
 * The two demo specifications, in a fresh org. Every value below is copied
 * from `scripts/seed-demo.mts` tiers A, C and D — the POM definitions, the six
 * measurements and their grades, the cells calculated as base + steps × grade,
 * the garment pieces and their allowances, the garments and theirs.
 */
async function seedDemoSpecifications(org: Seeded): Promise<{ uniform: string; dayWear: string }> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => {
      await tx`
        insert into pom_definitions (org_id, name, code, description, body_region) values
          (${org.orgId}::uuid, 'Chest',          'CH', 'Around the fullest part of the chest, tape level.', 'chest'),
          (${org.orgId}::uuid, 'Waist',          'WA', 'Around the natural waist.',                         'waist'),
          (${org.orgId}::uuid, 'Hip',            'HP', 'Around the fullest part of the hip.',               'hip'),
          (${org.orgId}::uuid, 'Shoulder width', 'SW', 'Shoulder point to shoulder point, across the back.', 'shoulder'),
          (${org.orgId}::uuid, 'Sleeve length',  'SL', 'Shoulder point to wrist, arm slightly bent.',       'sleeve'),
          (${org.orgId}::uuid, 'Back length',    'BL', 'Nape to natural waist.',                            'length')`;
      const [tunicPiece] = await tx<{ id: string }[]>`
        insert into garment_identities (org_id, project_id, name, garment_type, default_fit_profile)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, 'Service tunic', 'top', 'fitted') returning id`;
      const [trouserPiece] = await tx<{ id: string }[]>`
        insert into garment_identities (org_id, project_id, name, garment_type, default_fit_profile)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, 'Wool trousers', 'trousers', 'regular') returning id`;
      if (tunicPiece === undefined || trouserPiece === undefined) throw new Error('garment pieces were not created');
      await tx`
        insert into garment_identity_ease (org_id, identity_id, body_region, ease_cm) values
          (${org.orgId}::uuid, ${tunicPiece.id}::uuid,   'chest', 6.00),
          (${org.orgId}::uuid, ${tunicPiece.id}::uuid,   'waist', 4.00),
          (${org.orgId}::uuid, ${trouserPiece.id}::uuid, 'waist', 2.00),
          (${org.orgId}::uuid, ${trouserPiece.id}::uuid, 'hip',   4.00)`;

      const [uniform] = await tx<{ id: string }[]>`
        insert into measurement_specifications (
          org_id, project_id, name, size_labels, base_size_label, preferred_unit, status,
          garment_type, fit_profile, section, simulation_body_kind
        ) values (
          ${org.orgId}::uuid, ${org.projectId}::uuid, 'Principal — service uniform',
          array['S','M','L','XL'], 'M', 'cm', 'draft', 'jacket', 'fitted', 'upper', 'man'
        ) returning id`;
      const [dayWear] = await tx<{ id: string }[]>`
        insert into measurement_specifications (
          org_id, project_id, name, size_labels, base_size_label, preferred_unit, status,
          garment_type, fit_profile, section, simulation_body_kind
        ) values (
          ${org.orgId}::uuid, ${org.projectId}::uuid, 'Supporting — day wear',
          array['XS','S','M'], 'S', 'cm', 'draft', 'dress', 'regular', 'upper', 'woman'
        ) returning id`;
      if (uniform === undefined || dayWear === undefined) throw new Error('specifications were not created');

      await tx`
        insert into specification_poms (
          org_id, specification_id, pom_definition_id, base_value_cm, grade_increment_cm,
          tolerance_cm, sort_order, view, measurement_type, body_region
        )
        select ${org.orgId}::uuid, ${uniform.id}::uuid, d.id, v.base, v.grade, 1.00, v.sort, 'front', v.mtype, d.body_region
        from (values
          ('CH', 102.00, 4.00, 10, 'circumference'),
          ('WA',  86.00, 4.00, 20, 'circumference'),
          ('HP',  98.00, 4.00, 30, 'circumference'),
          ('SW',  47.00, 1.50, 40, 'point_to_point'),
          ('SL',  64.00, 1.50, 50, 'point_to_point'),
          ('BL',  44.00, 1.00, 60, 'point_to_point')
        ) as v(code, base, grade, sort, mtype)
        join pom_definitions d on d.org_id = ${org.orgId}::uuid and d.code = v.code`;
      await tx`
        insert into specification_pom_values (org_id, specification_pom_id, size_label, value_cm, source)
        select ${org.orgId}::uuid, p.id, l.label,
               round(p.base_value_cm + (l.pos - b.pos) * coalesce(p.grade_increment_cm, 0), 2),
               'calculated'
        from specification_poms p
        join measurement_specifications s on s.id = p.specification_id
        cross join lateral unnest(s.size_labels) with ordinality as l(label, pos)
        join lateral (
          select pos from unnest(s.size_labels) with ordinality as x(label, pos) where x.label = s.base_size_label
        ) as b on true
        where p.specification_id = ${uniform.id}::uuid`;

      const [tunic] = await tx<{ id: string }[]>`
        insert into specification_garments (org_id, specification_id, name, garment_type, fit_profile, sort_order, identity_id)
        values (${org.orgId}::uuid, ${uniform.id}::uuid, 'Service tunic', 'top', 'fitted', 10, ${tunicPiece.id}::uuid) returning id`;
      const [trousers] = await tx<{ id: string }[]>`
        insert into specification_garments (org_id, specification_id, name, garment_type, fit_profile, sort_order, identity_id)
        values (${org.orgId}::uuid, ${uniform.id}::uuid, 'Wool trousers', 'trousers', 'regular', 20, ${trouserPiece.id}::uuid) returning id`;
      await tx`
        insert into specification_garments (org_id, specification_id, name, garment_type, fit_profile, sort_order)
        values (${org.orgId}::uuid, ${dayWear.id}::uuid, 'Day dress', 'dress', 'regular', 10)`;
      if (tunic === undefined || trousers === undefined) throw new Error('garments were not created');
      await tx`
        insert into specification_ease_overrides (org_id, specification_id, garment_id, body_region, ease_cm) values
          (${org.orgId}::uuid, ${uniform.id}::uuid, ${tunic.id}::uuid,    'chest', 6.00),
          (${org.orgId}::uuid, ${uniform.id}::uuid, ${trousers.id}::uuid, 'waist', 2.00)`;
      return { uniform: uniform.id, dayWear: dayWear.id };
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Every shape under `root`, in document order, by geometry alone. */
async function shapesOf(root: Locator): Promise<Shape[]> {
  return root.evaluate((svg, attrs) => {
    const out: { tag: string; cls: string; geometry: Record<string, string>; text?: string }[] = [];
    for (const el of Array.from(svg.querySelectorAll('path, ellipse, circle, line, rect, polygon, polyline, text'))) {
      const geometry: Record<string, string> = {};
      for (const name of attrs) {
        const value = el.getAttribute(name);
        if (value === null) continue;
        geometry[name] = name === 'd' || name === 'points' ? value.replace(/\s+/g, ' ').trim() : value;
      }
      const shape: { tag: string; cls: string; geometry: Record<string, string>; text?: string } = {
        tag: el.tagName.toLowerCase(),
        cls: el.getAttribute('class') ?? '',
        geometry,
      };
      if (el.tagName.toLowerCase() === 'text') shape.text = (el.textContent ?? '').trim();
      out.push(shape);
    }
    return out;
  }, GEOMETRY);
}

/**
 * Read one state. Called only once the controls that define it have been seen
 * to take effect, so the first touch of the figure is never a one-shot read of
 * a render still on its way.
 */
async function readState(page: Page, view: View): Promise<State> {
  const figure = page.getByTestId('bodysim-figure');
  await expect(figure).toHaveAttribute('aria-label', `Schematic ${view}-view body silhouette`);
  await expect(figure).toHaveAttribute('data-metrics', /^\{.+\}$/);
  const metricsText = await figure.getAttribute('data-metrics');
  if (metricsText === null) throw new Error('the figure carries no data-metrics');
  const callouts = page.getByTestId('bodysim-stage').locator('svg.bodysim__annotations');
  await expect(callouts).toHaveCount(1);
  const legendRows = page.getByTestId('bodysim-legend').locator('li[data-region]');
  /* The croquis's eleven regions, every time: asserted before the rows are
     read, so an empty legend cannot pass as an unchanged one. */
  await expect(legendRows).toHaveCount(11);
  const legend = await legendRows.evaluateAll((rows) => Object.fromEntries(
    rows.map((row) => [row.getAttribute('data-region') ?? '', row.getAttribute('data-drawn-cm') ?? '']),
  ));
  return {
    metrics: withGarmentsByName(JSON.parse(metricsText) as unknown),
    figure: await shapesOf(figure),
    callouts: await shapesOf(callouts),
    legend,
    status: ((await page.getByTestId('bodysim-status').textContent()) ?? '').replace(/\s+/g, ' ').trim(),
  };
}

async function walkSpecification(page: Page, plan: SpecPlan, into: Map<string, State>): Promise<void> {
  await page.goto(`/measurements/specs/${plan.id}`);
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
  for (const kind of KINDS) {
    const kindButton = page.getByTestId(`bodysim-kind-${kind}`);
    await kindButton.click();
    await expect(kindButton).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('bodysim-default-source')).toContainText(KIND_READING[kind]);
    for (const view of VIEWS) {
      const viewButton = page.getByTestId(`actor-view-${view}`);
      await viewButton.click();
      await expect(viewButton).toHaveAttribute('aria-pressed', 'true');
      for (const size of plan.sizes) {
        const chip = page.getByTestId(`bodysim-size-${size}`);
        await chip.click();
        await expect(chip).toHaveAttribute('aria-pressed', 'true');
        await expect(page.getByTestId('bodysim-size-note')).toContainText(`at size ${size}`);
        into.set(`${plan.key}/${kind}/${view}/${size}`, await readState(page, view));
      }
    }
  }
}

test.describe('the croquis is unchanged by moving its figure maths', () => {
  test.setTimeout(300_000);

  test('both demo specifications, every build, both views, every size, equal the golden file', async ({ page }) => {
    const org = await seedOrg('body-golden');
    await useSession(page.context(), org);
    const ids = await seedDemoSpecifications(org);
    const plans: SpecPlan[] = [
      { key: 'uniform', id: ids.uniform, sizes: ['S', 'M', 'L', 'XL'] },
      { key: 'day-wear', id: ids.dayWear, sizes: ['XS', 'S', 'M'] },
    ];

    const states = new Map<string, State>();
    for (const plan of plans) await walkSpecification(page, plan, states);
    /* 4 sizes × 3 builds × 2 views, plus 3 × 3 × 2. Counted before anything
       is compared, so a walk that read nothing cannot equal a file. */
    expect(states.size).toBe(42);

    if (WRITE) {
      mkdirSync(path.dirname(GOLDEN_PATH), { recursive: true });
      const ordered = Object.fromEntries([...states.entries()].sort(([a], [b]) => a.localeCompare(b)));
      writeFileSync(GOLDEN_PATH, `${JSON.stringify(ordered, null, 1)}\n`);
      console.log(`body-figure golden WRITTEN: ${states.size} states to ${path.relative(process.cwd(), GOLDEN_PATH)}`);
      return;
    }

    if (!existsSync(GOLDEN_PATH)) {
      throw new Error(
        `No golden file at ${GOLDEN_PATH}. Capture it on the commit BEFORE the change it guards, `
        + 'with BODY_FIGURE_GOLDEN=write — a comparison against nothing would pass for the wrong reason.',
      );
    }
    const golden = JSON.parse(readFileSync(GOLDEN_PATH, 'utf8')) as Record<string, State>;
    expect(Object.keys(golden).sort()).toEqual([...states.keys()].sort());
    for (const [key, state] of states) {
      const expected = golden[key];
      if (expected === undefined) throw new Error(`the golden file has no state ${key}`);
      expect(state.metrics, `${key}: data-metrics`).toEqual(expected.metrics);
      /* Document order is the figure's paint order — what is drawn over what —
         so the sequence itself is part of the drawing and is compared whole:
         its length first, then each shape, named by its place in that order. */
      expect(state.figure.length, `${key}: shape count in the figure`).toBe(expected.figure.length);
      for (let i = 0; i < state.figure.length; i += 1) {
        expect(state.figure[i], `${key}: figure shape ${i} (${expected.figure[i]?.cls ?? ''})`).toEqual(expected.figure[i]);
      }
      expect(state.callouts, `${key}: callouts`).toEqual(expected.callouts);
      expect(state.legend, `${key}: legend`).toEqual(expected.legend);
      expect(state.status, `${key}: status`).toBe(expected.status);
    }
  });
});
