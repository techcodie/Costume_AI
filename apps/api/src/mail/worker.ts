/**
 * THE OUTBOX WORKER — Update 5, Prompt 2b. Started by buildServer when mail is
 * configured; stopped when the server closes.
 *
 * Every `intervalMs` it asks `app.orgs_with_due_mail()` which organisations
 * have mail due (ids only — see 0119), then for each one, under that
 * organisation's own policy:
 *
 *   1. CLAIM a small batch: status 'sending', attempts + 1, and the next try
 *      pushed out, so a process that dies mid-send leaves rows that come due
 *      again rather than rows stuck in 'sending'. The claim commits before any
 *      SMTP traffic: no transaction is held open across the network.
 *   2. SEND each through nodemailer, outside any transaction.
 *   3. RECORD: 'sent' with sent_at when the server accepted it; otherwise back
 *      to 'queued' with the error and a later try, or 'failed' after the fifth.
 *
 * `FOR UPDATE SKIP LOCKED` keeps two API processes from claiming one row.
 */
import nodemailer, { type Transporter } from 'nodemailer';
import type postgres from 'postgres';

import { ORG_SETTING } from '../org-context.js';
import type { Storage } from '../storage.js';
import type { MailConfig } from './config.js';
import type { MailAttachment } from './outbox.js';

export const MAX_ATTEMPTS = 5;
/** Seconds before try 2, 3, 4 and 5. */
export const BACKOFF_SECONDS = [30, 120, 600, 1800] as const;
const BATCH = 20;

interface Claimed {
  id: string; to_email: string; reply_to: string | null; subject: string; text_body: string;
  html_body: string | null; attachments: MailAttachment[]; attempts: number;
}

export interface MailWorker { stop(): Promise<void>; runOnce(): Promise<void> }

export function startMailWorker(options: {
  sql: postgres.Sql;
  config: MailConfig;
  storage: Storage;
  /** Tests only: seconds before each retry, in place of BACKOFF_SECONDS. */
  backoffSeconds?: readonly number[];
  log?: (line: string) => void;
}): MailWorker {
  const { sql, config, storage } = options;
  const backoff = options.backoffSeconds ?? BACKOFF_SECONDS;
  const log = options.log ?? ((line: string) => process.stderr.write(`${line}\n`));
  const transporter: Transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    ...(config.user === undefined ? {} : { auth: { user: config.user, pass: config.pass ?? '' } }),
  });

  const inOrg = <T>(orgId: string, body: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> =>
    sql.begin(async (tx) => {
      await tx`select set_config(${ORG_SETTING}, ${orgId}, true)`;
      return body(tx);
    }) as Promise<T>;

  async function attachmentsFor(orgId: string, list: Claimed['attachments']): Promise<{ filename: string; content: Buffer; contentType?: string }[]> {
    if (list.length === 0) return [];
    const ids = list.flatMap((a) => ('fileId' in a ? [a.fileId] : []));
    const rows = await inOrg(orgId, (tx) => tx<{ id: string; storage_key: string }[]>`
      select id, storage_key from org_files where id = any(${ids}::uuid[])`);
    const byId = new Map(rows.map((r) => [r.id, r.storage_key]));
    const out: { filename: string; content: Buffer; contentType?: string }[] = [];
    for (const a of list) {
      // A generated text (a calendar invitation) travels inline; it was never a stored file.
      if (!('fileId' in a)) { out.push({ filename: a.filename, content: Buffer.from(a.text, 'utf8'), contentType: a.contentType }); continue; }
      const key = byId.get(a.fileId);
      // A mail that promised an attachment it cannot carry is not sent short: it fails, and says why.
      if (key === undefined) throw new Error(`the attachment ${a.filename} is no longer stored`);
      out.push({ filename: a.filename, content: Buffer.from(await storage.get(key)) });
    }
    return out;
  }

  async function runOrg(orgId: string): Promise<void> {
    const claimed = await inOrg(orgId, async (tx) => {
      // A fifth attempt the process never finished is a failure, said as one — not a row left in 'sending'.
      await tx`update mail_outbox set status = 'failed',
               last_error = coalesce(last_error, 'the server stopped while sending this mail')
               where status = 'sending' and attempts >= ${MAX_ATTEMPTS} and next_attempt_at <= now()`;
      const due = await tx<Claimed[]>`
        select id, to_email, reply_to, subject, text_body, html_body, attachments, attempts
        from mail_outbox
        where status in ('queued','sending') and next_attempt_at <= now() and attempts < ${MAX_ATTEMPTS}
        order by next_attempt_at, id
        limit ${BATCH}
        for update skip locked`;
      for (const m of due) {
        await tx`update mail_outbox set status = 'sending', attempts = attempts + 1,
                 next_attempt_at = now() + interval '10 minutes' where id = ${m.id}::uuid`;
      }
      return due;
    });
    for (const m of claimed) {
      const attempt = m.attempts + 1;
      try {
        await transporter.sendMail({
          from: config.from, to: m.to_email, subject: m.subject, text: m.text_body,
          ...(m.reply_to === null ? {} : { replyTo: m.reply_to }),
          ...(m.html_body === null ? {} : { html: m.html_body }),
          attachments: await attachmentsFor(orgId, m.attachments),
        });
        await inOrg(orgId, (tx) => tx`update mail_outbox set status = 'sent', sent_at = now(), last_error = null
                                       where id = ${m.id}::uuid`);
      } catch (error) {
        const reason = (error instanceof Error ? error.message : String(error)).slice(0, 2000);
        const last = attempt >= MAX_ATTEMPTS;
        const wait = backoff[Math.min(attempt - 1, backoff.length - 1)] ?? 0;
        await inOrg(orgId, (tx) => tx`
          update mail_outbox set status = ${last ? 'failed' : 'queued'}, last_error = ${reason},
                 next_attempt_at = now() + make_interval(secs => ${wait})
          where id = ${m.id}::uuid`);
        if (last) log(`mail ${m.id} failed after ${MAX_ATTEMPTS} attempts: ${reason}`);
      }
    }
  }

  let running = false;
  async function runOnce(): Promise<void> {
    if (running) return;
    running = true;
    try {
      // Prompt 16e: while the platform team has sending switched off, mail stays queued — nothing is dropped.
      const [sending] = await sql<{ on: boolean }[]>`select app.feature_on('emailSending') as on`;
      if (sending?.on === false) return;
      const orgs = await sql<{ org: string }[]>`select app.orgs_with_due_mail() as org`;
      for (const { org } of orgs) {
        try { await runOrg(org); } catch (error) { log(`mail worker: organisation ${org}: ${(error as Error).message}`); }
      }
    } catch (error) {
      // The mail stays queued and its screens keep saying "Sending…"; nothing is dropped.
      log(`mail worker could not look for due mail: ${(error as Error).message}`);
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => { void runOnce(); }, config.intervalMs);
  timer.unref();
  return {
    runOnce,
    async stop() {
      clearInterval(timer);
      while (running) await new Promise((r) => setTimeout(r, 20));
      transporter.close();
    },
  };
}
