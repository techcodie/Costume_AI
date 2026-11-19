/**
 * TELLING A PERSON — Update 5, Prompt 7.
 *
 * A notification is an in-app row for someone with an account (the bell), a
 * live event to them if they are looking (2c), and — unless they turned that
 * kind off in /account/notifications — an email. Somebody without an account
 * (a team member known only by email) is mailed. Nothing here claims more than
 * happened: a mail is queued, and its own row says whether it was sent.
 */
import type { EventBus } from './events.js';
import { enqueueMail } from './mail/outbox.js';
import { notifyMail } from './mail/templates/notify.js';
import type { Membership, OrgTx } from './org-context.js';

export interface Notice { kind: string; title: string; body?: string | null; link?: string | null }

export async function notifyUsers(
  tx: OrgTx, m: Membership, events: EventBus | null, publicUrl: string, userIds: readonly string[], notice: Notice,
): Promise<number> {
  const ids = [...new Set(userIds)].filter((id) => id !== m.userId);
  for (const id of ids) {
    await tx`insert into notifications (org_id, user_id, kind, title, body, link)
             values (${m.orgId}, ${id}::uuid, ${notice.kind}, ${notice.title.slice(0, 200)}, ${notice.body?.slice(0, 2000) || null}, ${notice.link ?? null})`;
    const [pref] = await tx<{ email: boolean }[]>`select email from notification_prefs where user_id = ${id}::uuid and kind = ${notice.kind}`;
    if (pref?.email !== false) {
      const [u] = await tx<{ email: string }[]>`select email from users where id = ${id}::uuid`;
      if (u !== undefined) await mailNotice(tx, m, publicUrl, u.email, notice);
    }
    await events?.publish({ user: id }, 'notification', { kind: notice.kind, title: notice.title });
  }
  return ids.length;
}

export async function mailNotice(tx: OrgTx, m: Membership, publicUrl: string, to: string, notice: Notice, replyTo?: string | null): Promise<string> {
  const rendered = notifyMail({
    subject: notice.title, heading: notice.title, body: notice.body ?? '',
    ...(notice.link == null ? {} : { link: { label: 'Open it in Costume AI', href: `${publicUrl}${notice.link}` } }),
  });
  return enqueueMail(tx, m, { to, kind: 'notify', subject: rendered.subject, text: rendered.text, html: rendered.html, ...(replyTo == null ? {} : { replyTo }) });
}
