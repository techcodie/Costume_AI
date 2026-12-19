/**
 * What `pnpm dev --no-compose` accepts as Redis or the mail server answering,
 * read from the first bytes each one sends back. Pure: tested in
 * apps/web/unit/dev-probes.test.ts against recorded replies.
 *
 * AN ACCEPTED TCP CONNECTION IS NOT AN ANSWER. On Docker Desktop a published
 * port is held by Docker's own forwarder, which accepts a connection for a
 * container whose server is not listening yet, or has died, and then closes
 * it. So each service is asked something only that service answers.
 */

/** Sent to Redis, which says nothing until it is asked. */
export const REDIS_PING = 'PING\r\n';

/**
 * Redis answers PING with `+PONG`. An error reply (`-NOAUTH …`, `-LOADING …`)
 * is Redis speaking too: the server is up, and what it wants next is the API's
 * business, not this check's. Nothing at all, or anything else, is not Redis.
 */
export function redisAnswered(reply: string): string | null {
  if (reply.startsWith('+PONG') || reply.startsWith('-')) return null;
  if (reply === '') return 'the connection closed without a reply (a forwarded port with no Redis behind it?)';
  return `replied ${JSON.stringify(reply.slice(0, 40))}, which is not Redis`;
}

/**
 * An SMTP server speaks first, and a server ready for mail greets with a 220
 * reply (RFC 5321, session initiation); a multi-line greeting starts `220-`.
 * A 554 greeting is a server refusing the session, which is not one the API
 * can send through.
 */
export function smtpAnswered(greeting: string): string | null {
  if (/^220[ -]/.test(greeting)) return null;
  if (greeting === '') return 'the connection closed without a greeting (a forwarded port with no mail server behind it?)';
  return `greeted with ${JSON.stringify(greeting.slice(0, 40))}, not the 220 a server ready for mail sends`;
}
