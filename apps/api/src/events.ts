/**
 * LIVE EVENTS — Update 5, Prompt 2c.
 *
 * A change somebody else should see at once is published to a Redis channel,
 * `org:<id>` for everyone in an organisation or `user:<id>` for one person,
 * and every `GET /v1/events` stream subscribed to that channel forwards it.
 * Redis is already in the stack (docker-compose). Events carry a type and a
 * small payload — ids and labels, never a record's private content beyond
 * what the receiver's own reads would return.
 *
 * Publishing is best effort and AFTER commit: an event says "go and read",
 * never "this is the data". A missed event costs a refresh; the page's 30 s
 * poll (lib/use-events.ts) catches it anyway.
 */
import { Redis } from 'ioredis';

export type EventTarget = { org: string } | { user: string };
export interface LiveEvent { type: string; payload: unknown }

export function channelOf(target: EventTarget): string {
  return 'org' in target ? `org:${target.org}` : `user:${target.user}`;
}

export interface EventBus {
  publish(target: EventTarget, type: string, payload: unknown): Promise<void>;
  /** Subscribe to channels; the returned function unsubscribes. */
  subscribe(channels: string[], onEvent: (event: LiveEvent) => void): Promise<() => Promise<void>>;
  close(): Promise<void>;
}

export function createEventBus(redisUrl: string): EventBus {
  const pub = new Redis(redisUrl, { lazyConnect: false, maxRetriesPerRequest: 2 });
  const subscribers = new Set<Redis>();
  return {
    async publish(target, type, payload) {
      await pub.publish(channelOf(target), JSON.stringify({ type, payload }));
    },
    async subscribe(channels, onEvent) {
      // One connection per stream: a subscribed Redis connection can do nothing else.
      const sub = new Redis(redisUrl, { maxRetriesPerRequest: 2 });
      subscribers.add(sub);
      sub.on('message', (_channel: string, message: string) => {
        try {
          const parsed = JSON.parse(message) as LiveEvent;
          if (typeof parsed.type === 'string') onEvent(parsed);
        } catch { /* a malformed message is dropped; it came from no publisher here */ }
      });
      await sub.subscribe(...channels);
      return async () => {
        subscribers.delete(sub);
        await sub.quit().catch(() => sub.disconnect());
      };
    },
    async close() {
      for (const s of subscribers) s.disconnect();
      subscribers.clear();
      await pub.quit().catch(() => pub.disconnect());
    },
  };
}
