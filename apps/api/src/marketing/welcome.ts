/**
 * SIR'S WELCOME EMAILS, SENT AT THEIR MOMENTS (0215).
 *
 *   joining      a person signs up (routes/auth.ts)
 *   subscribing  a person switches the newsletter on, in Settings or on the
 *                unsubscribe page's "Subscribe again" (routes/cms-marketing.ts)
 *   paid         a studio's subscription becomes a paid membership
 *                (routes/plans.ts, after Razorpay's word)
 *
 * Each is sent only while the admin has a welcome email for that moment
 * switched On (Marketing → Email marketing → Welcome emails). It goes through
 * the same outbox as every mail, in the caller's transaction, and gets its line
 * in Messaging → History naming the welcome campaign.
 *
 * A welcome must never cost anybody their sign-up or their payment: the caller
 * runs it in a savepoint, and a failure is logged and dropped (see `tryWelcome`).
 */
import type { OrgTx } from '../org-context.js';
import { enqueueMail } from '../mail/outbox.js';
import { htmlToText, personalise, personaliseSubject } from './render.js';

export type WelcomeMoment = 'joining' | 'subscribing' | 'paid';

interface Ready { campaignId: string; subject: string; html: string; email: string; token: string; name: string; city: string | null }

/** Send the welcome that is On for `moment` to one contact, in `tx`. Answers whether one went. */
export async function sendWelcome(tx: OrgTx, who: { orgId: string; userId: string }, moment: WelcomeMoment, contactId: string, publicUrl: string): Promise<boolean> {
  const [row] = await tx<{ v: Ready | null }[]>`select app.mk_welcome_for(${moment}, ${contactId}::uuid) as v`;
  const w = row?.v ?? null;
  if (w === null) return false;
  const person = { name: w.name, city: w.city, token: w.token };
  const html = personalise(w.html, person, publicUrl);
  const mailId = await enqueueMail(tx, who, { to: w.email, kind: 'notify', subject: personaliseSubject(w.subject, person), text: htmlToText(html), html });
  await tx`select app.mk_welcome_record(${w.campaignId}::uuid, ${contactId}::uuid, ${mailId}::uuid)`;
  return true;
}

/** The welcome for a registered person (their contact is made if needed). */
export async function sendWelcomeToUser(tx: OrgTx, who: { orgId: string; userId: string }, moment: WelcomeMoment, userId: string, publicUrl: string): Promise<boolean> {
  const [c] = await tx<{ id: string | null }[]>`select app.mk_contact_of_user(${userId}::uuid) as id`;
  if (c?.id == null) return false;
  return sendWelcome(tx, who, moment, c.id, publicUrl);
}

/**
 * The same, inside a savepoint: a welcome that fails rolls back alone, and the
 * sign-up or payment it follows is kept. The failure is logged, never thrown.
 */
export async function tryWelcome(tx: OrgTx, log: (line: string) => void, send: (sp: OrgTx) => Promise<boolean>): Promise<boolean> {
  try {
    return await tx.savepoint((sp) => send(sp as unknown as OrgTx));
  } catch (error) {
    log(`welcome email not sent: ${(error as Error).message}`);
    return false;
  }
}
