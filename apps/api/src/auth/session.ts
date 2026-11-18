/**
 * SESSIONS AND TOKENS — Update 5, Prompt 6.
 *
 * A sign-in makes a `sessions` row (30 days) and a 2-hour JWT naming it
 * (`sid`). The JWT is what every request carries; the session is what can be
 * revoked. The web keeps the refresh secret in an httpOnly cookie and trades
 * it for a fresh JWT. Secrets and tokens are 32 random bytes; only their
 * SHA-256 is ever stored.
 *
 * A REVOKED SESSION IS REFUSED WITHIN 60 SECONDS. Whether a `sid` is alive is
 * cached for 60 seconds per process, so a request does not cost a query; a
 * revocation through this process clears its entry at once.
 * ponytail: per-process cache; a second API process would need the shared one (Redis) to see a revocation sooner than 60 s.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';

/** Two hours: the JWT's life. The session behind it is what lasts (30 days) and what can be revoked. */
export const TOKEN_TTL_SECONDS = 2 * 60 * 60;
export const SESSION_CHECK_SECONDS = 60;

export const sha256hex = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex');

/** 32 random bytes as a URL-safe token, and the hash that is stored in its place. */
export function newSecret(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: sha256hex(token) };
}

export interface Claims { sub: string; sid?: string; persona?: string | null; role?: string }

export function mintToken(claims: Claims, secret: string, issuedAtSeconds: number): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body: Record<string, unknown> = { sub: claims.sub, iat: issuedAtSeconds, exp: issuedAtSeconds + TOKEN_TTL_SECONDS };
  if (claims.sid !== undefined) body['sid'] = claims.sid;
  if (claims.persona !== undefined && claims.persona !== null) body['persona'] = claims.persona;
  if (claims.role !== undefined) body['role'] = claims.role;
  const data = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(body)}`;
  return `${data}.${createHmac('sha256', secret).update(data).digest('base64url')}`;
}

/** A refresh token is `<session id>.<secret>`; null when it is not that shape. */
export function splitRefresh(raw: unknown): { sid: string; secretHash: string } | null {
  if (typeof raw !== 'string') return null;
  const m = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/.exec(raw);
  return m === null || m[1] === undefined || m[2] === undefined ? null : { sid: m[1], secretHash: sha256hex(m[2]) };
}

/** Whether a session is alive, remembered for SESSION_CHECK_SECONDS. */
export class SessionCache {
  private readonly seen = new Map<string, { alive: boolean; until: number }>();
  constructor(private readonly check: (sid: string) => Promise<boolean>, private readonly now: () => number = () => Date.now()) {}

  async alive(sid: string): Promise<boolean> {
    const at = this.now();
    const hit = this.seen.get(sid);
    if (hit !== undefined && hit.until > at) return hit.alive;
    const alive = await this.check(sid);
    this.seen.set(sid, { alive, until: at + SESSION_CHECK_SECONDS * 1000 });
    if (this.seen.size > 10_000) this.seen.delete(this.seen.keys().next().value as string);
    return alive;
  }

  forget(sid: string): void { this.seen.delete(sid); }
}
