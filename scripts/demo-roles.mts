/**
 * A SAMPLE SIGN-IN FOR EVERY OTHER ROLE — so a person can see each role's own
 * screens, not only the designer's and the student's.
 *
 *     DATABASE_URL=… DEMO_ROLES_PASSWORD=… pnpm demo:roles
 *
 * `pnpm demo:login` makes the designer demo (the development studio, filled
 * with sample data and marked `source = 'demo'`) and the student demo. Every
 * other role opens different screens — a production house its portal, a
 * director Look Reviews, a cast member their own looks, a tailor the workshop's
 * desk — and an account sees the screens of its own role whatever tile is
 * chosen at sign-in. So each role needs an account of its own. This makes six,
 * all in sample-data studios, each set up the way the app itself leaves a real
 * one (the journeys' `guestOf`, the workshop-account spec):
 *
 *   production@  a production house  guest of the demo studio, `production_house` on its production
 *   director@    a director          guest, `director` on the production
 *   cast@        an actor            guest, `cast` on the production, playing its main speaking character
 *   crew@        a crew member       guest, `crew` on the production
 *   freelancer@  a freelancer        a small studio of their own (sample data) with their own profile
 *   tailor@      a tailor            a workshop of their own (sample data) that keeps the demo
 *                                     workshop's desk, so their sign-in opens it
 *
 * at DEMO_ROLES_DOMAIN (default costumeai.studio), all with DEMO_ROLES_PASSWORD.
 * Run it again to change the password; nothing is added twice.
 *
 * The freelancer's and the tailor's own studios then get the shelf every
 * studio keeps (tier V, `seed-demo-fill.mts`): drawn component pictures,
 * articles, references, stock, a size chart, a little billing, the house they
 * work for, a team and a merchandise collection. Its pictures are drawn and
 * stored, so this needs the same S3 settings as `demo:login`.
 *
 * ── WHAT IT REFUSES ──
 *
 * - While no account has a password, as `demo:login` does: the API is waiting
 *   for the configured owner to claim the site (DEMO_FIRST=1 on a development
 *   database with no owner).
 * - When the demo studio is missing or not marked as sample data: run
 *   `pnpm demo:login` first. One click of a role must never land in a real studio.
 * - An email that belongs to an account anywhere but these demo studios.
 * - A password shorter than twelve characters.
 *
 * Nothing is printed but what was made: never the password.
 */
import { createHash, randomBytes } from 'node:crypto';
import process from 'node:process';

import postgres from 'postgres';

import { createS3Storage, storageKeyFor } from '@costume/api';
import { hashPassword } from '@costume/api/dist/auth/credential.js';

import { DEV } from './seed.mts';
import { DEMO } from './seed-demo.mts';
import { ROLE_SHELVES, ownStudioShelf, shelfDeps } from './seed-demo-fill.mts';

class Refused extends Error {}

/** The two studios this script owns, at fixed ids so a second run finds them. */
const OWN = {
  freelancer: { orgId: 'dec0de00-0000-4000-8000-0000000005a1', projectId: 'dec0de00-0000-4000-8000-0000000005b1', name: 'Freelance studio (demo)', project: 'Freelance work (demo)' },
  tailor: { orgId: 'dec0de00-0000-4000-8000-0000000005a2', projectId: 'dec0de00-0000-4000-8000-0000000005b2', name: 'Tailor’s own workshop (demo)', project: 'Workshop work (demo)' },
} as const;

type GuestRole = 'production_house' | 'director' | 'cast' | 'crew';
interface Guest { local: string; persona: string; name: string; role: GuestRole }

const GUESTS: readonly Guest[] = [
  { local: 'production', persona: 'production', name: 'Demo production house', role: 'production_house' },
  { local: 'director', persona: 'director', name: 'Demo director', role: 'director' },
  { local: 'cast', persona: 'cast', name: 'Demo actor', role: 'cast' },
  { local: 'crew', persona: 'crew', name: 'Demo crew member', role: 'crew' },
];

type Tx = postgres.TransactionSql;

/** The user for `email`, made once, confirmed, with `persona`; its password set to `hash`. */
async function user(tx: Tx, email: string, name: string, persona: string, hash: string): Promise<string> {
  await tx`
    insert into users (email, display_name, persona, email_verified_at)
    values (${email}, ${name}, ${persona}, now())
    on conflict do nothing`;
  const [u] = await tx<{ id: string }[]>`select id::text from users where lower(email) = ${email}`;
  if (u === undefined) throw new Error(`the ${persona} demo account could not be made`);
  await tx`update users set persona = ${persona}, email_verified_at = coalesce(email_verified_at, now()) where id = ${u.id}::uuid`;
  await tx`select app.auth_set_password(${u.id}::uuid, ${hash})`;
  return u.id;
}

/** A studio of this script's own, marked as sample data, with one production. */
async function ownStudio(tx: Tx, own: (typeof OWN)[keyof typeof OWN], userId: string): Promise<void> {
  await tx`select set_config('app.current_org', ${own.orgId}, true)`;
  await tx`insert into orgs (id, org_id, name, source) values (${own.orgId}::uuid, ${own.orgId}::uuid, ${own.name}, 'demo') on conflict do nothing`;
  // On Production House, as 0192 puts every sample-data studio, so the demo does not fall to Starter when its trial ends.
  await tx`
    update subscriptions set plan = 'platinum', status = 'active', trial_ends_at = null, custom_limits = null,
      scheduled_plan = null, cancel_at_period_end = false, updated_at = now()
    where org_id = ${own.orgId}::uuid and razorpay_subscription_id is null and plan in ('plus', 'gold', 'platinum', 'starter')`;
  await tx`insert into memberships (org_id, user_id, role) values (${own.orgId}::uuid, ${userId}::uuid, 'admin') on conflict (org_id, user_id) do nothing`;
  await tx`insert into projects (id, org_id, title, created_by) values (${own.projectId}::uuid, ${own.orgId}::uuid, ${own.project}, ${userId}::uuid) on conflict (id) do nothing`;
}

async function main(): Promise<void> {
  const pgPort = process.env['POSTGRES_PORT'] ?? '5432';
  const ownerUrl = (process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${pgPort}/costume`).trim();
  const domain = (process.env['DEMO_ROLES_DOMAIN'] ?? '').trim().toLowerCase() || 'costumeai.studio';
  const password = process.env['DEMO_ROLES_PASSWORD'] ?? '';
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) throw new Refused('DEMO_ROLES_DOMAIN is not a domain name.');
  if (password.length < 12) throw new Refused('DEMO_ROLES_PASSWORD must be at least twelve characters.');
  const email = (local: string): string => `${local}@${domain}`;
  const all = [...GUESTS.map((g) => g.local), 'freelancer', 'tailor'].map(email);
  const allowedOrgs = [DEV.orgId, OWN.freelancer.orgId, OWN.tailor.orgId];

  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    const [any] = await sql<{ any: boolean }[]>`select app.auth_any_credential() as any`;
    if (any?.any !== true && process.env['DEMO_FIRST'] !== '1') {
      throw new Refused('No account has a password yet, so the bootstrap owner has not signed in. Sign in as that owner first,\n'
        + '  then run this again. On a development database with no owner to wait for, set DEMO_FIRST=1.');
    }
    const [studio] = await sql<{ source: string | null }[]>`select source from orgs where id = ${DEV.orgId}::uuid`;
    if (studio?.source !== 'demo') throw new Refused('The demo studio is missing or not marked as sample data: run `pnpm demo:login` first.');
    const [taken] = await sql<{ email: string }[]>`
      select u.email from users u
      where lower(u.email) = any(${all}::text[])
        and exists (select 1 from memberships m where m.user_id = u.id and m.org_id <> all(${allowedOrgs}::uuid[]))
      limit 1`;
    if (taken !== undefined) throw new Refused(`${taken.email} already belongs to an account outside the demo studios; choose another DEMO_ROLES_DOMAIN.`);

    const hash = await hashPassword(password, randomBytes(16));
    const made: string[] = [];

    await sql.begin(async (tx) => {
      // ── the four guests of the demo studio's production ──
      await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
      const [lead] = await tx<{ id: string; name: string }[]>`
        select id::text, canonical_name as name from characters
        where org_id = ${DEV.orgId}::uuid and project_id = ${DEV.projectId}::uuid
        order by speaking_scene_count desc, scene_count desc, canonical_name limit 1`;
      for (const g of GUESTS) {
        const id = await user(tx, email(g.local), g.name, g.persona, hash);
        await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
        await tx`insert into memberships (org_id, user_id, role) values (${DEV.orgId}::uuid, ${id}::uuid, 'guest') on conflict (org_id, user_id) do nothing`;
        const character = g.role === 'cast' ? lead?.id ?? null : null;
        if (g.role === 'cast' && character === null) throw new Error('the demo production has no character for the cast demo to play');
        await tx`
          insert into project_members (org_id, project_id, user_id, role, character_id)
          select ${DEV.orgId}::uuid, ${DEV.projectId}::uuid, ${id}::uuid, ${g.role}, ${character}::uuid
          where not exists (select 1 from project_members where project_id = ${DEV.projectId}::uuid and user_id = ${id}::uuid)`;
        made.push(`${email(g.local)}  ${g.name}${g.role === 'cast' && lead !== undefined ? ` (plays ${lead.name})` : ''}`);
      }

      // ── the freelancer: a studio of their own, with their own profile ──
      const freelancer = await user(tx, email('freelancer'), 'Asha Rao (demo)', 'freelancer', hash);
      await ownStudio(tx, OWN.freelancer, freelancer);
      await tx`
        insert into talent_profiles (org_id, name, role, headline, skills, rate_note, city, created_by)
        select ${OWN.freelancer.orgId}::uuid, 'Asha Rao (demo)', 'graphic_design', 'Poster design and hand lettering for period films',
               ${'{"posters","lettering","title cards"}'}::text[], null, 'Mumbai', ${freelancer}::uuid
        where not exists (select 1 from talent_profiles where org_id = ${OWN.freelancer.orgId}::uuid)`;
      made.push(`${email('freelancer')}  a freelancer, in "${OWN.freelancer.name}"`);

      // ── the tailor: a workshop of their own that keeps the demo workshop's desk ──
      const tailor = await user(tx, email('tailor'), 'Demo tailor', 'tailor', hash);
      await ownStudio(tx, OWN.tailor, tailor);
      await tx`select set_config('app.current_org', ${DEV.orgId}, true)`;
      /*
       * A DESK LINK OF ITS OWN. A link is kept by one account at most (0137's
       * unique index), and the link the demo seed printed may already be kept
       * by whoever opened it signed in. So the demo tailor keeps a link made for
       * it, to the same workshop; its token is never printed, because the
       * tailor's own sign-in is what opens the desk.
       */
      const LABEL = 'Kept by the demo tailor sign-in';
      const [vendor] = await tx<{ name: string }[]>`select name from vendors where id = ${DEMO.vendors[0]}::uuid and org_id = ${DEV.orgId}::uuid`;
      if (vendor === undefined) throw new Error('the demo workshop is missing: run `pnpm demo:login` again first');
      await tx`
        insert into vendor_access_links (org_id, vendor_id, token_sha256, label, created_by)
        select ${DEV.orgId}::uuid, ${DEMO.vendors[0]}::uuid, ${createHash('sha256').update(randomBytes(32).toString('base64url')).digest('hex')},
               ${LABEL}, ${DEV.userId}::uuid
        where not exists (select 1 from vendor_access_links where org_id = ${DEV.orgId}::uuid and vendor_id = ${DEMO.vendors[0]}::uuid and label = ${LABEL})`;
      const [found] = await tx<{ id: string }[]>`
        select id::text from vendor_access_links
        where org_id = ${DEV.orgId}::uuid and vendor_id = ${DEMO.vendors[0]}::uuid and label = ${LABEL}
        order by created_at, id limit 1`;
      if (found === undefined) throw new Error('the demo tailor\'s desk link could not be made');
      const link = { id: found.id, workshop: vendor.name };
      await tx`
        insert into workshop_desk_claims (org_id, link_id, user_id)
        select ${DEV.orgId}::uuid, ${link.id}::uuid, ${tailor}::uuid
        where not exists (select 1 from workshop_desk_claims where link_id = ${link.id}::uuid and user_id = ${tailor}::uuid)`;
      made.push(`${email('tailor')}  a tailor, whose sign-in opens ${link.workshop}'s desk`);
    });

    for (const line of made) process.stdout.write(`demo role sign-in: ${line}\n`);
    process.stdout.write('every one of them sees sample data only\n');

    // The same storage settings, and the same defaults, as demo-login.mts.
    const storage = createS3Storage({
      endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
      region: process.env['S3_REGION'] ?? 'us-east-1',
      bucket: process.env['S3_BUCKET'] ?? 'costume-dev',
      accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
      secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
    });
    const deps = await shelfDeps();
    for (const role of ['freelancer', 'tailor'] as const) {
      const own = OWN[role];
      await ownStudioShelf(sql, storage, { storageKeyFor }, { orgId: own.orgId, projectId: own.projectId, label: own.name, ...ROLE_SHELVES[role] }, deps,
        (line) => process.stdout.write(`${line}\n`));
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${error instanceof Refused ? 'Refused' : 'The demo role sign-ins failed'}: ${message}\n`);
  process.exit(1);
});
