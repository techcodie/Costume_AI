/**
 * THE SIZE UNIVERSE'S CHARTS — the teacher's Size charts tab (2 December 2026). Migration 0147.
 *
 * PROPOSAL: `apps/api/**` is Ritik's area. New endpoints for a redesigned page.
 *
 * A chart is the studio's own: settings (title, brand, colour, measurements,
 * size range) and cells. A chart nobody has saved reads as EMPTY — never as his
 * template's values (size-universe/template.ts says why). His values arrive
 * only through POST …/start, a person's choice, and each one is stored as a
 * starting value until somebody types over it.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import {
  CATEGORIES, COUNTRIES, DEFAULT_THEME, GENDERS, MEASURES, SIZE_LABELS, THEMES, categoryOf, isCountry, isGender, isMeasure, measuresFor, startingValue,
  type Country, type Gender, type Measure,
} from '../size-universe/template.js';

type Body = Record<string, unknown>;
interface Kind { country: Country; gender: Gender; category: string; defaults: readonly Measure[] }

/** The chart a request names: country, gender and one of his categories for that gender. */
function kindOf(v: Body): Kind | string {
  if (!isCountry(v['country'])) return `country must be one of ${COUNTRIES.map(([c]) => c).join(', ')}`;
  if (!isGender(v['gender'])) return `gender must be one of ${GENDERS.join(', ')}`;
  const cat = categoryOf(v['gender'], v['category']);
  if (cat === undefined) return `category must be one of ${CATEGORIES[v['gender']].map(([n]) => n).join(', ')} for ${v['gender']}`;
  return { country: v['country'], gender: v['gender'], category: cat[0], defaults: cat[3] };
}

interface ChartRow { id: string; title: string | null; brand: string | null; theme: string | null; measures: string[] | null; size_from: number; size_to: number }

async function readChart(tx: OrgTx, k: Kind) {
  const [c] = await tx<ChartRow[]>`
    select id, title, brand, theme, measures, size_from, size_to from size_universe_charts
    where country = ${k.country} and gender = ${k.gender} and category = ${k.category}`;
  const values = c === undefined ? [] : await tx<{ measure: Measure; size_index: number; value_cm: string; source: 'start' | 'typed' }[]>`
    select measure, size_index, value_cm::text, source from size_universe_values where chart_id = ${c.id}::uuid order by measure, size_index`;
  return {
    country: k.country, gender: k.gender, category: k.category,
    saved: c !== undefined,
    title: c?.title ?? null, brand: c?.brand ?? null, theme: c?.theme ?? DEFAULT_THEME,
    /** The measurements shown: the person's choice, or his category's own. */
    measures: (c?.measures as Measure[] | null | undefined) ?? [...k.defaults],
    sizeFrom: c?.size_from ?? 0, sizeTo: c?.size_to ?? 7,
    labels: SIZE_LABELS[k.gender][k.country],
    values: values.map((v) => ({ measure: v.measure, sizeIndex: v.size_index, valueCm: Number(v.value_cm), source: v.source })),
  };
}

/** The chart's row, made on first write with his category's measurements and the full range. */
async function ensureChart(tx: OrgTx, orgId: string, userId: string, k: Kind): Promise<string> {
  await tx`insert into size_universe_charts (org_id, country, gender, category, created_by)
    values (${orgId}::uuid, ${k.country}, ${k.gender}, ${k.category}, ${userId}::uuid)
    on conflict (org_id, country, gender, category) do nothing`;
  const [c] = await tx<{ id: string }[]>`select id from size_universe_charts where country = ${k.country} and gender = ${k.gender} and category = ${k.category}`;
  if (c === undefined) throw new Error('impossible: a size chart was just written and cannot be read');
  return c.id;
}

const query = (request: FastifyRequest): Body => (request.query ?? {}) as Body;
const body = (request: FastifyRequest): Body => (request.body ?? {}) as Body;

export function registerSizeUniverseCharts(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** GET /v1/size-universe/vocabulary — his countries, genders, size labels, categories, measurements and colours. */
  app.get('/v1/size-universe/vocabulary', orgRoute(async () => ({
    countries: COUNTRIES.map(([code, name, mark]) => ({ code, name, mark })),
    genders: GENDERS,
    categories: Object.fromEntries(GENDERS.map((g) => [g, CATEGORIES[g].map(([name, icon, group, measures]) => ({ name, icon, group, measures }))])),
    measures: Object.fromEntries(GENDERS.map((g) => [g, measuresFor(g).map((k) => ({ key: k, label: MEASURES[k][0] }))])),
    sizeLabels: SIZE_LABELS,
    themes: THEMES.map(([name, hex]) => ({ name, hex })),
    defaultTheme: DEFAULT_THEME,
  })));

  /** GET /v1/size-universe/chart?country=&gender=&category= — the studio's chart; empty when it has none. */
  app.get('/v1/size-universe/chart', orgRoute(async ({ tx, request, reply }) => {
    const k = kindOf(query(request));
    if (typeof k === 'string') return reply.code(400).send({ error: k });
    return readChart(tx, k);
  }));

  /** PUT /v1/size-universe/chart — its title, brand, colour, measurements and size range. Any subset. */
  app.put('/v1/size-universe/chart', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = body(request);
    const k = kindOf(b);
    if (typeof k === 'string') return reply.code(400).send({ error: k });
    const errors: string[] = [];
    const cols: Record<string, unknown> = {};
    for (const [key, max] of [['title', 200], ['brand', 120]] as const) {
      if (!Object.prototype.hasOwnProperty.call(b, key)) continue;
      const v = b[key];
      if (v === null || (typeof v === 'string' && v.trim() === '')) cols[key] = null;
      else if (typeof v !== 'string' || v.trim().length > max) errors.push(`${key} must be text of ${max} characters or fewer`);
      else cols[key] = v.trim();
    }
    if (Object.prototype.hasOwnProperty.call(b, 'theme')) {
      const v = b['theme'];
      if (v === null) cols['theme'] = null;
      else if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) errors.push('theme must be a colour like #4a3a8a');
      else cols['theme'] = v.toLowerCase();
    }
    if (Object.prototype.hasOwnProperty.call(b, 'measures')) {
      const v = b['measures'];
      const allowed = new Set(measuresFor(k.gender));
      if (v === null) cols['measures'] = null;
      else if (!Array.isArray(v) || v.length > 30 || !v.every((m) => isMeasure(m) && allowed.has(m))) errors.push(`measures must be from ${[...allowed].join(', ')}`);
      else cols['measures'] = [...new Set(v as Measure[])];
    }
    const range = (key: 'sizeFrom' | 'sizeTo'): number | undefined => {
      if (!Object.prototype.hasOwnProperty.call(b, key)) return undefined;
      const v = b[key];
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 7) { errors.push(`${key} must be a size from 0 to 7`); return undefined; }
      return v;
    };
    const from = range('sizeFrom');
    const to = range('sizeTo');
    if (errors.length > 0) return reply.code(400).send({ error: errors.join('; '), errors });
    // Checked against the chart as saved BEFORE anything is made: a refused range leaves no empty chart behind.
    const [cur] = await tx<{ size_from: number; size_to: number }[]>`
      select size_from, size_to from size_universe_charts where country = ${k.country} and gender = ${k.gender} and category = ${k.category}`;
    const nextFrom = from ?? cur?.size_from ?? 0;
    const nextTo = to ?? cur?.size_to ?? 7;
    if (nextTo < nextFrom) return reply.code(400).send({ error: 'the size range must not run backwards', errors: ['sizeTo must not come before sizeFrom'] });
    const id = await ensureChart(tx, membership.orgId, membership.userId, k);
    if (from !== undefined) cols['size_from'] = from;
    if (to !== undefined) cols['size_to'] = to;
    const plain = Object.fromEntries(Object.entries(cols).filter(([key]) => key !== 'measures'));
    if (Object.keys(plain).length > 0) await tx`update size_universe_charts set ${tx(plain as Record<string, string>)}, updated_at = now() where id = ${id}::uuid`;
    if ('measures' in cols) {
      const m = cols['measures'] as Measure[] | null;
      await tx`update size_universe_charts set measures = ${m === null ? null : tx.array(m)}::text[], updated_at = now() where id = ${id}::uuid`;
    }
    return readChart(tx, k);
  }));

  /**
   * PUT /v1/size-universe/chart/values { …, cells: [{ measure, sizeIndex, valueCm | null }] }
   * — values a person typed. A typed value replaces a starting one; null clears the cell.
   */
  app.put('/v1/size-universe/chart/values', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = body(request);
    const k = kindOf(b);
    if (typeof k === 'string') return reply.code(400).send({ error: k });
    const cells = b['cells'];
    const allowed = new Set(measuresFor(k.gender));
    if (!Array.isArray(cells) || cells.length === 0 || cells.length > 400) return reply.code(400).send({ error: 'cells must be a list of 1 to 400 cells' });
    const errors: string[] = [];
    const clean: { measure: Measure; size: number; cm: number | null }[] = [];
    for (const [n, raw] of cells.entries()) {
      const c = raw as Body;
      const m = c['measure'];
      const size = c['sizeIndex'];
      const cm = c['valueCm'];
      if (!isMeasure(m) || !allowed.has(m)) { errors.push(`cell ${n + 1}: measure must be one of ${[...allowed].join(', ')}`); continue; }
      if (typeof size !== 'number' || !Number.isInteger(size) || size < 0 || size > 7) { errors.push(`cell ${n + 1}: sizeIndex must be 0 to 7`); continue; }
      if (cm !== null && (typeof cm !== 'number' || !Number.isFinite(cm) || cm <= 0 || cm >= 300 || Math.round(cm * 10) !== cm * 10)) {
        errors.push(`cell ${n + 1}: valueCm must be a body measurement in centimetres, to a tenth, or null`); continue;
      }
      clean.push({ measure: m, size, cm: cm as number | null });
    }
    if (errors.length > 0) return reply.code(400).send({ error: errors.join('; '), errors });
    const id = await ensureChart(tx, membership.orgId, membership.userId, k);
    for (const c of clean) {
      if (c.cm === null) {
        await tx`delete from size_universe_values where chart_id = ${id}::uuid and measure = ${c.measure} and size_index = ${c.size}`;
      } else {
        await tx`insert into size_universe_values (chart_id, org_id, measure, size_index, value_cm, source, updated_by)
          values (${id}::uuid, ${membership.orgId}::uuid, ${c.measure}, ${c.size}, ${c.cm}, 'typed', ${membership.userId}::uuid)
          on conflict (chart_id, measure, size_index) do update set value_cm = excluded.value_cm, source = 'typed',
            updated_by = excluded.updated_by, updated_at = now()`;
      }
    }
    return readChart(tx, k);
  }));

  /**
   * POST /v1/size-universe/chart/start — his starting values, into every EMPTY
   * cell of the chart's measurements, marked as starting values. A cell a person
   * typed is never touched.
   */
  app.post('/v1/size-universe/chart/start', orgRoute(async ({ tx, membership, request, reply }) => {
    const k = kindOf(body(request));
    if (typeof k === 'string') return reply.code(400).send({ error: k });
    const id = await ensureChart(tx, membership.orgId, membership.userId, k);
    const chart = await readChart(tx, k);
    let filled = 0;
    for (const m of chart.measures) {
      for (let size = 0; size < 8; size += 1) {
        const v = startingValue(k.country, k.gender, m, size);
        if (v === null) continue;
        const done = await tx`insert into size_universe_values (chart_id, org_id, measure, size_index, value_cm, source, updated_by)
          values (${id}::uuid, ${membership.orgId}::uuid, ${m}, ${size}, ${v}, 'start', ${membership.userId}::uuid)
          on conflict (chart_id, measure, size_index) do nothing returning measure`;
        filled += done.length;
      }
    }
    return { ...(await readChart(tx, k)), filled };
  }));
}
