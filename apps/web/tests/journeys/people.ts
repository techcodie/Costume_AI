/**
 * THE PEOPLE A JOURNEY NEEDS, each in a browser of their own (Appendix J:
 * several people means several browser contexts, each signed in as its role —
 * Prompt 6).
 *
 * A guest is seeded the way an accepted invitation leaves one: a user with
 * the persona they signed up as, a `guest` membership of the studio, and
 * their role on the production (`project_members`), behind a real `sessions`
 * row. Where a journey's STEP is the sign-up itself, it is driven from the
 * mailed link instead (`mailedLink`), never seeded.
 */
import { randomBytes } from 'node:crypto';

import { expect, type Browser, type Page } from '@playwright/test';

import { signToken, useSession, type Seeded } from '../fixtures';
import { withOwner } from '../moodboard-helpers';

export const PASSWORD = 'tissue silk organza 2026';
const MAILPIT = `http://localhost:${process.env['MAILPIT_UI_PORT'] ?? '8025'}`;

/** A guest of `org`'s studio, on its production in `role`, with their own session. */
export async function guestOf(
  org: Seeded,
  who: { name: string; persona: string; role: string; characterId?: string | null },
): Promise<Seeded> {
  return withOwner(async (sql) => {
    const email = `${who.name.toLowerCase().replace(/[^a-z]+/g, '-')}-${randomBytes(4).toString('hex')}@journeys.e2e`;
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, display_name, persona, email_verified_at)
      values (${email}, ${who.name}, ${who.persona}, now()) returning id`;
    const userId = u?.id ?? '';
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${userId}::uuid, 'guest')`;
    await sql`insert into project_members (org_id, project_id, user_id, role, character_id)
              values (${org.orgId}::uuid, ${org.projectId}::uuid, ${userId}::uuid, ${who.role}, ${who.characterId ?? null})`;
    const [s] = await sql<{ id: string }[]>`
      insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}::uuid, ${org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...org, userId, token: signToken(userId, s?.id ?? '') };
  });
}

/** A member of `org`'s studio (not a guest), signed up as `persona`, with their own session. */
export async function memberOf(org: Seeded, who: { name: string; persona: string; role: 'designer' | 'viewer' }): Promise<Seeded> {
  return withOwner(async (sql) => {
    const email = `${who.name.toLowerCase().replace(/[^a-z]+/g, '-')}-${randomBytes(4).toString('hex')}@journeys.e2e`;
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, display_name, persona, email_verified_at)
      values (${email}, ${who.name}, ${who.persona}, now()) returning id`;
    const userId = u?.id ?? '';
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${userId}::uuid, ${who.role})`;
    const [s] = await sql<{ id: string }[]>`
      insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}::uuid, ${org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...org, userId, token: signToken(userId, s?.id ?? '') };
  });
}

/** A browser of `who`'s own, signed in; or, with no one, a fresh browser with nothing in it. */
export async function browserFor(
  browser: Browser, who: Seeded | null, viewport?: { width: number; height: number },
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    ...(who === null ? { storageState: { cookies: [], origins: [] } } : {}),
    ...(viewport === undefined ? {} : { viewport }),
  });
  if (who !== null) await useSession(context, who);
  return { page: await context.newPage(), close: () => context.close() };
}

/** The studio's owner may invite and publish only once their email is confirmed (Prompt 6). */
export async function confirmEmail(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set email_verified_at = now() where id = ${org.userId}::uuid`);
}

/** The link in the newest mail to an address, as Mailpit received it. */
export async function mailedLink(to: string, path: RegExp): Promise<string> {
  let found = '';
  await expect.poll(async () => {
    const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages?: { ID: string }[] };
    const id = list.messages?.[0]?.ID;
    if (id === undefined) return '';
    const msg = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json() as { Text?: string };
    found = path.exec(msg.Text ?? '')?.[0] ?? '';
    return found;
  }, { timeout: 30_000, message: `no mail to ${to} carried a link matching ${path}` }).not.toBe('');
  return found;
}
