/**
 * UPDATE 5 · PROMPT 15d — Needs you lists exactly the seeded waiting items.
 *
 * Each source is seeded with one thing that IS waiting and one that is NOT,
 * so a source that listed everything, or nothing, fails here:
 *   looks          a look waiting for the director's approval (not for the
 *                  designer who submitted it); notes addressed to the designer
 *   tailor         the workshop wrote last; quoted with no answer — not: the
 *                  team wrote last, or the request is done
 *   applications   a new application — not a shortlisted one; an invitation
 *                  unaccepted after 7 days — not a newer or an accepted one
 *   unmeasured     the character with no measurements — not the measured one
 *   mail           a failed mail — not a sent one
 *   plan           the trial ending in three days
 *   proposals      a proposal sent to the house's production (J.2)
 *   hires          a new hire request to the studio's profile (J.5)
 * and a source that FAILS is named in `failed` while the rest answer.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';
import { createHash } from 'node:crypto';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { NeedSource } from '../src/routes/needs-me.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
const OTHER = 'd7d7d7d7-d7d7-4d7d-8d7d-d7d7d7d7d7d7';

let app: FastifyInstance;
let owner: postgres.Sql;
const u: Record<string, string> = {};
const ids: Record<string, string> = {};

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: u[who] ?? '' })}`, 'x-org-id': org });
const needs = async (who: string, org = ORG): Promise<{ sources: NeedSource[]; failed: string[] }> => {
  const r = await app.inject({ method: 'GET', url: '/v1/needs-me', headers: h(who, org) });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as { sources: NeedSource[]; failed: string[] };
};
const keys = (n: { sources: NeedSource[] }, key: string): string[] => (n.sources.find((s) => s.key === key)?.items ?? []).map((i) => i.key).sort();
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Needs Co'), (${OTHER}, ${OTHER}, 'Applicant Co')`;
  for (const [who, org, role] of [['alice', ORG, 'designer'], ['dan', ORG, 'guest'], ['hugo', ORG, 'guest'], ['fay', OTHER, 'designer']] as const) {
    u[who] = await one(owner`insert into users (email) values (${`${who}@needs.test`}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${u[who] ?? ''}::uuid, ${role})`;
  }
  const project = await one(owner`insert into projects (org_id, title) values (${ORG}, 'Needs Film') returning id`);
  ids['project'] = project;
  await owner`insert into project_members (org_id, project_id, user_id, role) values
    (${ORG}, ${project}, ${u['dan'] ?? ''}, 'director'), (${ORG}, ${project}, ${u['hugo'] ?? ''}, 'production_house')`;
  const measured = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${project}, 'VESNA', 'Vesna') returning id`);
  ids['unmeasured'] = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${project}, 'DRAGUTIN', 'Dragutin') returning id`);
  await owner`insert into character_measurements (org_id, project_id, character_id, chest_cm) values (${ORG}, ${project}, ${measured}, 96)`;
  const file = await one(owner`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, 'picture', ${`orgs/${ORG}/l.png`}, ${'b'.repeat(64)}, 10, 'image/png', 'l.png', ${u['alice'] ?? ''}) returning id`);
  const look1 = await one(owner`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${project}, ${measured}, 'Wedding') returning id`);
  const look2 = await one(owner`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${project}, ${measured}, 'Funeral') returning id`);
  ids['waitingReview'] = await one(owner`insert into look_reviews (org_id, costume_id, picture_file_id, created_by) values (${ORG}, ${look1}, ${file}, ${u['alice'] ?? ''}) returning id`);
  ids['notesReview'] = await one(owner`insert into look_reviews (org_id, costume_id, picture_file_id, created_by) values (${ORG}, ${look2}, ${file}, ${u['alice'] ?? ''}) returning id`);
  await owner`insert into look_review_rounds (org_id, review_id, kind, by_user, as_role, to_roles)
    values (${ORG}, ${ids['notesReview'] ?? ''}, 'notes', ${u['dan'] ?? ''}, 'director', ${owner.array(['designer'])})`;
  const vendor = await one(owner`insert into vendors (org_id, name, created_by) values (${ORG}, 'Needs Stitch', ${u['alice'] ?? ''}) returning id`);
  const request = async (subject: string, status: string): Promise<string> => one(owner`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
    values (${ORG}, ${project}, ${vendor}, 'manual', ${subject}, ${status}, ${u['alice'] ?? ''}) returning id`);
  ids['workshopWrote'] = await request('Workshop wrote last', 'in_progress');
  ids['quoted'] = await request('Quoted, unanswered', 'quoted');
  const teamWrote = await request('Team wrote last', 'in_progress');
  const done = await request('Done', 'done');
  for (const [req, vendorAuthor, at] of [[ids['workshopWrote'], true, '1 hour'], [teamWrote, true, '2 hours'], [teamWrote, false, '1 hour'], [done, true, '1 hour']] as const) {
    await owner`insert into tailor_request_messages (org_id, request_id, body, author_user_id, author_vendor_id, created_at)
      values (${ORG}, ${req ?? ''}, 'A message', ${vendorAuthor ? null : u['alice'] ?? ''}, ${vendorAuthor ? vendor : null}, now() - ${at}::interval)`;
  }
  const lead = await one(owner`insert into leads (org_id, title, category, created_by, status) values (${ORG}, 'Embroiderer', 'Surface designers', ${u['alice'] ?? ''}, 'open') returning id`);
  const pub = await one(owner`insert into public_leads (lead_id, poster_org_id, poster_name, title, category, status) values (${lead}, ${ORG}, 'Needs Co', 'Embroiderer', 'Surface designers', 'open') returning id`);
  ids['application'] = await one(owner`insert into lead_applications (public_lead_id, poster_org_id, applicant_org_id, applicant_user_id, applicant_name, lead_title, message, status)
    values (${pub}, ${ORG}, ${OTHER}, ${u['fay'] ?? ''}, 'Fay', 'Embroiderer', 'I can do this', 'new') returning id`);
  const lead2 = await one(owner`insert into leads (org_id, title, category, created_by, status) values (${ORG}, 'Dyer', 'Surface designers', ${u['alice'] ?? ''}, 'open') returning id`);
  const pub2 = await one(owner`insert into public_leads (lead_id, poster_org_id, poster_name, title, category, status) values (${lead2}, ${ORG}, 'Needs Co', 'Dyer', 'Surface designers', 'open') returning id`);
  await owner`insert into lead_applications (public_lead_id, poster_org_id, applicant_org_id, applicant_user_id, applicant_name, lead_title, message, status)
    values (${pub2}, ${ORG}, ${OTHER}, ${u['fay'] ?? ''}, 'Fay again', 'Dyer', 'Me too', 'shortlisted')`;
  const invite = async (email: string, age: string, accepted: boolean): Promise<string> => one(owner`insert into invitations
    (org_id, project_id, email, persona, project_role, token_hash, invited_by, created_at, expires_at, accepted_at, accepted_by)
    values (${ORG}, ${project}, ${email}, 'crew', 'crew', ${createHash('sha256').update(email).digest('hex')}, ${u['alice'] ?? ''}, now() - ${age}::interval, now() + interval '30 days',
      ${accepted ? owner`now()` : null}, ${accepted ? u['fay'] ?? '' : null}) returning id`);
  ids['oldInvite'] = await invite('old@needs.test', '8 days', false);
  await invite('new@needs.test', '1 day', false);
  await invite('done@needs.test', '9 days', true);
  ids['failedMail'] = await one(owner`insert into mail_outbox (org_id, to_email, subject, text_body, kind, status, created_by)
    values (${ORG}, 'x@needs.test', 'Failed one', 'body', 'notify', 'failed', ${u['alice'] ?? ''}) returning id`);
  await owner`insert into mail_outbox (org_id, to_email, subject, text_body, kind, status, created_by, sent_at)
    values (${ORG}, 'y@needs.test', 'Sent one', 'body', 'notify', 'sent', ${u['alice'] ?? ''}, now())`;
  await owner`update subscriptions set status = 'trialing', trial_ends_at = now() + interval '3 days' - interval '1 hour' where org_id = ${ORG}`;
  ids['proposal'] = await one(owner`insert into proposals (org_id, project_id, status, sent_at, created_by) values (${ORG}, ${project}, 'sent', now(), ${u['alice'] ?? ''}) returning id`);
  ids['hire'] = await one(owner`insert into hire_requests (poster_org_id, requester_org_id, requester_user_id, requester_name, profile_name, message, status)
    values (${ORG}, ${OTHER}, ${u['fay'] ?? ''}, 'Fay', 'Needs Co', 'Hire you?', 'new') returning id`);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('Needs you lists exactly what is waiting', () => {
  it('for the designer, every source answers with exactly the seeded items', async () => {
    const n = await needs('alice');
    expect(n.failed).toEqual([]);
    expect(keys(n, 'looks')).toEqual([ids['notesReview']]);
    expect(keys(n, 'tailor')).toEqual([ids['workshopWrote'], ids['quoted']].sort());
    expect(keys(n, 'applications')).toEqual([ids['application'], ids['oldInvite']].sort());
    expect(keys(n, 'unmeasured')).toEqual([ids['unmeasured']]);
    expect(keys(n, 'mail')).toEqual([ids['failedMail']]);
    expect(n.sources.find((s) => s.key === 'plan')?.items.map((i) => i.what)).toEqual(['Your Studio trial ends in 3 days.']);
    expect(keys(n, 'hires')).toEqual([ids['hire']]);
    // Each item says where and since when.
    const look = n.sources.find((s) => s.key === 'looks')?.items[0];
    expect(look?.where).toBe('Needs Film');
    expect(look?.since).not.toBeNull();
  });

  it('for the director, the look waiting for their approval — not the notes they wrote', async () => {
    const n = await needs('dan');
    expect(n.failed).toEqual([]);
    expect(keys(n, 'looks')).toEqual([ids['waitingReview']]);
    expect(keys(n, 'tailor')).toEqual([]);
    expect(keys(n, 'unmeasured')).toEqual([]);
  });

  it('a hire request names itself as the record it opens (before the deploy, it opened nothing)', async () => {
    const items = (await needs('alice')).sources.find((s) => s.key === 'hires')?.items ?? [];
    expect(items).toHaveLength(1);
    expect(items.map((i) => [i.key, i.kind, i.id])).toEqual([[ids['hire'], null, ids['hire']]]);
  });

  it('a look names its production, so it opens on that production’s look reviews; no other item names one (the guest sweep)', async () => {
    // The director is a guest: the costume's printed sheet refused them, the production's look reviews do not.
    for (const [who, review] of [['dan', ids['waitingReview']], ['alice', ids['notesReview']]] as const) {
      const n = await needs(who);
      const looks = n.sources.find((s) => s.key === 'looks')?.items ?? [];
      expect(looks.map((i) => [i.key, i.kind, i.project]), who).toEqual([[review, 'costume', ids['project']]]);
      const others = n.sources.filter((s) => s.key !== 'looks').flatMap((s) => s.items);
      // Not vacuous: the designer has items in other sources, and none of them names a production to open on.
      if (who === 'alice') expect(others.length).toBeGreaterThan(0);
      expect(others.filter((i) => i.project !== null).map((i) => i.key), who).toEqual([]);
    }
  });

  it('for the production house, the proposal waiting for its decision', async () => {
    const n = await needs('hugo');
    expect(keys(n, 'proposals')).toEqual([ids['proposal']]);
  });

  it('a guest is not shown the studio’s applications or hire requests, which are the studio’s (the UI sweep)', async () => {
    // The designer sees both, so the seed has them; a guest of the same studio sees neither.
    const designer = await needs('alice');
    expect(keys(designer, 'applications')).toContain(ids['application']);
    expect(keys(designer, 'hires')).toEqual([ids['hire']]);
    for (const guest of ['dan', 'hugo']) {
      const n = await needs(guest);
      expect(n.failed).toEqual([]);
      expect(keys(n, 'applications'), guest).not.toContain(ids['application']);
      expect(keys(n, 'hires'), guest).toEqual([]);
    }
  });

  it('a source that fails is named, and the others still answer', async () => {
    await owner`revoke select on mail_outbox from costume_app`;
    try {
      const n = await needs('alice');
      expect(n.failed).toEqual(['mail']);
      expect(n.sources.find((s) => s.key === 'mail')).toBeUndefined();
      expect(keys(n, 'unmeasured')).toEqual([ids['unmeasured']]);
    } finally {
      await owner`grant select on mail_outbox to costume_app`;
    }
  });
});

describe('Needs you: a student registration waits for the teacher it names, or the owners when it names none (0191)', () => {
  const reg = async (student: string, mentor: string | null, status: 'pending' | 'approved'): Promise<string> => {
    const sha = createHash('sha256').update(student).digest('hex');
    return one(owner`insert into student_registrations (org_id, student_id, institute, course, year_of_study, mentor_id,
        interests, goals, id_file_storage_key, id_file_sha256, id_file_media_type, id_file_byte_size, id_file_name, adult, status,
        submitted_at, decided_by, decided_at)
      values (${ORG}, ${u[student] ?? ''}::uuid, 'Institute of Design', 'BDes', '2nd', ${mentor === null ? null : u[mentor] ?? ''},
        ${owner.array(['Film'])}, ${owner.array(['Learn'])}, ${`student-ids/${ORG}/${u[student] ?? ''}/${sha}`}, ${sha}, 'application/pdf', 100,
        'id.pdf', true, ${status}, now(), ${status === 'approved' ? u['olga'] ?? '' : null}, ${status === 'approved' ? new Date() : null})
      returning id`);
  };

  beforeAll(async () => {
    for (const [who, role] of [['olga', 'owner'], ['sam', 'viewer'], ['tia', 'viewer'], ['uma', 'viewer']] as const) {
      u[who] = await one(owner`insert into users (email) values (${`${who}@needs.test`}) returning id`);
      await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${u[who] ?? ''}::uuid, ${role})`;
    }
    ids['toTeacher'] = await reg('sam', 'alice', 'pending');
    ids['toOwners'] = await reg('tia', null, 'pending');
    ids['decided'] = await reg('uma', 'alice', 'approved');
  });

  it('the named teacher sees theirs, the owner sees the one naming nobody, and a decided one waits for nobody', async () => {
    const teacher = await needs('alice');
    expect(teacher.failed).toEqual([]);
    expect(keys(teacher, 'students')).toEqual([ids['toTeacher']]);
    const studioOwner = await needs('olga');
    expect(studioOwner.failed).toEqual([]);
    expect(keys(studioOwner, 'students')).toEqual([ids['toOwners']]);
  });

  it('names the student and opens the queue by the registration’s id', async () => {
    const items = (await needs('alice')).sources.find((s) => s.key === 'students')?.items ?? [];
    expect(items.map((i) => [i.key, i.what, i.label, i.kind, i.id, i.where])).toEqual([
      [ids['toTeacher'], 'A student asks to join your studio', 'sam@needs.test', null, ids['toTeacher'], 'BDes · Institute of Design'],
    ]);
  });

  it('a student never waits on their own registration, and a guest is shown none', async () => {
    for (const who of ['sam', 'dan']) {
      const n = await needs(who);
      expect(n.failed, who).toEqual([]);
      expect(keys(n, 'students'), who).toEqual([]);
    }
  });
});
