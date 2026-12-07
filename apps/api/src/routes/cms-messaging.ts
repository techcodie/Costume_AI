/**
 * SIR'S MESSAGING PAGE AND EVERY "MESSAGE" BUTTON OF HIS (0166):
 *
 *   GET  /v1/admin/cms/messages             {history, templates}
 *   POST /v1/admin/cms/messages             {channels, to?: userId[], audience?, subject?, body, template?}
 *   POST /v1/admin/cms/messages/:id/retry   send a failed message again
 *   PUT  /v1/admin/cms/templates/:id        {text?, wa?, em?, sms?}
 *
 * A send writes one audit row (what was sent, to how many, on which
 * channels); each message is its own row in his History.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { channelsOf, sendCmsMessage, type Recipient } from '../cms/messages.js';
import { cms, isReply, str } from './cms.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function registerCmsMessaging(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/admin/cms/messages', orgRoute(async ({ tx, request, reply }) => {
    const v = await cms(tx, request, reply, async (sp) => {
      const [h] = await sp<{ v: unknown[] }[]>`select app.cms_messages_list() as v`;
      const [t] = await sp<{ v: unknown[] }[]>`select app.cms_templates() as v`;
      return { history: h?.v ?? [], templates: t?.v ?? [] };
    });
    return v;
  }));

  app.post('/v1/admin/cms/messages', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const channels = channelsOf(b['channels']);
    if (channels === null) return reply.code(400).send({ error: 'Pick WhatsApp, Email, SMS, or a mix of them.' });
    const body = typeof b['body'] === 'string' ? b['body'].trim() : '';
    if (body === '') return reply.code(400).send({ error: 'Write a message first' });
    if (body.length > 4000) return reply.code(400).send({ error: 'A message is 4,000 characters at most.' });
    const subject = str(b['subject'], 200);
    const template = str(b['template'], 80) ?? (b['audience'] !== undefined ? 'Broadcast' : 'Manual message');
    const ids = Array.isArray(b['to']) ? b['to'].filter((x): x is string => typeof x === 'string' && UUID.test(x)) : [];
    const audience = str(b['audience'], 60);
    if (ids.length === 0 && audience === null) return reply.code(400).send({ error: 'Say who the message is for.' });
    const done = await cms(tx, request, reply, async (sp) => {
      let userIds = ids;
      if (audience !== null) {
        const [a] = await sp<{ v: string[] }[]>`select app.cms_audience(${audience}) as v`;
        userIds = a?.v ?? [];
      }
      const [r] = await sp<{ v: Recipient[] }[]>`select app.cms_recipients(${userIds}::uuid[]) as v`;
      const to = r?.v ?? [];
      const sent = await sendCmsMessage(sp, membership, { channels, template, to, subject, body });
      const [admin] = await sp<{ id: string }[]>`select app.require_cms('Messaging') as id`;
      await sp`select app.cms_audit_send(${admin?.id ?? null}::uuid, ${template}, ${audience ?? `${to.length} people`}, ${channels.join(' + ')}, ${to.length})`;
      return { people: to.length, ...sent };
    });
    if (isReply(done)) return done;
    if (done.people === 0) return reply.code(400).send({ error: 'Nobody matches that audience.' });
    return reply.code(201).send(done);
  }));

  app.post('/v1/admin/cms/messages/:id/retry', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such message.' });
    const done = await cms(tx, request, reply, async (sp) => {
      const [m] = await sp<{ v: { channel: string; template: string; toUser: string | null; toLabel: string; subject: string | null; body: string } | null }[]>`
        select app.cms_message_for_retry(${id}::uuid) as v`;
      const msg = m?.v;
      if (msg == null) return null;
      const channels = channelsOf(msg.channel) ?? [];
      const [r] = msg.toUser === null ? [{ v: [] as Recipient[] }] : await sp<{ v: Recipient[] }[]>`select app.cms_recipients(${[msg.toUser]}::uuid[]) as v`;
      const to = r?.v ?? [];
      return sendCmsMessage(sp, membership, { channels, template: msg.template, to, subject: msg.subject, body: msg.body });
    });
    if (isReply(done)) return done;
    if (done === null) return reply.code(404).send({ error: 'There is no such message.' });
    return done;
  }));

  app.put('/v1/admin/cms/templates/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such template.' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const text = b['text'] === undefined ? null : str(b['text'], 1000);
    if (b['text'] !== undefined && text === null) return reply.code(400).send({ error: 'A template needs its text, 1,000 characters at most.' });
    const flag = (k: string): boolean | null => (typeof b[k] === 'boolean' ? (b[k] as boolean) : null);
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_template_set(${id}::uuid, ${text}, ${flag('wa')}, ${flag('em')}, ${flag('sms')})`);
    return isReply(done) ? done : { saved: true };
  }));
}
