/**
 * `pnpm dev --no-compose` CHECKS THE SERVICES ANSWER (scripts/dev-probes.mts).
 *
 * An accepted TCP connection is not an answer. On Docker Desktop a published
 * port is held by Docker's forwarder, which accepts a connection for a
 * container whose server is not listening yet, or has died, and then closes
 * it. So Redis is asked PING and the mail server's greeting is read, and only
 * a reply that service would give counts.
 *
 * The replies below are written in the shape each protocol sends, not captured
 * from a server: Docker was off-limits when this was written.
 */
import { describe, expect, it } from 'vitest';

import { REDIS_PING, redisAnswered, smtpAnswered } from '../../../scripts/dev-probes.mjs';

describe('Redis, asked PING', () => {
  it('asks in the protocol Redis reads', () => {
    expect(REDIS_PING).toBe('PING\r\n');
  });

  it('answers with +PONG, or with an error reply, which is still Redis speaking', () => {
    expect(redisAnswered('+PONG\r\n')).toBeNull();
    expect(redisAnswered('-NOAUTH Authentication required.\r\n')).toBeNull();
  });

  it('is not answering when the connection closes without a word', () => {
    expect(redisAnswered('')).toMatch(/closed without a reply/);
  });

  it('is not answering when something else holds the port', () => {
    expect(redisAnswered('HTTP/1.1 400 Bad Request\r\n')).toMatch(/not Redis/);
    expect(redisAnswered('220 mailpit ESMTP Service ready\r\n')).toMatch(/not Redis/);
  });
});

describe('the mail server, greeting first', () => {
  it('answers with a 220 greeting, on one line or several', () => {
    expect(smtpAnswered('220 mailpit ESMTP Service ready\r\n')).toBeNull();
    expect(smtpAnswered('220-mail.example.test ESMTP\r\n220 ready\r\n')).toBeNull();
  });

  it('is not answering when the connection closes without a greeting', () => {
    expect(smtpAnswered('')).toMatch(/closed without a greeting/);
  });

  it('is not answering when something else holds the port, or refuses the session', () => {
    expect(smtpAnswered('+PONG\r\n')).toMatch(/not the 220/);
    expect(smtpAnswered('554 no service\r\n')).toMatch(/not the 220/);
  });
});
