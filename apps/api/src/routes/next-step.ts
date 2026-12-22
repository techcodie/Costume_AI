/**
 * THE NEXT STEP, COMPUTED FROM THE RECORD AND NEVER STORED (Update 5, Prompt
 * 15f; D56).
 *
 *   GET /v1/next-step/:kind/:id   → { step: { key, label, kind, id, parent, view, query } | null }
 *
 * Appendix J's journeys, read off the record as it is now:
 *
 *   production   no script                       → Upload a script
 *                a character not measured        → Measure <character>
 *   character    no measurements                 → Measure <character>
 *                measured, no costume            → Plan <character>'s costumes
 *   costume      no tailor request names it      → Send to a workshop
 *                a request delivered, not approved → Review the look
 *                approved, no actual cost        → Record what it cost
 *
 * "Send to a workshop" opens the new-request form with the costume's change
 * key, so the form starts with it chosen; "Record what it cost" opens the
 * costume's ledger in the Costume Workspace by the same key.
 *
 * A costume is named by a request through its change key, `c:<CUE>:<scene
 * key>` (apps/api/src/budget/costumes.ts), the same key the rails match on; a
 * costume with no scene key has no change key, so its next step is to send it.
 * When nothing is left, the answer is null and the page shows no bar — a bar
 * that always says something would be a claim about work that is not there.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { recordedSql } from '../body/measurement-columns.js';
import { UUID } from '../entities.js';

export interface NextStep {
  key: 'upload-script' | 'measure' | 'plan-costumes' | 'send-to-workshop' | 'review-look' | 'record-cost';
  label: string;
  /** The registry kind and identity the step opens, with a named page or query. */
  kind: 'production' | 'character' | 'costume' | 'script';
  id: string;
  parent: string | null;
  view: string | null;
  query: Record<string, string> | null;
  /** Where the step goes when it is not a record's page (Scene Studio's upload, a new request). */
  href: string | null;
}

async function forCharacter(tx: OrgTx, id: string): Promise<NextStep | null | undefined> {
  const [c] = await tx<{ id: string; name: string; measured: boolean; costumes: number }[]>`
    select c.id, c.canonical_name as name,
      exists (select 1 from character_measurements m where m.character_id = c.id and ${tx.unsafe(recordedSql('m'))}) as measured,
      (select count(*)::int from costumes co where co.character_id = c.id) as costumes
    from characters c where c.id = ${id}::uuid`;
  if (c === undefined) return undefined;
  if (!c.measured) {
    return { key: 'measure', label: `Measure ${c.name}`, kind: 'character', id: c.id, parent: null, view: 'measurements', query: null, href: null };
  }
  if (c.costumes === 0) {
    return { key: 'plan-costumes', label: `Plan ${c.name}’s costumes`, kind: 'character', id: c.id, parent: null, view: null, query: null, href: null };
  }
  return null;
}

async function forCostume(tx: OrgTx, id: string): Promise<NextStep | null | undefined> {
  const [co] = await tx<{ id: string; character_id: string; project_id: string; name: string; change_key: string | null; approved: boolean; delivered: boolean; requested: boolean; paid: boolean }[]>`
    with c as (
      select co.id, co.character_id, co.project_id, co.name,
        case when co.scene_key is null then null else 'c:' || ch.normalized || ':' || co.scene_key end as change_key
      from costumes co join characters ch on ch.id = co.character_id where co.id = ${id}::uuid)
    select c.*,
      coalesce((select r.kind = 'approved' from look_reviews lr join look_review_rounds r on r.review_id = lr.id
        where lr.costume_id = c.id order by r.created_at desc, r.id desc limit 1), false) as approved,
      exists (select 1 from tailor_requests t join tailor_request_items i on i.request_id = t.id
        where i.item_kind = 'costume' and i.change_key = c.change_key and t.status = 'done') as delivered,
      exists (select 1 from tailor_request_items i where i.item_kind = 'costume' and i.change_key = c.change_key) as requested,
      exists (select 1 from wardrobe_spend w where w.change_key = c.change_key and w.superseded_by is null and w.voided_reason is null) as paid
    from c`;
  if (co === undefined) return undefined;
  if (co.approved && !co.paid) {
    /* Appendix J, J.1 step 9: the invoice goes on the costume's own ledger, which
       is the Costume Workspace's detail for that change (SpendLedger), opened by
       the change key. Without one there is no ledger to open, so the Actuals tab. */
    const ledger = co.change_key === null ? '/budget/actuals' : `/costume?change=${encodeURIComponent(co.change_key)}`;
    return { key: 'record-cost', label: 'Record what it cost', kind: 'costume', id: co.id, parent: co.character_id, view: null, query: null, href: ledger };
  }
  if (co.delivered && !co.approved) {
    return { key: 'review-look', label: 'Review the look', kind: 'production', id: co.project_id, parent: null, view: 'looks', query: { character: co.character_id, look: co.id }, href: null };
  }
  if (!co.requested) {
    /* The new-request form starts with this costume chosen: its change key is
       the identity the form's costume chips carry (Appendix J, J.1 step 5). */
    const change = co.change_key === null ? '' : `&change=${encodeURIComponent(co.change_key)}`;
    return {
      key: 'send-to-workshop', label: 'Send to a workshop', kind: 'costume', id: co.id, parent: co.character_id, view: null, query: null,
      href: `/tailor-requests?new=1&character=${co.character_id}&costume=${co.id}${change}`,
    };
  }
  return null;
}

async function forProduction(tx: OrgTx, id: string): Promise<NextStep | null | undefined> {
  const [p] = await tx<{ id: string; scripts: number }[]>`
    select p.id, (select count(*)::int from scripts s where s.project_id = p.id) as scripts from projects p where p.id = ${id}::uuid`;
  if (p === undefined) return undefined;
  if (p.scripts === 0) {
    return { key: 'upload-script', label: 'Upload a script', kind: 'production', id: p.id, parent: null, view: null, query: null, href: '/scene' };
  }
  // The character to measure first is chosen by name, never by a list position.
  const [c] = await tx<{ id: string; name: string }[]>`
    select c.id, c.canonical_name as name from characters c
    where c.project_id = ${id}::uuid and not exists (select 1 from character_measurements m where m.character_id = c.id and ${tx.unsafe(recordedSql('m'))})
    order by lower(c.canonical_name), c.id limit 1`;
  if (c !== undefined) {
    return { key: 'measure', label: `Measure ${c.name}`, kind: 'character', id: c.id, parent: null, view: 'measurements', query: null, href: null };
  }
  return null;
}

export function registerNextStep(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/next-step/:kind/:id', orgRoute(async ({ tx, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'not found' });
    const run = kind === 'character' ? forCharacter : kind === 'costume' ? forCostume : kind === 'production' ? forProduction : null;
    if (run === null) return reply.code(400).send({ error: `no next step is computed for ${JSON.stringify(kind)}` });
    // Prompt 16a: an archived production is read-only, so nothing in it has a next step to take until it is restored.
    const [held] = await tx<{ archived: boolean }[]>`
      select exists (select 1 from projects p where p.archived_at is not null and p.id = (case ${kind}::text
        when 'production' then ${id}::uuid
        when 'character' then (select c.project_id from characters c where c.id = ${id}::uuid)
        else (select co.project_id from costumes co where co.id = ${id}::uuid) end)) as archived`;
    if (held?.archived === true) return reply.send({ step: null });
    const step = await run(tx, id);
    if (step === undefined) return reply.code(404).send({ error: 'not found' });
    return reply.send({ step });
  }));
}
