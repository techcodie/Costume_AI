/**
 * HOW OFTEN ONE STUDIO MAY ASK FOR THE NATURAL VOICE (routes/speech.ts): `perMinute` requests in any sixty seconds.
 *
 * A sliding window of request times, per organisation. Every request counts, answered or not: this is a limit on
 * asking, not on spending — the month's AI budget is the limit on spending (ai-budget.ts), checked after this.
 *
 * IN-PROCESS, as the sign-in throttle is (auth/throttle.ts), and for the same reason: nothing in this codebase talks to
 * Redis yet. It resets when the process restarts and is not shared between processes, so with N processes a studio may
 * ask N times as often. The live site runs one.
 */
export class OrgRate {
  private readonly seen = new Map<string, number[]>();

  constructor(readonly perMinute: number, private readonly windowMs = 60_000) {}

  /** May this organisation ask now? Counts the request when it may; says how long to wait when it may not. */
  take(orgId: string, now: number): { ok: true } | { ok: false; retryAfterSeconds: number } {
    if (this.seen.size > 1_000) this.sweep(now);
    const recent = (this.seen.get(orgId) ?? []).filter((t) => now - t < this.windowMs);
    const [oldest] = recent;
    if (oldest !== undefined && recent.length >= this.perMinute) {
      this.seen.set(orgId, recent);
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000)) };
    }
    recent.push(now);
    this.seen.set(orgId, recent);
    return { ok: true };
  }

  /** Forgets organisations that have not asked within the window. */
  private sweep(now: number): void {
    for (const [org, times] of this.seen) if (times.every((t) => now - t >= this.windowMs)) this.seen.delete(org);
  }
}
