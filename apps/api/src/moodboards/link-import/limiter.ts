/**
 * PER-ORG IMPORT LIMIT: 20 in any 10 minutes, and one at a time.
 *
 * ponytail: in memory, per API process. Two API processes give an org twice
 * the allowance; move it to Postgres (or Redis, once anything uses it) when
 * the API runs more than one process.
 */
export const IMPORT_WINDOW_MS = 10 * 60 * 1000;
export const IMPORTS_PER_WINDOW = 20;

export type StartResult = { ok: true; release: () => void } | { ok: false; retryAfterSeconds: number };

export class ImportLimiter {
  private readonly started = new Map<string, number[]>();
  private readonly running = new Set<string>();

  constructor(private readonly now: () => number = Date.now) {}

  tryStart(orgId: string): StartResult {
    const now = this.now();
    if (this.running.has(orgId)) return { ok: false, retryAfterSeconds: 5 };
    const recent = (this.started.get(orgId) ?? []).filter((t) => now - t < IMPORT_WINDOW_MS);
    if (recent.length >= IMPORTS_PER_WINDOW) {
      const oldest = recent[0] ?? now;
      this.started.set(orgId, recent);
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + IMPORT_WINDOW_MS - now) / 1000)) };
    }
    recent.push(now);
    this.started.set(orgId, recent);
    this.running.add(orgId);
    let released = false;
    return {
      ok: true,
      release: () => {
        if (released) return;
        released = true;
        this.running.delete(orgId);
      },
    };
  }
}
