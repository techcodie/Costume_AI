/**
 * SENDING FROM SIR'S CMS (0166). Every page of his that sends — a person's
 * drawer, a house, a lead, a consult request's next update, a broadcast —
 * calls `sendCmsMessage`, which writes one cms_messages row per channel per
 * person. Email goes through the mail outbox in the same transaction, so a
 * message exists if and only if the thing it is about was saved. WhatsApp
 * and SMS are recorded as Failed with the sentence that says why: no
 * provider is connected yet (a question kept for sir).
 */
import type { Membership, OrgTx } from '../org-context.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';

export type Channel = 'WhatsApp' | 'Email' | 'SMS';
export const CHANNELS: readonly Channel[] = ['WhatsApp', 'Email', 'SMS'];

export interface Recipient { id: string | null; name: string; email: string | null; phone: string | null }

/** His channel select ("WhatsApp + Email + SMS", "Email", …) as a list, or null if it names anything else. */
export function channelsOf(words: unknown): Channel[] | null {
  if (typeof words !== 'string') return null;
  const parts = words.split('+').map((w) => w.trim()).filter((w) => w !== '');
  if (parts.length === 0 || !parts.every((p): p is Channel => (CHANNELS as readonly string[]).includes(p))) return null;
  return [...new Set(parts)] as Channel[];
}

/** {name} becomes the person's name; every other {word} is left for whoever wrote it to fill. */
export const personalise = (text: string, r: Recipient): string => text.replace(/\{name\}/g, r.name);

export async function sendCmsMessage(sp: OrgTx, membership: Membership, m: {
  channels: Channel[]; template: string; to: Recipient[]; subject: string | null; body: string;
}): Promise<{ queued: number; failed: number }> {
  let queued = 0, failed = 0;
  for (const r of m.to) {
    const body = personalise(m.body, r);
    for (const ch of m.channels) {
      let mailId: string | null = null;
      if (ch === 'Email' && r.email !== null) {
        const subject = m.subject ?? `${m.template} — CostumeAI Studio`;
        mailId = await enqueueMail(sp, membership, {
          to: r.email, kind: 'notify',
          ...layout({ subject, heading: subject, paragraphs: body.split(/\n{2,}/).map((p) => p.trim()).filter((p) => p !== '') }),
        });
      }
      const address = ch === 'Email' ? r.email : r.phone;
      await sp`select app.cms_message_record(${ch}, ${m.template}, ${r.id}::uuid, ${r.name}, ${address}, ${m.subject}, ${body}, ${mailId}::uuid)`;
      if (mailId !== null) queued += 1; else failed += 1;
    }
  }
  return { queued, failed };
}
