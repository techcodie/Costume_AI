/**
 * SIR'S 7 DECEMBER SEND PROPOSAL — the proposal as a paged document (0182).
 *
 *   PATCH  /v1/projects/:id/proposal   {title?, templateKey?, body?, watermark?, signingChecks?}
 *                                      the edited document; a field left out is unchanged
 *   DELETE /v1/projects/:id/proposal   a draft that was never sent
 *   GET    /v1/proposals/list          every proposal in the studio, for his Drafts and Sent
 *
 * ── WHY ITS OWN ROUTE ──
 *
 * The records tab saves the proposal as a whole document (PUT …/records/
 * proposal: the note, the sections, the references, the timeline), and a field
 * it leaves out is cleared. The editor's fields live beside those and are
 * written only here, where a field left out is left alone. So neither screen
 * can put back an older copy of what the other one saved.
 *
 * ── A SENT DOCUMENT STAYS AS IT WAS SENT ──
 *
 * The house's link opens the printed proposal, and the printed proposal is
 * this document. Once its mail is queued — and after, when it is sent,
 * accepted or declined — the document, its title, template and watermark are
 * refused with that reason: changing them would change what the house reads
 * after it was sent. The signing checks are the designer's own and stay
 * open. The version kept at sending (proposal_versions) holds the document.
 *
 * ── DELETING ──
 *
 * Only a draft whose mail was never queued. Its note, timeline and picked
 * references go with it (they are the proposal's); the production's records
 * are not touched.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { pagesProblem } from '../proposal-body.js';
import { readProposal, settleProposalSend } from './production-records.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** His twelve templates (`TPL`), by key — the same list 0182's CHECK names. */
export const TEMPLATE_KEYS = ['film', 'ott', 'ad', 'bridal', 'period', 'rental', 'tailor', 'mood', 'budget', 'merch', 'fit', 'intro'] as const;
/** His watermark choices besides None. */
export const WATERMARKS = ['DRAFT', 'CONFIDENTIAL', 'FOR REVIEW'] as const;
/** His "Before you sign" items (`CK2`), by key. */
export const SIGNING_CHECKS = ['parties', 'authority', 'gstin', 'inventory', 'fittings', 'deposit'] as const;

type Patch = {
  title?: string | null;
  templateKey?: string | null;
  body?: string[] | null;
  watermark?: string | null;
  signingChecks?: string[];
};

/** The body read into the fields to write, or the sentence saying why not. */
function readPatch(raw: unknown): Patch | string {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return 'send the fields to save';
  const b = raw as Record<string, unknown>;
  const out: Patch = {};
  if ('title' in b) {
    if (b['title'] === null) out.title = null;
    else if (typeof b['title'] !== 'string') return 'title must be text';
    else {
      const t = b['title'].trim();
      if (t.length > 200) return 'title may be at most 200 characters';
      out.title = t === '' ? null : t;
    }
  }
  if ('templateKey' in b) {
    const k = b['templateKey'];
    if (k !== null && (typeof k !== 'string' || !(TEMPLATE_KEYS as readonly string[]).includes(k))) return `templateKey must be one of ${TEMPLATE_KEYS.join(', ')}`;
    out.templateKey = k;
  }
  if ('body' in b) {
    if (b['body'] === null) out.body = null;
    else {
      const why = pagesProblem(b['body']);
      if (why !== null) return why;
      out.body = b['body'] as string[];
    }
  }
  if ('watermark' in b) {
    const w = b['watermark'];
    if (w !== null && (typeof w !== 'string' || !(WATERMARKS as readonly string[]).includes(w))) return `watermark must be one of ${WATERMARKS.join(', ')}, or none`;
    out.watermark = w;
  }
  if ('signingChecks' in b) {
    const c = b['signingChecks'];
    if (!Array.isArray(c) || c.some((x) => typeof x !== 'string' || !(SIGNING_CHECKS as readonly string[]).includes(x))) {
      return `signingChecks may name only ${SIGNING_CHECKS.join(', ')}`;
    }
    out.signingChecks = [...new Set(c as string[])];
  }
  if (Object.keys(out).length === 0) return 'nothing to save: send title, templateKey, body, watermark or signingChecks';
  return out;
}

const day = (d: Date): string => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export function registerProposalEditor(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.patch('/v1/projects/:id/proposal', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    const [project] = UUID.test(id) ? await tx<{ id: string }[]>`select id from projects where id = ${id}::uuid` : [];
    if (project === undefined) return reply.code(404).send({ error: 'production not found' });
    const patch = readPatch(request.body);
    if (typeof patch === 'string') return reply.code(400).send({ error: patch });

    await settleProposalSend(tx, id);
    const [existing] = await tx<{ id: string; status: string; sent_at: Date | null; send_mail_id: string | null }[]>`
      select id, status, sent_at, send_mail_id from proposals where project_id = ${id}::uuid`;
    const touchesDocument = patch.title !== undefined || patch.templateKey !== undefined || patch.body !== undefined || patch.watermark !== undefined;
    if (existing !== undefined && touchesDocument) {
      if (existing.status !== 'draft') {
        const when = existing.sent_at === null ? '' : ` on ${day(existing.sent_at)}`;
        return reply.code(409).send({ error: `This proposal was sent${when}; its document stays as it was sent.` });
      }
      if (existing.send_mail_id !== null) return reply.code(409).send({ error: 'This proposal is being sent; its document stays as it is being sent.' });
    }

    const [row] = existing !== undefined ? [existing] : await tx<{ id: string }[]>`
      insert into proposals (org_id, project_id, status, created_by) values (${membership.orgId}, ${id}::uuid, 'draft', ${membership.userId}) returning id`;
    const pid = row?.id ?? '';
    if (patch.title !== undefined) await tx`update proposals set title = ${patch.title}, updated_at = now() where id = ${pid}::uuid`;
    if (patch.templateKey !== undefined) await tx`update proposals set template_key = ${patch.templateKey}, updated_at = now() where id = ${pid}::uuid`;
    if (patch.watermark !== undefined) await tx`update proposals set watermark = ${patch.watermark}, updated_at = now() where id = ${pid}::uuid`;
    if (patch.signingChecks !== undefined) await tx`update proposals set signing_checks = ${patch.signingChecks}, updated_at = now() where id = ${pid}::uuid`;
    if (patch.body === null) {
      await tx`update proposals set body_pages = null, body_saved_at = null, updated_at = now() where id = ${pid}::uuid`;
    } else if (patch.body !== undefined) {
      const pages = JSON.stringify(patch.body);
      // Saved again unchanged keeps its time: "saved" means the words last changed.
      await tx`update proposals set
          body_saved_at = case when body_pages is distinct from ${pages}::text::jsonb then now() else coalesce(body_saved_at, now()) end,
          body_pages = ${pages}::text::jsonb, updated_at = now()
        where id = ${pid}::uuid`;
    }
    return { proposal: await readProposal(tx, id) };
  }));

  app.delete('/v1/projects/:id/proposal', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    const [project] = UUID.test(id) ? await tx<{ id: string }[]>`select id from projects where id = ${id}::uuid` : [];
    if (project === undefined) return reply.code(404).send({ error: 'production not found' });
    await settleProposalSend(tx, id);
    const [p] = await tx<{ id: string; status: string; send_mail_id: string | null }[]>`select id, status, send_mail_id from proposals where project_id = ${id}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'This production has no proposal.' });
    if (p.status !== 'draft' || p.send_mail_id !== null) return reply.code(409).send({ error: 'A proposal that was sent is kept: only a draft can be deleted.' });
    await tx`delete from proposals where id = ${p.id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  app.get('/v1/proposals/list', orgRoute(async ({ tx }) => {
    // A mail sent since the last read makes its proposal sent; settle those first, as a read of the proposal does.
    const queued = await tx<{ project_id: string }[]>`select project_id from proposals where status = 'draft' and send_mail_id is not null`;
    for (const q of queued) await settleProposalSend(tx, q.project_id);
    const rows = await tx<{
      project_id: string; project_title: string; house_name: string | null; status: string; sent_at: Date | null; decided_at: Date | null;
      viewed_at: Date | null; updated_at: Date; title: string | null; template_key: string | null; pages: number | null;
      body_saved_at: Date | null; sending: boolean; download_count: number;
    }[]>`
      select p.id as project_id, p.title as project_title, coalesce(sh.name, h.name) as house_name,
             pr.status, pr.sent_at, pr.decided_at, pr.viewed_at, pr.updated_at, pr.title, pr.template_key,
             case when jsonb_typeof(pr.body_pages) = 'array' then jsonb_array_length(pr.body_pages) end as pages,
             pr.body_saved_at, (pr.send_mail_id is not null) as sending, pr.download_count
      from proposals pr
      join projects p on p.id = pr.project_id
      left join production_houses h on h.id = p.production_house_id
      left join production_houses sh on sh.id = pr.sent_to_house_id
      where p.archived_at is null
      order by pr.updated_at desc, pr.id`;
    const iso = (d: Date | null): string | null => (d === null ? null : new Date(d).toISOString());
    return {
      proposals: rows.map((r) => ({
        projectId: r.project_id,
        projectTitle: r.project_title,
        houseName: r.house_name,
        status: r.status,
        sending: r.sending,
        sentAt: iso(r.sent_at),
        decidedAt: iso(r.decided_at),
        viewedAt: iso(r.viewed_at),
        updatedAt: new Date(r.updated_at).toISOString(),
        title: r.title,
        templateKey: r.template_key,
        pages: r.pages,
        bodySavedAt: iso(r.body_saved_at),
        // 0200: how many times the house saved or printed it.
        downloads: r.download_count,
      })),
    };
  }));
}
