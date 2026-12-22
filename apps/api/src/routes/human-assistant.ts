/**
 * THE HUMAN ASSISTANT'S SETTINGS (0243; the client's assistant v2, tab 08 "Human assistant", 22 December 2026).
 *
 *   GET /v1/human-assistant                → HumanAssistant
 *       For anyone: the chat corner reads her name, her lines, how she sounds and what she may do, for a visitor as
 *       for a member (routes/auth.ts lets it through without a session). Nothing in it is private.
 *   GET /v1/admin/cms/assistant/human      → HumanAssistant & { updatedAt }
 *   PUT /v1/admin/cms/assistant/human      {every field} → the same, saved
 *       His tab 08, under the CMS's Content permission like the assistant's other tabs, and under the Assistant
 *       section's routes for a team member (cms/assistant/…). The database checks every field and says what is wrong
 *       in a sentence (400); the save is in the audit log.
 *
 * These are not /v1/assistant/* routes: the assistant's own routes and tables are another piece of work's, and her
 * row is attached to each of its websites when the two meet.
 */
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import { cms, isReply } from './cms.js';

export interface HumanAssistant {
  name: string;
  greeting: string;
  quietLine: string;
  lang: 'en-IN' | 'en-GB' | 'en-US';
  /** '' is "Automatic (a clear, calm voice)"; else a browser voice's name. */
  voice: string;
  rate: number;
  pitch: number;
  pauseMs: number;
  patienceSeconds: number;
  mayOpen: boolean;
  mayReport: boolean;
  mayTeam: boolean;
  showText: boolean;
}

/** numeric(3,2) comes back from jsonb as a number already; read as one whatever the driver does with it. */
function shaped(v: Record<string, unknown>): Record<string, unknown> {
  return { ...v, rate: Number(v['rate']), pitch: Number(v['pitch']) };
}

export function registerHumanAssistant(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql): void {
  app.get('/v1/human-assistant', async (_request, reply) => {
    const [row] = await sql<{ v: Record<string, unknown> | null }[]>`select app.human_assistant() as v`;
    // 0243 writes the one row and its CHECK refuses a second; nothing removes it.
    if (row === undefined || row.v === null) throw new Error('impossible: the human assistant has no settings row');
    return reply.header('cache-control', 'no-store').send(shaped(row.v));
  });

  app.get('/v1/admin/cms/assistant/human', orgRoute(async ({ tx, request, reply }) => {
    const got = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: Record<string, unknown> }[]>`select app.cms_human_assistant() as v`;
      if (row === undefined) throw new Error('impossible: a select of one function returned no row');
      return row.v;
    });
    return isReply(got) ? got : shaped(got);
  }));

  app.put('/v1/admin/cms/assistant/human', orgRoute(async ({ tx, request, reply }) => {
    const body = typeof request.body === 'object' && request.body !== null && !Array.isArray(request.body) ? request.body : null;
    if (body === null) return reply.code(400).send({ error: 'Send every field of the human assistant.' });
    const got = await cms(tx, request, reply, async (sp) => {
      const [row] = await sp<{ v: Record<string, unknown> }[]>`select app.cms_human_assistant_save(${sp.json(body as postgres.JSONValue)}::jsonb) as v`;
      if (row === undefined) throw new Error('impossible: a select of one function returned no row');
      return row.v;
    });
    return isReply(got) ? got : shaped(got);
  }));
}
