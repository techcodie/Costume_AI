/**
 * GET /v1/events — an authenticated Server-Sent Events stream (Update 5, 2c).
 *
 * The token is verified by the server's onRequest hook like any route; the
 * membership in `x-org-id` is checked here in one short transaction, which
 * commits before the stream opens, so no pooled connection is held for the
 * life of a stream. The stream forwards `org:<org>` and `user:<user>` events
 * as `event: <type>` / `data: <json>`, with a comment line every 25 s so
 * proxies keep it open.
 *
 * Without Redis configured it answers 204 No Content. A browser's EventSource
 * treats that as "no stream here" and closes without reconnecting or logging an
 * error, and the web hook polls every 30 s instead (apps/web/lib/use-events.ts).
 * It used to answer 503, which every page that listens showed as a failed
 * request, again on every reconnect.
 */
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';

import { isUuid } from '../app.js';
import type { EventBus } from '../events.js';
import { NoMembershipError, withOrgContext } from '../org-context.js';

export const HEARTBEAT_MS = 25_000;

export function registerEvents(app: FastifyInstance, sql: postgres.Sql, bus: EventBus | null): void {
  app.get('/v1/events', async (request, reply) => {
    const userId = request.userId;
    if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    const orgId = request.headers['x-org-id'];
    if (typeof orgId !== 'string' || !isUuid(orgId)) return reply.code(400).send({ error: 'x-org-id header must be a uuid' });
    if (bus === null) return reply.code(204).send();
    try {
      await withOrgContext(sql, userId, orgId, async () => undefined);
    } catch (error) {
      if (error instanceof NoMembershipError) return reply.code(403).send({ error: 'forbidden' });
      throw error;
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    const unsubscribe = await bus.subscribe([`org:${orgId}`, `user:${userId}`], (event) => {
      raw.write(`event: ${event.type.replace(/[\r\n]/g, '')}\ndata: ${JSON.stringify(event.payload ?? null)}\n\n`);
    });
    // Written only once subscribed: a client that has read this line misses nothing published after it.
    raw.write(': connected\n\n');
    const beat = setInterval(() => raw.write(': ping\n\n'), HEARTBEAT_MS);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(beat);
      void unsubscribe();
    };
    request.raw.on('close', close);
    raw.on('close', close);
    return reply;
  });
}
