/**
 * PUTTING A MAIL IN THE OUTBOX, and saying truthfully where it is.
 *
 * `enqueueMail` runs inside the caller's transaction, so the mail exists if and
 * only if the thing it is about was saved. The worker sends it later. A screen
 * reads `mailStatus` and shows its `label` — "Sent" only once the SMTP server
 * accepted the message.
 */
import type { OrgTx } from '../org-context.js';

export type MailKind = 'verify' | 'reset' | 'invite' | 'notify' | 'care' | 'receipt';

export type MailAttachment = { fileId: string; filename: string } | { filename: string; contentType: string; text: string };

export interface MailDraft {
  to: string;
  replyTo?: string | null;
  subject: string;
  text: string;
  html?: string | null;
  kind: MailKind;
  /** A stored file by id, or a small generated text (a calendar invitation) carried inline (Update 5, Prompt 7). */
  attachments?: MailAttachment[];
}

export async function enqueueMail(tx: OrgTx, who: { orgId: string; userId: string }, mail: MailDraft): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    insert into mail_outbox (org_id, to_email, reply_to, subject, text_body, html_body, attachments, kind, created_by)
    values (${who.orgId}, ${mail.to}, ${mail.replyTo ?? null}, ${mail.subject}, ${mail.text}, ${mail.html ?? null},
            ${JSON.stringify(mail.attachments ?? [])}::text::jsonb, ${mail.kind}, ${who.userId})
    returning id`;
  return row?.id ?? '';
}

export interface MailStatus {
  id: string;
  status: 'queued' | 'sending' | 'sent' | 'failed';
  /** What a screen shows, word for word. */
  label: string;
  sentAt: string | null;
  lastError: string | null;
}

export function mailLabel(status: MailStatus['status'], lastError: string | null, configured: boolean): string {
  if (status === 'sent') return 'Sent';
  if (status === 'failed') return `Could not send: ${lastError ?? 'the mail server refused it'}`;
  if (!configured) return 'Not sent — email is not set up yet';
  // A refusal it will retry is still a refusal now: said, never dressed as "Sending…" (Update 5, Prompt 7).
  return lastError === null ? 'Sending…' : `Could not send: ${lastError} — trying again`;
}
