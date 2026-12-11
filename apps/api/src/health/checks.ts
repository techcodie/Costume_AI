/**
 * HEALTH, WATCHED — Update 5, Prompt 16f (D59).
 *
 * Every 5 minutes one row per check goes into `health_checks` through
 * `app.health_record`, which also opens an incident after two consecutive
 * failures, closes it on one success, and mails the platform admins once each
 * way through the outbox — at most once per check in 30 minutes (0133).
 *
 *   database      `select 1`                                   no answer
 *   redis         PING                                         no answer
 *   storage       HEAD a sentinel object (put once if absent)  no answer
 *   smtp          nodemailer's transporter.verify()            refused
 *   anthropic     GET /v1/models?limit=1, authenticated         refused or unreachable
 *   openai        GET /v1/models, authenticated                refused or unreachable
 *   llm_compat    GET ${LLM_BASE_URL}/models, authenticated     refused or unreachable
 *                 (the OpenAI-compatible text service, LLM_PROVIDER=compat)
 *   razorpay      GET /v1/plans?count=1                        refused or unreachable
 *   mail_outbox   queued over 10 minutes, or failed in 24 h    either
 *   jobs          a transcription running over an hour         any
 *   backups       the newest finished backup_runs row          older than 26 hours, or failed
 *
 * NEVER A PAID CALL: the providers are asked only for their model or plan
 * lists (documentation read 23 Nov 2026 — see the build log).
 *
 * NOT SET UP IS A THIRD STATE, NOT A FAILURE. A service with no credentials
 * (no key, no SMTP host, no Razorpay account, no Redis URL) reports
 * `not_set_up`: it opens no incident and mails nobody, so a development
 * stack, or a launch before Appendix F is filled in, is not an alarm. Backups
 * read `not_set_up` until the first one has run (Prompt 19 writes them).
 *
 * A detail never carries a key: provider errors are reduced to their status.
 */
import nodemailer from 'nodemailer';
import type postgres from 'postgres';
import { Redis } from 'ioredis';

import type { Presence } from '../admin/connections.js';
import type { MailConfig } from '../mail/config.js';
import type { RazorpayConfig } from '../billing/razorpay.js';
import type { Storage } from '../storage.js';

// 0194 added llm_compat to the CHECK on health_checks and health_incidents; the two lists move together.
export const CHECK_KEYS = ['database', 'redis', 'storage', 'smtp', 'anthropic', 'openai', 'llm_compat', 'razorpay', 'mail_outbox', 'jobs', 'backups'] as const;
export type CheckKey = (typeof CHECK_KEYS)[number];
export type CheckState = 'ok' | 'failing' | 'not_set_up';
export interface CheckResult { key: CheckKey; state: CheckState; latencyMs: number | null; detail: string | null }

export const SENTINEL_KEY = 'health/sentinel.txt';
/** Anthropic's models list asks for a version header; this is the one its documentation's example sent on 23 Nov 2026. */
export const ANTHROPIC_VERSION = '2026-10-21';
const TIMEOUT_MS = 10_000;

export interface HealthConfig {
  sql: postgres.Sql;
  storage: Storage;
  presence: Presence;
  redisUrl: string | null;
  mail: MailConfig | null;
  razorpay: RazorpayConfig | null;
  /** By name only: whether a key is set is `presence`'s; the value is read here to authenticate, and never logged or stored. */
  env: Record<string, string | undefined>;
  /** Tests point the providers at a stand-in. */
  endpoints?: { anthropic?: string; openai?: string } | undefined;
  fetchImpl?: typeof fetch;
}

async function timed<T>(run: () => Promise<T>): Promise<{ value: T; ms: number }> {
  const started = performance.now();
  const value = await Promise.race([
    run(),
    new Promise<never>((_, reject) => { setTimeout(() => reject(new Error(`no answer within ${TIMEOUT_MS / 1000} s`)), TIMEOUT_MS).unref(); }),
  ]);
  return { value, ms: Math.round(performance.now() - started) };
}

const short = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, ' ').slice(0, 300);

async function httpCheck(key: CheckKey, url: string, headers: Record<string, string>, f: typeof fetch): Promise<CheckResult> {
  try {
    const { value: res, ms } = await timed(() => f(url, { headers }));
    if (res.ok) return { key, state: 'ok', latencyMs: ms, detail: null };
    return { key, state: 'failing', latencyMs: ms, detail: `refused: HTTP ${res.status}` };
  } catch (error) {
    return { key, state: 'failing', latencyMs: null, detail: `unreachable: ${short(error)}` };
  }
}

export async function runChecks(c: HealthConfig, at: Date): Promise<CheckResult[]> {
  const f = c.fetchImpl ?? fetch;
  const out: CheckResult[] = [];

  try {
    const { ms } = await timed(() => c.sql`select 1`);
    out.push({ key: 'database', state: 'ok', latencyMs: ms, detail: null });
  } catch (error) {
    out.push({ key: 'database', state: 'failing', latencyMs: null, detail: short(error) });
  }

  if (c.redisUrl === null || c.redisUrl === '') {
    out.push({ key: 'redis', state: 'not_set_up', latencyMs: null, detail: 'REDIS_URL is not set.' });
  } else {
    const redis = new Redis(c.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 0, enableOfflineQueue: false, connectTimeout: 3000, retryStrategy: () => null });
    redis.on('error', () => {});
    try {
      const { value, ms } = await timed(async () => { await redis.connect(); return redis.ping(); });
      out.push(value === 'PONG' ? { key: 'redis', state: 'ok', latencyMs: ms, detail: null } : { key: 'redis', state: 'failing', latencyMs: ms, detail: `answered ${String(value).slice(0, 40)}` });
    } catch (error) {
      out.push({ key: 'redis', state: 'failing', latencyMs: null, detail: short(error) });
    } finally {
      redis.disconnect();
    }
  }

  try {
    const { value, ms } = await timed(async () => {
      const head = await c.storage.head(SENTINEL_KEY);
      if (head !== null) return true;
      await c.storage.put(SENTINEL_KEY, new TextEncoder().encode('ok'), 'text/plain');
      return (await c.storage.head(SENTINEL_KEY)) !== null;
    });
    out.push(value ? { key: 'storage', state: 'ok', latencyMs: ms, detail: null } : { key: 'storage', state: 'failing', latencyMs: ms, detail: 'the sentinel object is not there' });
  } catch (error) {
    out.push({ key: 'storage', state: 'failing', latencyMs: null, detail: short(error) });
  }

  if (c.mail === null) {
    out.push({ key: 'smtp', state: 'not_set_up', latencyMs: null, detail: 'SMTP is not set up.' });
  } else {
    const t = nodemailer.createTransport({
      host: c.mail.host, port: c.mail.port, secure: c.mail.port === 465,
      ...(c.mail.user === undefined ? {} : { auth: { user: c.mail.user, pass: c.mail.pass ?? '' } }),
    });
    try {
      const { ms } = await timed(() => t.verify());
      out.push({ key: 'smtp', state: 'ok', latencyMs: ms, detail: null });
    } catch (error) {
      out.push({ key: 'smtp', state: 'failing', latencyMs: null, detail: `refused: ${short(error)}` });
    } finally {
      t.close();
    }
  }

  const anthropicKey = (c.env['ANTHROPIC_API_KEY'] ?? '').trim();
  out.push(!c.presence.anthropic || anthropicKey === ''
    ? { key: 'anthropic', state: 'not_set_up', latencyMs: null, detail: 'ANTHROPIC_API_KEY is not set.' }
    : await httpCheck('anthropic', `${c.endpoints?.anthropic ?? 'https://api.anthropic.com'}/v1/models?limit=1`,
      { 'x-api-key': anthropicKey, 'anthropic-version': ANTHROPIC_VERSION }, f));

  const openaiKey = (c.env['OPENAI_API_KEY'] ?? '').trim();
  out.push(!c.presence.openai || openaiKey === ''
    ? { key: 'openai', state: 'not_set_up', latencyMs: null, detail: 'OPENAI_API_KEY is not set.' }
    : await httpCheck('openai', `${c.endpoints?.openai ?? 'https://api.openai.com'}/v1/models`, { authorization: `Bearer ${openaiKey}` }, f));

  /*
   * THE COMPATIBLE TEXT SERVICE: its model list, as every one of Groq, Gemini's
   * OpenAI endpoint, OpenRouter and xAI documents at `<base>/models`. Not set
   * up until all three of its variables are, and the detail names the missing
   * ones by name. The detail never carries the key.
   */
  const compatBase = (c.env['LLM_BASE_URL'] ?? '').trim().replace(/\/+$/, '');
  const compatKey = (c.env['LLM_API_KEY'] ?? '').trim();
  const compatMissing = ['LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY'].filter((n) => (c.env[n] ?? '').trim() === '');
  out.push(!c.presence.compat || compatMissing.length > 0
    ? { key: 'llm_compat', state: 'not_set_up', latencyMs: null, detail: compatMissing.length === 0 ? 'The OpenAI-compatible text service is not set up.' : `${compatMissing.join(', ')} ${compatMissing.length === 1 ? 'is' : 'are'} not set.` }
    : await httpCheck('llm_compat', `${compatBase}/models`, { authorization: `Bearer ${compatKey}` }, f));

  out.push(c.razorpay === null
    ? { key: 'razorpay', state: 'not_set_up', latencyMs: null, detail: 'Razorpay is not set up.' }
    : await httpCheck('razorpay', `${c.razorpay.apiBase}/v1/plans?count=1`,
      { authorization: `Basic ${Buffer.from(`${c.razorpay.keyId}:${c.razorpay.keySecret}`).toString('base64')}` }, f));

  if (c.mail === null) {
    out.push({ key: 'mail_outbox', state: 'not_set_up', latencyMs: null, detail: 'Mail is not set up, so nothing is sent.' });
  } else {
    try {
      const [row] = await c.sql<{ queued_stale: string; failed_recent: string }[]>`select * from app.health_mail_outbox(${at}::timestamptz)`;
      const stale = Number(row?.queued_stale ?? 0);
      const failed = Number(row?.failed_recent ?? 0);
      out.push(stale === 0 && failed === 0
        ? { key: 'mail_outbox', state: 'ok', latencyMs: null, detail: null }
        : { key: 'mail_outbox', state: 'failing', latencyMs: null, detail: `${stale} queued for more than 10 minutes; ${failed} failed in the last 24 hours` });
    } catch (error) {
      out.push({ key: 'mail_outbox', state: 'failing', latencyMs: null, detail: short(error) });
    }
  }

  try {
    const [row] = await c.sql<{ n: string }[]>`select app.health_jobs(${at}::timestamptz)::text as n`;
    const n = Number(row?.n ?? 0);
    out.push(n === 0
      ? { key: 'jobs', state: 'ok', latencyMs: null, detail: 'No transcription has run for more than an hour. (Pictures are drawn within their request, so none can be left running.)' }
      : { key: 'jobs', state: 'failing', latencyMs: null, detail: `${n} ${n === 1 ? 'transcription has' : 'transcriptions have'} been running for more than an hour` });
  } catch (error) {
    out.push({ key: 'jobs', state: 'failing', latencyMs: null, detail: short(error) });
  }

  try {
    const [row] = await c.sql<{ started_at: Date | null; ok: boolean | null; detail: string | null }[]>`select started_at, ok, detail from app.health_latest_backup()`;
    if (row === undefined || row.started_at === null) {
      out.push({ key: 'backups', state: 'not_set_up', latencyMs: null, detail: 'No backup has run yet.' });
    } else if (row.ok === false) {
      out.push({ key: 'backups', state: 'failing', latencyMs: null, detail: `The newest backup failed: ${row.detail ?? 'no detail'}`.slice(0, 500) });
    } else if (row.started_at.getTime() < at.getTime() - 26 * 3_600_000) {
      out.push({ key: 'backups', state: 'failing', latencyMs: null, detail: 'The newest backup is more than 26 hours old.' });
    } else {
      out.push({ key: 'backups', state: 'ok', latencyMs: null, detail: null });
    }
  } catch (error) {
    out.push({ key: 'backups', state: 'failing', latencyMs: null, detail: short(error) });
  }

  return out;
}

export interface HealthRunner {
  /** One run: every check, recorded; returns what each did to its incident. */
  runOnce(at?: Date): Promise<{ key: CheckKey; state: CheckState; incident: string | null; mailed: number }[]>;
  stop(): Promise<void>;
}

export function createHealthRunner(c: HealthConfig & { now?: () => Date; intervalMs?: number | undefined; log?: (line: string) => void }): HealthRunner {
  const log = c.log ?? ((line: string) => process.stderr.write(`${line}\n`));
  let inFlight: Promise<{ key: CheckKey; state: CheckState; incident: string | null; mailed: number }[]> | null = null;

  async function once(at: Date): Promise<{ key: CheckKey; state: CheckState; incident: string | null; mailed: number }[]> {
    // One process runs the checks at a time, across every API process (a session advisory lock).
    const reserved = await c.sql.reserve();
    try {
      const [lock] = await reserved<{ ok: boolean }[]>`select pg_try_advisory_lock(16016) as ok`;
      if (lock?.ok !== true) return [];
      try {
        const results = await runChecks(c, at);
        const out: { key: CheckKey; state: CheckState; incident: string | null; mailed: number }[] = [];
        for (const r of results) {
          const [row] = await c.sql<{ incident: string | null; mailed: number }[]>`
            select * from app.health_record(${r.key}, ${r.state}, ${r.latencyMs}, ${r.detail}, ${at}::timestamptz)`;
          out.push({ key: r.key, state: r.state, incident: row?.incident ?? null, mailed: row?.mailed ?? 0 });
        }
        return out;
      } finally {
        await reserved`select pg_advisory_unlock(16016)`;
      }
    } finally {
      reserved.release();
    }
  }

  const runOnce = (at?: Date) => {
    if (inFlight !== null) return inFlight;
    inFlight = once(at ?? (c.now ?? (() => new Date()))()).finally(() => { inFlight = null; });
    return inFlight;
  };

  const timer = c.intervalMs === undefined ? null : setInterval(() => {
    runOnce().catch((error: unknown) => log(`health checks: ${short(error)}`));
  }, c.intervalMs);
  timer?.unref();

  return {
    runOnce,
    async stop() {
      if (timer !== null) clearInterval(timer);
      if (inFlight !== null) await inFlight.catch(() => undefined);
    },
  };
}

/** GET /healthz (Prompt 19's monitor): the checks' latest rows plus a live database ping. States only. */
export async function healthz(sql: postgres.Sql): Promise<{ status: number; body: Record<string, unknown> }> {
  let database = false;
  try { await sql`select 1`; database = true; } catch { database = false; }
  let latest: { check_key: string; state: string; checked_at: Date }[] = [];
  try { latest = await sql<{ check_key: string; state: string; checked_at: Date }[]>`select check_key, state, checked_at from app.health_latest()`; } catch { latest = []; }
  const failing = latest.filter((r) => r.state === 'failing').map((r) => r.check_key);
  const ok = database && failing.length === 0;
  return {
    status: ok ? 200 : 503,
    body: { ok, database, failing, checks: latest.map((r) => ({ check: r.check_key, state: r.state, checkedAt: r.checked_at.toISOString() })) },
  };
}
