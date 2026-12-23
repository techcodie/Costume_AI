/**
 * THE HUMAN ASSISTANT'S SETTINGS (0243; the client's assistant v2, tab 08 "Human assistant", 22 December 2026).
 *
 *   GET /v1/human-assistant                → HumanAssistant
 *       For anyone: this app's chat corner reads her name, her lines, how she sounds and what she may do, for a
 *       visitor as for a member (routes/auth.ts lets it through without a session). Nothing in it is private.
 *   GET /v1/admin/cms/assistant/human?website=<id>      → HumanAssistant & { updatedAt }
 *   PUT /v1/admin/cms/assistant/human?website=<id>      {every field} → the same, saved
 *       His tab 08 for the website picked above the tabs (none: this app's own), under the CMS's Content permission
 *       like the assistant's other tabs, and under the Assistant section's routes for a team member
 *       (cms/assistant/…). The database checks every field and says what is wrong in a sentence (400); a website
 *       that is not there is 404; the save is in the audit log.
 *
 * One row per website (0243, as 0242's settings). Another website's corner reads its row through the public website
 * API, beside its published version (routes/assistant-sites.ts, `human`). These are not /v1/assistant/* routes,
 * whose shapes stay as they are.
 */
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import type { AssistantHumanSettings, AssistantHumanVoice } from '../assistant/contract.js';
import { NO_WEBSITE, websiteOf } from './assistant.js';
import { cms, isReply } from './cms.js';

/** Her settings, as the corner reads them: the contract's, so this app's corner and a website's read one shape. 0246
 *  adds which voice she speaks in on this website (`voiceSource`), which a save may leave out. */
export type HumanAssistant = AssistantHumanSettings & AssistantHumanVoice;

/** numeric(3,2) comes back from jsonb as a number already; read as one whatever the driver does with it. */
function shaped(v: Record<string, unknown>): Record<string, unknown> {
  return { ...v, rate: Number(v['rate']), pitch: Number(v['pitch']) };
}

/** One website's row as the corner reads it (null: this app's own). Every website has one, from 0243 on. */
export async function humanAssistantOf(sql: postgres.Sql, website: string | null): Promise<HumanAssistant> {
  const [row] = await sql<{ v: Record<string, unknown> | null }[]>`select app.human_assistant(${website}::uuid) as v`;
  if (row === undefined || row.v === null) throw new Error('impossible: app.human_assistant answered no row');
  return shaped(row.v) as unknown as HumanAssistant;
}

export function registerHumanAssistant(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql): void {
  app.get('/v1/human-assistant', async (_request, reply) =>
    reply.header('cache-control', 'no-store').send(await humanAssistantOf(sql, null)));

  app.get('/v1/admin/cms/assistant/human', orgRoute(async ({ tx, request, reply }) => {
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const got = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: Record<string, unknown> }[]>`select app.cms_human_assistant(${site.id}::uuid) as v`;
      if (row === undefined) throw new Error('impossible: a select of one function returned no row');
      return row.v;
    });
    return isReply(got) ? got : shaped(got);
  }));

  app.put('/v1/admin/cms/assistant/human', orgRoute(async ({ tx, request, reply }) => {
    const body = typeof request.body === 'object' && request.body !== null && !Array.isArray(request.body) ? request.body : null;
    if (body === null) return reply.code(400).send({ error: 'Send every field of the human assistant.' });
    const site = websiteOf(request);
    if (!site.ok) return reply.code(404).send({ error: NO_WEBSITE });
    const got = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: Record<string, unknown> }[]>`select app.cms_human_assistant_save(${site.id}::uuid, ${sp.json(body as postgres.JSONValue)}::jsonb) as v`;
      if (row === undefined) throw new Error('impossible: a select of one function returned no row');
      return row.v;
    });
    return isReply(got) ? got : shaped(got);
  }));
}
