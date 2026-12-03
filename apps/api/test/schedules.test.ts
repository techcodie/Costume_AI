/**
 * Schedules and call sheets (0151): fittings, shoot days and meetings on a
 * production's calendar, and the call sheet a shoot day derives. Each write is
 * read back from the rows; each refusal is checked to have written nothing; a
 * scene a later draft no longer has is shown, never dropped; a cast member who
 * cannot be emailed is a row with a reason; another organisation sees none of it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { RESEND_SECONDS } from '../src/routes/schedules.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5';
const OTHER = 'd6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
const ARCHIVED = 'This production is archived — restore it to change it.';

let app: FastifyInstance;
let owner: postgres.Sql;
let me = '';
let them = '';
let project = '';
let shelved = '';
let vesna = '';
let drag = '';
let alexei = '';
let narrator = '';
let elsewhere = '';
let coat = '';
let tunic = '';
let dragCoat = '';
let scriptId = '';
const KEYS = [`p:${'1a'.repeat(16)}`, `p:${'2b'.repeat(16)}`, `p:${'3c'.repeat(16)}`];

type Who = 'me' | 'them';
const h = (who: Who) => ({
  authorization: `Bearer ${app.jwt.sign({ sub: who === 'me' ? me : them })}`,
  'x-org-id': who === 'them' ? OTHER : ORG,
});
const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown, who: Who = 'me') =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
const count = async (table: string): Promise<number> =>
  (await owner.unsafe<{ n: number }[]>(`select count(*)::int as n from ${table} where org_id = '${ORG}'`))[0]?.n ?? -1;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Schedules Co')`;
  const user = async (email: string, name: string | null) =>
    (await owner<{ id: string }[]>`insert into users (email, display_name) values (${email}, ${name}) returning id`)[0]?.id ?? '';
  me = await user('sch-me@test', 'Meera Iyer');
  them = await user('sch-them@test', null);
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${me}::uuid, 'designer'), (${OTHER}, ${them}::uuid, 'designer')`;
  const prod = async (title: string) => (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, ${title}) returning id`)[0]?.id ?? '';
  project = await prod('Winter Letters');
  shelved = await prod('Cold Meridian');
  await owner`insert into project_details (org_id, project_id, shoot_days, first_fitting_on, created_by) values (${ORG}, ${project}, 12, '2027-01-04', ${me}::uuid)`;
  const ch = async (p: string, name: string, scenes: number) => (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized, scene_count) values (${ORG}, ${p}, ${name}, ${name}, ${scenes}) returning id`)[0]?.id ?? '';
  vesna = await ch(project, 'VESNA', 3);
  drag = await ch(project, 'DRAGUTIN MILOSAVLJEVIC', 2);
  alexei = await ch(project, 'ALEXEI', 1);
  narrator = await ch(project, 'NARRATOR', 1);
  elsewhere = await ch(shelved, 'VESNA', 1);
  const co = async (c: string, name: string, key: string | null) => (await owner<{ id: string }[]>`
    insert into costumes (org_id, project_id, character_id, name, scene_key) values (${ORG}, ${project}, ${c}, ${name}, ${key}) returning id`)[0]?.id ?? '';
  coat = await co(vesna, 'Greatcoat', KEYS[0] ?? null);
  tunic = await co(vesna, 'War room tunic', KEYS[1] ?? null);
  dragCoat = await co(drag, 'Naval coat', KEYS[0] ?? null);
  // Actors: VESNA's has an email, DRAGUTIN's has none, ALEXEI has no actor at all.
  const pf = async (name: string, email: string | null) => (await owner<{ id: string }[]>`
    insert into performers (org_id, name, email, created_by) values (${ORG}, ${name}, ${email}, ${me}::uuid) returning id`)[0]?.id ?? '';
  const anika = await pf('Anika Rao', 'anika@cast.test');
  const ravi = await pf('Ravi Menon', null);
  await owner`insert into character_performers (character_id, performer_id, org_id, linked_by) values
    (${vesna}::uuid, ${anika}::uuid, ${ORG}, ${me}::uuid), (${drag}::uuid, ${ravi}::uuid, ${ORG}, ${me}::uuid)`;
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, scene_count, parse_profile, warnings, status)
    values (${ORG}, ${project}, 'winter-letters.pdf', ${'f'.repeat(64)}, 'pdf', '0.1.0', 3, 3, ${owner.json({ style: 'intext' } as never)}, ${owner.json([] as never)}, 'ready')
    returning id`;
  scriptId = s?.id ?? '';
  // Scene 1 and 2 share a slug, unnumbered (so the label tells them apart by page); scene 3 is numbered.
  const scenes: { slug: string; num: string | null; cast: [string, string, boolean][] }[] = [
    { slug: 'INT. WAR ROOM - NIGHT', num: null, cast: [[vesna, 'VESNA', true], [drag, 'DRAGUTIN MILOSAVLJEVIC', true], [narrator, 'NARRATOR', false]] },
    { slug: 'INT. WAR ROOM - NIGHT', num: null, cast: [[vesna, 'VESNA', true], [alexei, 'ALEXEI', true]] },
    { slug: 'EXT. HARBOUR - DAY', num: '14', cast: [[vesna, 'VESNA', true]] },
  ];
  for (let i = 0; i < scenes.length; i += 1) {
    const sc = scenes[i];
    if (sc === undefined) continue;
    const [row] = await owner<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug,
        int_ext, location_parts, time_of_day, body, boundary_rule_id, eighths, eighths_source, page_start, page_end, display_number)
      values (${ORG}, ${project}, ${scriptId}, ${i}, ${(i + 1) * 1000}, ${(KEYS[i] ?? '').slice(2)}, ${`sfp${i}`}, ${i}, ${sc.slug},
        ${sc.slug.startsWith('INT') ? 'INT' : 'EXT'}, ${owner.array(['PLACE'])}, ${sc.slug.endsWith('NIGHT') ? 'NIGHT' : 'DAY'}, ${`body ${i}`}, 'slug.intext.v1', ${6 + i}, 'measured', ${i + 1}, ${i + 1}, ${sc.num})
      returning id`;
    for (const [cid, cue, present] of sc.cast) {
      await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${ORG}, ${row?.id ?? ''}, ${cid}, ${cue}, true, ${present}, 1)`;
    }
  }
  await owner`update projects set archived_at = now() where id = ${shelved}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('what an event can name', () => {
  it('is the production\'s characters with their actors and costumes, and the current draft\'s scenes by key, labelled without positions', async () => {
    const r = await call('GET', `/v1/schedule/options?projectId=${project}`);
    expect(r.statusCode).toBe(200);
    const body = r.json() as { characters: { id: string; name: string; actors: string[]; costumes: { id: string }[] }[]; scenes: { key: string; label: string }[]; unkeyed: number };
    expect(body.characters.map((c) => c.name)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC', 'ALEXEI', 'NARRATOR']);
    expect(body.characters.find((c) => c.id === vesna)?.actors).toEqual(['Anika Rao']);
    expect(body.characters.find((c) => c.id === vesna)?.costumes.map((c) => c.id).sort()).toEqual([coat, tunic].sort());
    expect(body.scenes).toEqual([
      { key: KEYS[0], label: 'INT. WAR ROOM - NIGHT · page 1' },
      { key: KEYS[1], label: 'INT. WAR ROOM - NIGHT · page 2' },
      { key: KEYS[2], label: 'Sc 14 · EXT. HARBOUR - DAY' },
    ]);
    expect(body.unkeyed).toBe(0);
  });
  it('is not another organisation\'s', async () => {
    expect((await call('GET', `/v1/schedule/options?projectId=${project}`, undefined, 'them')).statusCode).toBe(404);
  });
});

describe('events', () => {
  let fitting = '';
  let day = '';
  it('adds a fitting for one character and that character\'s costumes, read back from the rows', async () => {
    const r = await call('POST', '/v1/schedule/events', {
      projectId: project, kind: 'fitting', date: '2027-01-06', startsAt: '10:00', endsAt: '11:30', place: 'Wardrobe room', characterId: vesna, costumeIds: [coat, tunic],
    });
    expect(r.statusCode).toBe(201);
    const e = r.json() as { id: string; character: { name: string; actors: string[] }; costumes: { id: string }[]; status: string; startsAt: string };
    fitting = e.id;
    expect(e.character).toEqual({ id: vesna, name: 'VESNA', actors: ['Anika Rao'] });
    expect(e.startsAt).toBe('10:00');
    expect(e.status).toBe('planned');
    const rows = await owner<{ costume_id: string }[]>`select costume_id from schedule_event_costumes where event_id = ${fitting} order by costume_id`;
    expect(rows.map((x) => x.costume_id)).toEqual([coat, tunic].sort());
  });
  it('refuses a costume of another character, and writes nothing', async () => {
    const before = await count('schedule_events');
    const r = await call('POST', '/v1/schedule/events', { projectId: project, kind: 'fitting', date: '2027-01-07', characterId: vesna, costumeIds: [dragCoat] });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Each costume must be one of this character\'s.' });
    expect(await count('schedule_events')).toBe(before);
  });
  it('refuses a fitting with no character, a character of another production, an end at its start or with no start, and a meeting with no title', async () => {
    const before = await count('schedule_events');
    const bad = [
      { projectId: project, kind: 'fitting', date: '2027-01-07' },
      { projectId: project, kind: 'fitting', date: '2027-01-07', characterId: elsewhere },
      // 0159: an end EQUAL to the start is refused (zero length and 24 hours read the same); an earlier one is the next day.
      { projectId: project, kind: 'shoot', date: '2027-01-07', startsAt: '09:00', endsAt: '09:00' },
      { projectId: project, kind: 'shoot', date: '2027-01-07', endsAt: '09:00' },
      { projectId: project, kind: 'shoot', date: '2027-02-30' },
      { projectId: project, kind: 'other', date: '2027-01-07' },
      { projectId: project, kind: 'shoot', date: '2027-01-07', characterId: vesna },
      { projectId: project, kind: 'shoot', date: '2027-01-07', colour: 'red' },
      // A NUL reached the text column and came back 500 (22021).
      { projectId: project, kind: 'other', date: '2027-01-07', title: 'Look\u0000review' },
    ];
    for (const b of bad) expect((await call('POST', '/v1/schedule/events', b)).statusCode, JSON.stringify(b)).toBe(400);
    expect(await count('schedule_events')).toBe(before);
    const same = await call('POST', '/v1/schedule/events', { projectId: project, kind: 'shoot', date: '2027-01-07', startsAt: '09:00', endsAt: '09:00' });
    expect(same.json()).toEqual({ error: 'A shoot can end after midnight; it cannot end at the minute it starts.' });
  });
  it('keeps a night shoot: a wrap earlier than the general call is the next day (0159)', async () => {
    const r = await call('POST', '/v1/schedule/events', { projectId: project, kind: 'shoot', date: '2027-01-07', startsAt: '18:00', endsAt: '02:00' });
    expect(r.statusCode, r.body).toBe(201);
    const e = r.json() as { id: string; startsAt: string; endsAt: string };
    expect([e.startsAt, e.endsAt]).toEqual(['18:00', '02:00']);
    // Moving only the call, the kept wrap is judged against it: equal is refused, and nothing changes.
    const moved = await call('PATCH', `/v1/schedule/events/${e.id}`, { startsAt: '02:00' });
    expect(moved.statusCode, moved.body).toBe(400);
    const [kept] = await owner<{ starts: string; ends: string }[]>`select starts_at::text as starts, ends_at::text as ends from schedule_events where id = ${e.id}`;
    expect(kept).toEqual({ starts: '18:00:00', ends: '02:00:00' });
    // Not a day the later tests count.
    await owner`delete from schedule_events where id = ${e.id}`;
  });
  it('adds a shoot day with scenes of the current draft in the day\'s order, and refuses a row id or a scene it does not have', async () => {
    const r = await call('POST', '/v1/schedule/events', {
      projectId: project, kind: 'shoot', date: '2027-01-10', startsAt: '07:00', place: 'Studio 4', scenes: [KEYS[1], KEYS[0]],
    });
    expect(r.statusCode).toBe(201);
    day = (r.json() as { id: string }).id;
    const rows = await owner<{ scene_key: string; scene_label: string; sort: number }[]>`
      select scene_key, scene_label, sort from schedule_event_scenes where event_id = ${day} order by sort`;
    expect(rows).toEqual([
      { scene_key: KEYS[1], scene_label: 'INT. WAR ROOM - NIGHT · page 2', sort: 0 },
      { scene_key: KEYS[0], scene_label: 'INT. WAR ROOM - NIGHT · page 1', sort: 1 },
    ]);
    const before = await count('schedule_events');
    expect((await call('POST', '/v1/schedule/events', { projectId: project, kind: 'shoot', date: '2027-01-11', scenes: ['f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'] })).statusCode).toBe(400);
    expect((await call('POST', '/v1/schedule/events', { projectId: project, kind: 'shoot', date: '2027-01-11', scenes: [`p:${'9'.repeat(32)}`] })).statusCode).toBe(400);
    expect(await count('schedule_events')).toBe(before);
  });
  it('adds a meeting with a title', async () => {
    const r = await call('POST', '/v1/schedule/events', { projectId: project, kind: 'other', date: '2027-01-05', title: 'Look review with the director' });
    expect(r.statusCode).toBe(201);
  });
  it('moves a date, marks one done, and lists by date, by character and in a range', async () => {
    const moved = await call('PATCH', `/v1/schedule/events/${fitting}`, { date: '2027-01-08', status: 'done' });
    expect(moved.statusCode).toBe(200);
    const [row] = await owner<{ on_date: string; status: string }[]>`select to_char(on_date, 'YYYY-MM-DD') as on_date, status from schedule_events where id = ${fitting}`;
    expect(row).toEqual({ on_date: '2027-01-08', status: 'done' });
    const all = (await call('GET', `/v1/schedule?projectId=${project}`)).json() as { events: { id: string; date: string; kind: string }[] };
    expect(all.events.map((e) => e.date)).toEqual([...all.events.map((e) => e.date)].sort());
    expect(all.events).toHaveLength(3);
    const hers = (await call('GET', `/v1/schedule?projectId=${project}&characterId=${vesna}`)).json() as { events: { id: string }[] };
    expect(hers.events.map((e) => e.id)).toEqual([fitting]);
    const range = (await call('GET', `/v1/schedule?projectId=${project}&from=2027-01-09&to=2027-01-31`)).json() as { events: { id: string }[] };
    expect(range.events.map((e) => e.id)).toEqual([day]);
    // A backwards range is a mistake, not an empty calendar.
    const backwards = await call('GET', `/v1/schedule?projectId=${project}&from=2027-01-31&to=2027-01-09`);
    expect([backwards.statusCode, (backwards.json() as { error: string }).error]).toEqual([400, 'from comes on or before to']);
  });
  it('changing a fitting\'s character clears the costumes, which were the other character\'s', async () => {
    const r = await call('PATCH', `/v1/schedule/events/${fitting}`, { characterId: drag });
    expect(r.statusCode).toBe(200);
    expect((r.json() as { costumes: unknown[] }).costumes).toEqual([]);
    expect(await owner`select 1 from schedule_event_costumes where event_id = ${fitting}`).toHaveLength(0);
    const back = await call('PATCH', `/v1/schedule/events/${fitting}`, { characterId: vesna, costumeIds: [coat] });
    expect((back.json() as { costumes: { id: string }[] }).costumes.map((c) => c.id)).toEqual([coat]);
  });
  it('refuses a change of kind', async () => {
    expect((await call('PATCH', `/v1/schedule/events/${day}`, { kind: 'fitting' })).statusCode).toBe(400);
  });
  it('sums the brief\'s planned shoot days against the scheduled ones, and finds the first scheduled fitting', async () => {
    const s = (await call('GET', `/v1/schedule/summary?projectId=${project}`)).json();
    expect(s).toEqual({
      plannedShootDays: 12, scheduledShootDays: 1, plannedFirstFitting: '2027-01-04',
      firstFitting: { date: '2027-01-08', eventId: fitting, characterName: 'VESNA' },
    });
  });

  describe('the call sheet', () => {
    it('is derived: the day\'s scenes, the cast present in them, each actor, and each costume made for those scenes', async () => {
      const r = await call('GET', `/v1/call-sheets/${day}`);
      expect(r.statusCode).toBe(200);
      const s = r.json() as {
        scenes: { key: string; resolved: boolean; eighths: number | null; intExt: string | null }[];
        cast: { characterId: string; name: string; sceneKeys: string[]; actors: { name: string; hasEmail: boolean }[]; costumes: { id: string }[] }[];
        voiceOnly: { name: string }[]; sheet: { id: string | null };
      };
      expect(s.scenes.map((x) => [x.key, x.resolved, x.eighths, x.intExt])).toEqual([[KEYS[1], true, 7, 'INT'], [KEYS[0], true, 6, 'INT']]);
      expect(s.cast.map((c) => c.name)).toEqual(['VESNA', 'ALEXEI', 'DRAGUTIN MILOSAVLJEVIC']);
      const v = s.cast.find((c) => c.characterId === vesna);
      expect(v?.sceneKeys.sort()).toEqual([KEYS[0], KEYS[1]].sort());
      expect(v?.actors).toEqual([{ id: expect.any(String), name: 'Anika Rao', hasEmail: true }]);
      expect(v?.costumes.map((c) => c.id).sort()).toEqual([coat, tunic].sort());
      expect(s.cast.find((c) => c.characterId === drag)?.actors).toEqual([{ id: expect.any(String), name: 'Ravi Menon', hasEmail: false }]);
      expect(s.cast.find((c) => c.characterId === alexei)?.actors).toEqual([]);
      // A voice the scene only hears is not called to set, and is still listed.
      expect(s.voiceOnly.map((x) => x.name)).toEqual(['NARRATOR']);
      // Nothing was added to it yet, so no sheet row exists.
      expect(s.sheet.id).toBeNull();
      expect(await count('call_sheets')).toBe(0);
    });
    it('keeps the team\'s notes and a character\'s own call, and refuses a call for someone not in the day\'s scenes', async () => {
      const ok = await call('PUT', `/v1/call-sheets/${day}`, {
        notes: 'Breakfast from 06:30', calls: [{ characterId: vesna, callTime: '06:15', notes: 'Straight to wardrobe' }, { characterId: drag, callTime: null, notes: null }],
      });
      expect(ok.statusCode).toBe(200);
      const rows = await owner<{ character_id: string; call_time: string; notes: string }[]>`
        select c.character_id, c.call_time::text as call_time, c.notes from call_sheet_calls c join call_sheets s on s.id = c.sheet_id where s.event_id = ${day}`;
      // A call that says nothing is no row.
      expect(rows).toEqual([{ character_id: vesna, call_time: '06:15:00', notes: 'Straight to wardrobe' }]);
      expect((await owner<{ notes: string }[]>`select notes from call_sheets where event_id = ${day}`)[0]?.notes).toBe('Breakfast from 06:30');
      const bad = await call('PUT', `/v1/call-sheets/${day}`, { calls: [{ characterId: narrator, callTime: '07:00' }] });
      expect(bad.statusCode).toBe(400);
      expect(await owner`select 1 from call_sheet_calls c join call_sheets s on s.id = c.sheet_id where s.event_id = ${day}`).toHaveLength(1);
    });
    it('sends to each actor with an email, and records the ones it could not reach and why', async () => {
      const before = await count('mail_outbox');
      const r = await call('POST', `/v1/call-sheets/${day}/send`);
      expect(r.statusCode, r.body).toBe(201);
      expect(r.json()).toMatchObject({ queued: 1, unsent: 2 });
      expect(await count('mail_outbox')).toBe(before + 1);
      const sends = await owner<{ character_name: string; performer_name: string | null; to_email: string | null; outcome: string }[]>`
        select s.character_name, s.performer_name, s.to_email, s.outcome from call_sheet_sends s join call_sheets c on c.id = s.sheet_id
        where c.event_id = ${day} order by s.character_name`;
      expect(sends).toEqual([
        { character_name: 'ALEXEI', performer_name: null, to_email: null, outcome: 'no_actor' },
        { character_name: 'DRAGUTIN MILOSAVLJEVIC', performer_name: 'Ravi Menon', to_email: null, outcome: 'no_email' },
        { character_name: 'VESNA', performer_name: 'Anika Rao', to_email: 'anika@cast.test', outcome: 'queued' },
      ]);
      const [mail] = await owner<{ to_email: string; subject: string; text_body: string }[]>`
        select to_email, subject, text_body from mail_outbox where org_id = ${ORG} order by created_at desc limit 1`;
      expect(mail?.to_email).toBe('anika@cast.test');
      expect(mail?.subject).toContain('Winter Letters');
      expect(mail?.text_body).toContain('06:15');
      expect(mail?.text_body).toContain('Greatcoat');
      const sheet = (await call('GET', `/v1/call-sheets/${day}`)).json() as { sends: { rows: { outcome: string; mail: { label: string } | null }[] }[] };
      expect(sheet.sends).toHaveLength(1);
      expect(sheet.sends[0]?.rows.find((x) => x.outcome === 'queued')?.mail?.label).toBe('Not sent — email is not set up yet');
      const list = (await call('GET', `/v1/call-sheets?projectId=${project}`)).json() as { sheets: { day: { id: string }; cast: number | null; lastSent: { queued: number; unsent: number } | null }[] };
      expect(list.sheets.map((x) => [x.day.id, x.cast, x.lastSent?.queued, x.lastSent?.unsent])).toEqual([[day, 3, 1, 2]]);
    });
    it('refuses a second send straight after the first — a double click mailed every actor twice — and writes nothing', async () => {
      const mails = await count('mail_outbox');
      const sends = await count('call_sheet_sends');
      const again = await call('POST', `/v1/call-sheets/${day}/send`);
      expect([again.statusCode, (again.json() as { error: string }).error])
        .toEqual([409, `This call sheet was sent less than ${RESEND_SECONDS} seconds ago — see below who it reached before sending it again.`]);
      expect(await count('mail_outbox')).toBe(mails);
      expect(await count('call_sheet_sends')).toBe(sends);
      // Two at once: one batch, never two.
      await owner`update call_sheet_sends set sent_at = sent_at - interval '1 hour' where org_id = ${ORG}`;
      const both = await Promise.all([call('POST', `/v1/call-sheets/${day}/send`), call('POST', `/v1/call-sheets/${day}/send`)]);
      expect(both.map((r) => r.statusCode).sort()).toEqual([201, 409]);
      expect(await count('mail_outbox')).toBe(mails + 1);
    });
    it('shows a scene a later draft no longer has, by the label it was picked by, instead of dropping it', async () => {
      await owner`delete from scenes where fingerprint = ${(KEYS[0] ?? '').slice(2)}`;
      const s = (await call('GET', `/v1/call-sheets/${day}`)).json() as { scenes: { key: string; label: string; resolved: boolean }[]; cast: { name: string }[] };
      expect(s.scenes.map((x) => [x.key, x.label, x.resolved])).toEqual([[KEYS[1], 'INT. WAR ROOM - NIGHT', true], [KEYS[0], 'INT. WAR ROOM - NIGHT · page 1', false]]);
      // The cast is the scenes the draft still has: DRAGUTIN was only in the one that went.
      expect(s.cast.map((c) => c.name)).toEqual(['ALEXEI', 'VESNA']);
    });
  });

  it('refuses every write to an archived production, and writes nothing', async () => {
    const before = await count('schedule_events');
    const r = await call('POST', '/v1/schedule/events', { projectId: shelved, kind: 'other', date: '2027-01-05', title: 'Wrap party' });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: ARCHIVED });
    expect(await count('schedule_events')).toBe(before);
  });
  it('is invisible to another organisation', async () => {
    expect((await call('GET', `/v1/schedule?projectId=${project}`, undefined, 'them')).statusCode).toBe(404);
    expect((await call('GET', `/v1/call-sheets/${day}`, undefined, 'them')).statusCode).toBe(404);
    expect((await call('PATCH', `/v1/schedule/events/${day}`, { place: 'Elsewhere' }, 'them')).statusCode).toBe(404);
  });
  it('removes an event, and its call sheet with it', async () => {
    expect((await call('DELETE', `/v1/schedule/events/${day}`)).statusCode).toBe(204);
    expect(await owner`select 1 from schedule_events where id = ${day}`).toHaveLength(0);
    expect(await owner`select 1 from call_sheets where event_id = ${day}`).toHaveLength(0);
  });
});
