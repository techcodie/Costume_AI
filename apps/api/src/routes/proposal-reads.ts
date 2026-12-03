/**
 * PROPOSAL READS — Update 5, Prompt 13 (read-only aggregates, Appendix A).
 *
 *   GET /v1/proposals/picker   every production, with its type, its house and
 *                              where its proposal stands, for "Prepare a proposal"
 *   GET /v1/projects/:id/proposal-figures
 *                              the figures Update 4 left out of the proposal (13e):
 *                              looks and garments per character and per scene,
 *                              cost per character per currency, and looks to review
 *
 * ── EVERY PRODUCTION, IN ONE READ ──
 *
 * preview36's `openProposalPicker` lists every project with its type badge and
 * its proposal's status. The picker used to read each production's proposal
 * separately — one request per card, two hundred and five requests for two
 * hundred and five productions. This answers all of them at once, unpaged:
 * a picker that stopped at a page would drop a production without saying so
 * (C.4 (1)), and the rows are small.
 *
 * A production with no proposal row has not started one: `proposal: null`,
 * which the screen says as "Not started". Nothing here writes.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { budgetFor } from '../budget/service.js';
import { sketchOf, type LookSketchFacts } from '../look-sketch.js';
import { lineTotal } from './budget-plan.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A costume's garment list: its four component slots and its accessories (routes/costumes.ts `CostumeConfig`). */
const SLOTS = ['top', 'bottom', 'outerwear', 'footwear'] as const;

/** How many garments a look's own list names: each filled slot, and each accessory. */
export function garmentCount(config: unknown): number {
  const c = (typeof config === 'object' && config !== null ? config : {}) as { components?: Record<string, unknown>; accessories?: unknown };
  const slots = SLOTS.filter((k) => typeof c.components?.[k] === 'string' && (c.components[k] as string).trim() !== '').length;
  const accessories = Array.isArray(c.accessories) ? c.accessories.filter((a) => typeof a === 'string' && a.trim() !== '').length : 0;
  return slots + accessories;
}

/** Amounts by currency, never added across currencies (A.7). */
type ByCurrency = Map<string, number>;
const add = (m: ByCurrency, currency: string, minor: number): void => { m.set(currency, (m.get(currency) ?? 0) + minor); };
const listed = (m: ByCurrency): { currency: string; minor: number }[] =>
  [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, minor]) => ({ currency, minor }));

const iso = (v: Date | string | null): string | null => (v === null ? null : new Date(v).toISOString());

export function registerProposalReads(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/proposals/picker', orgRoute(async ({ tx }) => {
    // No org predicate: the policy scopes every table read here (as GET /v1/projects says).
    const rows = await tx<{
      id: string; title: string; type_label: string | null; house_name: string | null;
      status: string | null; sent_at: Date | null; decided_at: Date | null;
    }[]>`
      select p.id, p.title, ct.label as type_label, h.name as house_name,
             pr.status, pr.sent_at, pr.decided_at
      from projects p
      left join content_types ct on ct.key = p.content_type
      left join production_houses h on h.id = p.production_house_id
      left join proposals pr on pr.project_id = p.id
      where p.archived_at is null -- Prompt 16: an archived production is in no picker
      order by p.created_at asc, p.id asc`;
    return {
      productions: rows.map((r) => ({
        id: r.id,
        title: r.title,
        typeLabel: r.type_label,
        houseName: r.house_name,
        proposal: r.status === null ? null : { status: r.status, sentAt: iso(r.sent_at), decidedAt: iso(r.decided_at) },
      })),
    };
  }));
}

/**
 * THE PROPOSAL'S OWN FIGURES (13e; Update 4 Phase 2 left them out).
 *
 * ── LOOKS AND GARMENTS ──
 *
 * A look is one of a character's costumes (`costumes`); its garments are the
 * ones its own list names — the filled component slots and the accessories.
 * Per character: that character's looks. Per scene: the looks made for that
 * scene (`costumes.scene_key`, a derived key); the page joins them to the
 * parser's scenes by that key, and says how many name a scene the script no
 * longer has.
 *
 * ── COST PER CHARACTER ──
 *
 * The budget plan's lines, summed per character and PER CURRENCY — never one
 * total across currencies. A line belongs to a costume change, `c:<CUE>:…`,
 * the plan's own anchor; only lines whose change the script still derives are
 * counted, exactly the lines the plan shows (its orphans are named there, not
 * here). A change's cue is matched to the roster by the character's
 * `normalized` cue, the same link the portals use; a cue no roster character
 * carries is reported as unmatched with its amounts, not dropped and not
 * guessed onto somebody.
 *
 * ── TO REVIEW ──
 *
 * Looks not yet approved: a look's status is its newest review round's, as
 * the look-review routes decide it (no round is waiting, a newest round of
 * notes is changes requested).
 */
export function registerProposalFigures(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/projects/:id/proposal-figures', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(404).send({ error: 'production not found' });
    const [project] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project === undefined) return reply.code(404).send({ error: 'production not found' });

    const roster = await tx<{ id: string; canonical_name: string; normalized: string }[]>`
      select id, canonical_name, normalized from characters where project_id = ${projectId}::uuid`;
    const looks = await tx<{ id: string; character_id: string; name: string; scene_key: string | null; config: unknown }[]>`
      select id, character_id, name, scene_key, config from costumes where project_id = ${projectId}::uuid order by created_at, id`;
    const newest = looks.length === 0 ? [] : await tx<{ costume_id: string; kind: string }[]>`
      select distinct on (lr.costume_id) lr.costume_id, r.kind
      from look_reviews lr join look_review_rounds r on r.review_id = lr.id
      where lr.costume_id = any(${looks.map((l) => l.id)}::uuid[])
      order by lr.costume_id, r.created_at desc, r.id desc`;
    const statusOf = new Map(newest.map((r) => [r.costume_id, r.kind === 'approved' ? 'approved' : 'changes']));
    const nameOf = new Map(roster.map((c) => [c.id, c.canonical_name]));
    // 13h: each character's first look, with its review picture where one was added, and what its sketch is drawn from.
    const pictures = looks.length === 0 ? [] : await tx<{ costume_id: string; picture_file_id: string | null }[]>`
      select costume_id, picture_file_id from look_reviews where costume_id = any(${looks.map((l) => l.id)}::uuid[])`;
    const pictureOf = new Map(pictures.map((p) => [p.costume_id, p.picture_file_id]));
    const firstLook = new Map<string, { costumeId: string; name: string; pictureFileId: string | null; sketch: LookSketchFacts }>();
    for (const l of looks) {
      if (!firstLook.has(l.character_id)) firstLook.set(l.character_id, { costumeId: l.id, name: l.name, pictureFileId: pictureOf.get(l.id) ?? null, sketch: sketchOf(l.config) });
    }

    const perCharacter = new Map(roster.map((c) => [c.id, { looks: 0, garments: 0, cost: new Map() as ByCurrency }]));
    const perScene = new Map<string, { looks: { costumeId: string; name: string; characterId: string }[]; garments: number }>();
    for (const l of looks) {
      const g = garmentCount(l.config);
      const c = perCharacter.get(l.character_id);
      if (c !== undefined) { c.looks += 1; c.garments += g; }
      if (l.scene_key !== null) {
        const at = perScene.get(l.scene_key) ?? { looks: [], garments: 0 };
        at.looks.push({ costumeId: l.id, name: l.name, characterId: l.character_id });
        at.garments += g;
        perScene.set(l.scene_key, at);
      }
    }

    // The budget plan's lines, on the script the proposal shows (the newest the parser has finished).
    const [script] = await tx<{ id: string }[]>`
      select id from scripts where project_id = ${projectId}::uuid and status in ('ready','analyzing') order by created_at desc, id desc limit 1`;
    const unmatched = new Map<string, ByCurrency>();
    let linesCounted = 0;
    if (script !== undefined) {
      const { costumes } = await budgetFor(tx, { scriptId: script.id, projectId });
      const cueOf = new Map(costumes.map((c) => [c.changeKey, c.character]));
      const byCue = new Map(roster.map((c) => [c.normalized.trim().toUpperCase(), c.id]));
      const lines = await tx<{ change_key: string; quantity: string; unit_rate_minor: string; currency: string }[]>`
        select change_key, quantity::text, unit_rate_minor::text, currency from budget_lines where script_id = ${script.id}::uuid
          -- The script's own costumes: a proposal is costed from what the script derives, and a costume a person
          -- added in the budget workspace (0145, change_key null) is not one of them.
          and change_key is not null`;
      for (const line of lines) {
        const cue = cueOf.get(line.change_key);
        if (cue === undefined) continue; // an orphan: the plan names it; it is no character's cost here
        linesCounted += 1;
        const minor = lineTotal(Number(line.quantity), Number(line.unit_rate_minor));
        const id = byCue.get(cue.trim().toUpperCase());
        const target = id === undefined ? undefined : perCharacter.get(id);
        if (target !== undefined) add(target.cost, line.currency, minor);
        else {
          const m = unmatched.get(cue) ?? new Map();
          add(m, line.currency, minor);
          unmatched.set(cue, m);
        }
      }
    }

    const toReview = looks.filter((l) => statusOf.get(l.id) !== 'approved').map((l) => ({
      costumeId: l.id, name: l.name, characterId: l.character_id, characterName: nameOf.get(l.character_id) ?? null,
      status: statusOf.get(l.id) ?? 'waiting',
    }));
    return {
      scriptId: script?.id ?? null,
      linesCounted,
      characters: roster.map((c) => {
        const at = perCharacter.get(c.id);
        return { characterId: c.id, looks: at?.looks ?? 0, garments: at?.garments ?? 0, cost: listed(at?.cost ?? new Map()), firstLook: firstLook.get(c.id) ?? null };
      }),
      unmatchedCost: [...unmatched.entries()].map(([character, m]) => ({ character, cost: listed(m) })),
      scenes: [...perScene.entries()].map(([key, v]) => ({ key, looks: v.looks, garments: v.garments })),
      looks: looks.length,
      garments: looks.reduce((n, l) => n + garmentCount(l.config), 0),
      toReview,
    };
  }));
}
