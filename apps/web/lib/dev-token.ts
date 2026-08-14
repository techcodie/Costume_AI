/**
 * Minting the development token. Node runtime only — see lib/dev-login.ts for
 * why this is not in that file.
 */
import { createHmac } from 'node:crypto';

/** HS256, matching what the API verifies. */
export function mintDevToken(userId: string, secret: string): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const data = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: userId,
    // Short-lived even here. A dev token in a shell history should go stale.
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12,
  })}`;
  return `${data}.${createHmac('sha256', secret).update(data).digest('base64url')}`;
}
