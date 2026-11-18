/**
 * Rate limiting for the login endpoint.
 *
 * ── NO LOCKOUT, DELIBERATELY ──
 *
 * Locking an account after N failures is the textbook answer and it is wrong
 * here. There is exactly ONE credential, so a lockout is a permanent denial of
 * service on the only account that exists, triggerable by anyone who can reach
 * the endpoint. The attacker's win condition becomes "type the wrong password
 * five times", which is easier than guessing it.
 *
 * So: slow every source down, cap the endpoint as a whole, and never refuse
 * permanently.
 *
 * ── THE PER-IP KEY IS THE HARD PART, AND IT FAILS BOTH WAYS ──
 *
 * Behind a reverse proxy — which is the plan for this deployment — every
 * request arrives from the proxy's address. Key on the socket and the whole
 * internet shares one bucket, so the first attacker throttles every real user
 * and then walks past the cap themselves by being the only one in it.
 *
 * Key on `x-forwarded-for` without checking who set it and it is worse: the
 * header is attacker-controlled, so a fresh value per request means a fresh
 * bucket per request and the per-IP limit is not a limit at all.
 *
 * Both failure modes are silent. So the trusted proxy is EXPLICITLY
 * CONFIGURED — `TRUSTED_PROXY_HOPS` — and when it is not configured this does
 * not guess. It falls back to the global cap alone, says so at boot, and
 * reports which mode it is in so the number in a report is the real one.
 */
import type { FastifyRequest } from 'fastify';

/** 5 free attempts, then the wait doubles. Capped so nothing is locked out. */
export const FREE_ATTEMPTS = 5;
export const BACKOFF_BASE_MS = 1_000;
export const BACKOFF_CEILING_MS = 15 * 60 * 1_000;
/** Attempts per minute across the endpoint, whoever is asking. */
export const GLOBAL_PER_MINUTE = 10;
/** A source is forgotten after this long idle, so a shared NAT recovers. */
export const IDLE_FORGET_MS = 60 * 60 * 1_000;

export type ThrottleMode = 'per-ip' | 'global-only';

export interface ThrottleConfig {
  /**
   * How many entries in `x-forwarded-for` were written by infrastructure we
   * trust, counted from the RIGHT.
   *
   * ── MEASURED, NOT REASONED ABOUT ──
   *
   * `0` was the original default for local development and it was WRONG, which
   * a measurement through the real stack showed and reading the code did not.
   * The web app proxies `/api/login` to this process, so with `0` the socket
   * address is always the Next.js server:
   *
   *     two different clients, through the web app, TRUSTED_PROXY_HOPS=0
   *       socket=127.0.0.1  xff=203.0.113.11  => BUCKET KEY=127.0.0.1
   *       socket=127.0.0.1  xff=203.0.113.22  => BUCKET KEY=127.0.0.1
   *
   * Every login on earth in one bucket: the per-IP limit silently becomes a
   * second global cap. **`0` is correct only if clients reach this API
   * directly, which they do not in any shape this product ships.**
   *
   * ── THE TOPOLOGIES, AND WHAT THE VALUE MUST BE ──
   *
   * Measured behaviour of the web tier: Next sets `x-forwarded-for` from the
   * socket when it is ABSENT and PRESERVES it when present — it does not
   * append. So the web app contributes at most one entry and never adds one to
   * a chain that already exists.
   *
   *   browser -> web -> api                       1   chain is [client]
   *   browser -> proxy -> web -> api              1   the proxy set [client];
   *                                                   the web app preserved it
   *   browser -> proxy -> proxy -> web -> api     2   [client, proxy1]
   *
   * A proxy in front of the web app is therefore **not** an extra hop to count,
   * because the web app does not append. Two CHAINED proxies are.
   *
   * ── WRONG IN EITHER DIRECTION, BOTH MEASURED ──
   *
   * TOO LOW collapses buckets and is silent:
   *     hops=0, distinct clients      => every key 127.0.0.1
   *
   * TOO HIGH walks LEFT into the part of the chain the CLIENT writes:
   *     hops=2, xff='1.2.3.4, 203.0.113.11'  => BUCKET KEY=1.2.3.4
   * so an attacker gets a fresh bucket per request by varying their own
   * prefix. Being too high is only safe while the chain is short — with a
   * one-entry chain it returns null and falls back to the cap.
   *
   * THE GLOBAL CAP IS THE FLOOR UNDER BOTH, and that was measured too: with
   * the per-IP key fully defeated by a varying forged prefix, 18 attempts
   * produced 7 × 401 then 11 × 429. A misconfiguration degrades the guarantee
   * to 14,400/day; it does not remove it.
   *
   * `undefined` — unknown. Do not guess: global cap only, said loudly at boot.
   */
  trustedProxyHops: number | undefined;
}

/**
 * Which client this request is from, or null when that cannot be established.
 *
 * NULL IS A REAL ANSWER and is not treated as "one anonymous bucket". A shared
 * bucket for everything unattributable is a bucket an attacker can fill to
 * lock out everybody else — the lockout this module exists to avoid, wearing a
 * different name.
 */
export function clientKey(
  request: FastifyRequest, config: ThrottleConfig,
): string | null {
  const hops = config.trustedProxyHops;
  if (hops === undefined) return null;
  if (hops === 0) return request.socket.remoteAddress ?? null;

  const raw = request.headers['x-forwarded-for'];
  const header = Array.isArray(raw) ? raw.join(',') : raw;
  if (typeof header !== 'string') return null;

  const chain = header.split(',').map((s) => s.trim()).filter((s) => s !== '');
  /*
   * COUNT FROM THE RIGHT. The rightmost entry was appended by the proxy
   * nearest to us; each hop to the left was appended by the one before it.
   * Everything further left than our trusted hops was supplied by the client
   * and means nothing. Counting from the LEFT is the classic version of this
   * bug — the left end is exactly the part an attacker writes.
   */
  const index = chain.length - hops;
  if (index < 0 || index >= chain.length) return null;
  return chain[index] ?? null;
}

interface Bucket {
  failures: number;
  nextAllowedAt: number;
  seenAt: number;
}

/**
 * IN-PROCESS, and that is a limitation rather than a design.
 *
 * It resets when the process restarts and it is not shared between replicas.
 * Redis is in `docker-compose.yml` and nothing in this codebase imports it;
 * wiring it up for this would be a dependency added quietly. Stated here so
 * the guarantee is not overclaimed: with N replicas the effective per-IP rate
 * is N times what the numbers below say.
 */
export class LoginThrottle {
  private readonly buckets = new Map<string, Bucket>();

  private globalWindowStart = 0;

  private globalCount = 0;

  /**
   * `globalPerMinute`: the cap across every source. GLOBAL_PER_MINUTE (10) was
   * set when there was ONE credential to guess; with accounts (Update 5,
   * Prompt 6) the server passes a platform-sized cap for the login and for the
   * account actions, so a launch day is not refused. The per-source backoff is
   * what stops guessing at any one account.
   */
  constructor(private readonly config: ThrottleConfig, private readonly globalPerMinute: number = GLOBAL_PER_MINUTE) {}

  get mode(): ThrottleMode {
    return this.config.trustedProxyHops === undefined ? 'global-only' : 'per-ip';
  }

  /**
   * May this attempt proceed? Returns the seconds to wait when it may not.
   *
   * The global cap is checked FIRST and deliberately: it is the one bound that
   * holds in both modes, so a misconfigured per-IP key can never remove it.
   */
  check(key: string | null, now: number): { ok: true } | { ok: false; retryAfterSeconds: number } {
    if (now - this.globalWindowStart >= 60_000) {
      this.globalWindowStart = now;
      this.globalCount = 0;
    }
    if (this.globalCount >= this.globalPerMinute) {
      const wait = Math.ceil((this.globalWindowStart + 60_000 - now) / 1000);
      return { ok: false, retryAfterSeconds: Math.max(1, wait) };
    }
    this.globalCount += 1;

    if (key === null) return { ok: true };

    const bucket = this.buckets.get(key);
    if (bucket !== undefined && now < bucket.nextAllowedAt) {
      return { ok: false, retryAfterSeconds: Math.ceil((bucket.nextAllowedAt - now) / 1000) };
    }
    return { ok: true };
  }

  /** A failed attempt. Compounds the wait for this source only. */
  fail(key: string | null, now: number): void {
    this.sweep(now);
    if (key === null) return;
    const bucket = this.buckets.get(key) ?? { failures: 0, nextAllowedAt: 0, seenAt: now };
    bucket.failures += 1;
    bucket.seenAt = now;
    if (bucket.failures > FREE_ATTEMPTS) {
      const over = bucket.failures - FREE_ATTEMPTS - 1;
      const wait = Math.min(BACKOFF_CEILING_MS, BACKOFF_BASE_MS * 2 ** over);
      bucket.nextAllowedAt = now + wait;
    }
    this.buckets.set(key, bucket);
  }

  /** A success clears the source. A correct password is not suspicious. */
  succeed(key: string | null, now: number): void {
    this.sweep(now);
    if (key !== null) this.buckets.delete(key);
  }

  private sweep(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.seenAt > IDLE_FORGET_MS) this.buckets.delete(key);
    }
  }
}

/**
 * Read the setting. Absent means absent — never a default of 0, because 0 is a
 * CLAIM ("nothing is in front of me") and defaulting to it behind a proxy
 * produces the one-bucket-for-the-internet failure silently.
 */
export function readTrustedProxyHops(
  env: NodeJS.ProcessEnv,
): { hops: number | undefined; invalid: boolean } {
  const raw = env['TRUSTED_PROXY_HOPS'];
  if (raw === undefined || raw.trim() === '') return { hops: undefined, invalid: false };
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 8) return { hops: undefined, invalid: true };
  return { hops: n, invalid: false };
}

export const THROTTLE_DEGRADED_MESSAGE =
  'TRUSTED_PROXY_HOPS is not set, so the login endpoint cannot identify a client.\n\n'
  + '  Per-IP backoff is DISABLED and only the global cap of '
  + `${GLOBAL_PER_MINUTE} attempts/minute applies.\n`
  + '  That is a real reduction: one attacker now consumes the whole endpoint budget.\n\n'
  + '  Set TRUSTED_PROXY_HOPS=0 if nothing sits in front of this process, or to the\n'
  + '  number of proxies that do. It is not defaulted, because guessing 0 behind a\n'
  + '  proxy silently puts every client in one bucket, and guessing 1 in front of\n'
  + '  none lets a caller pick its own bucket with a header.';
