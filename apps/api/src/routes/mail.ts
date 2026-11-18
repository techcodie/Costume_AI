/**
 * GET /v1/mail/:id/status — where a mail is, in the words a screen shows
 * (Update 5, Prompt 2b). "Sent" only once the SMTP server accepted it.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { mailLabel, type MailStatus } from '../mail/outbox.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function registerMail(app: FastifyInstance, orgRoute: OrgRouteWrapper, configured: boolean): void {
  app.get('/v1/mail/:id/status', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'mail not found' });
    const [row] = await tx<{ status: MailStatus['status']; sent_at: Date | null; last_error: string | null }[]>`
      select status, sent_at, last_error from mail_outbox where id = ${id}::uuid`;
    if (row === undefined) return reply.code(404).send({ error: 'mail not found' });
    const status: MailStatus = {
      id, status: row.status, label: mailLabel(row.status, row.last_error, configured),
      sentAt: row.sent_at === null ? null : new Date(row.sent_at).toISOString(), lastError: row.last_error,
    };
    return status;
  }));
}
