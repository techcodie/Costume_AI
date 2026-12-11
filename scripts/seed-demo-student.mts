/**
 * THE STUDENT DEMO STUDIO — a class's studio filled with sample data, so the
 * students section can be shown with every screen filled (the students section
 * as preview36 draws it, 23–24 November 2026).
 *
 * `scripts/demo-login.mts` calls this when DEMO_STUDENT_EMAIL is set. A
 * student who signs up gets a studio of their own (apps/api/src/accounts/
 * roles.ts `OWN_ORGANISATION`); this is that studio as a class would fill it:
 * an invented teacher who set the assignments and two invented classmates,
 * all marked "(demo)", and the whole org `source = 'demo'` so every screen
 * says it is sample data (DemoBanner), exactly as the designer demo does.
 *
 * What it fills, one row family per student screen:
 *
 *   Assignments    five published by the teacher: not started (two), in
 *                  progress (with a draft, its parsed scenes and a scene plan —
 *                  added by `seedStudentDraft`), submitted, and graded with
 *                  written feedback
 *   Chat           a direct thread with the teacher, the class's group thread,
 *                  and the graded submission's own thread
 *   Community      three groups with members, posts (one with a picture),
 *                  comments and likes
 *   Fashion Laws   ten laws, each with its OFFICIAL source and no summary —
 *                  a summary is written by a person (0108), so none is invented
 *   Prints/Styles  the student's own, one of each shared with the class, and
 *                  two a classmate shared
 *   Closet         five garments with pictures
 *   Moodboard      two study boards with pins
 *   My Gallery     three pictures, "My work" and "Inspiration"
 *
 * Every picture is drawn by scripts/demo-art.mts — an illustration, never a
 * photograph — and every name in a scene is the anonymised corpus vocabulary
 * (VESNA, DRAGUTIN MILOSAVLJEVIC), never real script material.
 *
 * IDEMPOTENT: the studio, its people and memberships are upserts; the sample
 * content is written once, skipped as a whole once any assignment exists.
 */
import { createHash } from 'node:crypto';

import postgres from 'postgres';

import { parseDraft, type DraftLine } from '@costume/api/dist/students/draft.js';

import { fabricCard, garmentCard, hex, idCard, moodTile, swatchTile, type Look } from './demo-art.mts';

/** Fixed ids, like scripts/seed.mts's DEV: a second run finds the same studio. */
export const STUDENT_DEMO = {
  orgId: 'dec0de00-0000-4000-8000-000000000101',
  projectId: 'dec0de00-0000-4000-8000-000000000103',
  orgName: 'Demo class studio',
  projectTitle: 'Class project: Monsoon short',
  school: 'Kalakriti Institute of Design (demo)',
  programme: 'BDes Costume Design · Semester 5',
  teacher: { email: 'tara.menon@demo.example', name: 'Prof. Tara Menon (demo)' },
  classmates: [
    { email: 'kabir.sen@demo.example', name: 'Kabir Sen (demo)', programme: 'BDes Costume Design · Semester 6' },
    { email: 'riya.das@demo.example', name: 'Riya Das (demo)', programme: 'BDes Textile Design · Semester 3' },
  ],
} as const;

export interface StudentStorage { put(key: string, bytes: Uint8Array, type: string): Promise<void> }
type KeyFor = (orgId: string, projectId: string, sha: string) => string;

/**
 * The class studio, its production and its people — the rows the demo
 * student's membership needs before the student can be made a member.
 * Returns the teacher's and classmates' user ids.
 */
export async function seedStudentStudio(sql: postgres.Sql): Promise<{ teacher: string; classmates: string[] }> {
  return sql.begin(async (tx) => {
    // The marker with the org itself: no window in which the studio exists unmarked.
    await tx`insert into orgs (id, org_id, name, source) values (${STUDENT_DEMO.orgId}::uuid, ${STUDENT_DEMO.orgId}::uuid, ${STUDENT_DEMO.orgName}, 'demo')
      on conflict (id) do update set source = 'demo'`;
    await tx`insert into projects (id, org_id, title, production_house, format)
      values (${STUDENT_DEMO.projectId}::uuid, ${STUDENT_DEMO.orgId}::uuid, ${STUDENT_DEMO.projectTitle}, ${STUDENT_DEMO.school}, 'Short Film')
      on conflict (id) do nothing`;
    const person = async (email: string, name: string, role: 'designer' | 'viewer'): Promise<string> => {
      await tx`insert into users (email, display_name) values (${email}, ${name}) on conflict (email) do nothing`;
      const [u] = await tx<{ id: string }[]>`select id::text from users where lower(email) = ${email}`;
      if (u === undefined) throw new Error(`the demo person ${email} could not be made`);
      await tx`insert into memberships (org_id, user_id, role) values (${STUDENT_DEMO.orgId}::uuid, ${u.id}::uuid, ${role}) on conflict (org_id, user_id) do nothing`;
      return u.id;
    };
    const teacher = await person(STUDENT_DEMO.teacher.email, STUDENT_DEMO.teacher.name, 'designer');
    const classmates: string[] = [];
    for (const c of STUDENT_DEMO.classmates) {
      const id = await person(c.email, c.name, 'designer');
      classmates.push(id);
      await tx`insert into member_profiles (org_id, user_id, school, programme) values (${STUDENT_DEMO.orgId}::uuid, ${id}::uuid, ${STUDENT_DEMO.school}, ${c.programme})
        on conflict (org_id, user_id) do nothing`;
    }
    return { teacher, classmates };
  }) as unknown as Promise<{ teacher: string; classmates: string[] }>;
}

/** Ten laws with official sources (the same list as the designer demo's tier M). No summaries: a person writes those. */
const LAWS: readonly (readonly [string, string, readonly string[], number, string])[] = [
  ['The Designs Act, 2000', 'india', ['ip'], 2000, 'https://www.indiacode.nic.in/'],
  ['The Copyright Act, 1957', 'india', ['ip'], 1957, 'https://www.indiacode.nic.in/'],
  ['The Trade Marks Act, 1999', 'india', ['ip'], 1999, 'https://www.indiacode.nic.in/'],
  ['The Geographical Indications of Goods (Registration and Protection) Act, 1999', 'india', ['ip', 'heritage'], 1999, 'https://www.indiacode.nic.in/'],
  ['The Code on Wages, 2019', 'india', ['labor'], 2019, 'https://www.indiacode.nic.in/'],
  ['The Legal Metrology (Packaged Commodities) Rules, 2011', 'india', ['labelling'], 2011, 'https://www.indiacode.nic.in/'],
  ['Regulation (EU) No 1007/2011 on textile fibre names and labelling', 'eu', ['labelling'], 2011, 'https://eur-lex.europa.eu/eli/reg/2011/1007/oj'],
  ['Berne Convention for the Protection of Literary and Artistic Works', 'international', ['ip'], 1886, 'https://www.wipo.int/treaties/en/ip/berne/'],
  ['Hague Agreement Concerning the International Registration of Industrial Designs', 'international', ['ip'], 1925, 'https://www.wipo.int/treaties/en/registration/hague/'],
  ['Textile Fiber Products Identification Act', 'usa', ['labelling', 'trade'], 1958, 'https://www.ftc.gov/legal-library/browse/statutes/textile-fiber-products-identification-act'],
];

/** The in-progress assignment's title, so `seedStudentDraft` finds it by name rather than by position. */
export const DRAFT_ASSIGNMENT = '1920s period piece — character sheet';

/**
 * The sample content of the student's screens. Written once: skipped as a
 * whole when the studio already holds an assignment.
 */
export async function seedStudentContent(
  sql: postgres.Sql,
  storage: StudentStorage,
  storageKeyFor: KeyFor,
  people: { student: string; teacher: string; classmates: string[] },
  log: (line: string) => void,
): Promise<void> {
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from assignments where org_id = ${STUDENT_DEMO.orgId}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log('  student studio  sample content already present — not re-seeded'); return; }
  const { student, teacher } = people;
  const [kabir, riya] = people.classmates;
  if (kabir === undefined || riya === undefined) throw new Error('impossible: the two demo classmates were not made');

  // Pictures first, outside the transaction: storage is not transactional, and a put is idempotent by its sha.
  const put = async (bytes: Buffer): Promise<{ sha: string; key: string; size: number }> => {
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = storageKeyFor(STUDENT_DEMO.orgId, STUDENT_DEMO.projectId, sha);
    await storage.put(key, new Uint8Array(bytes), 'image/png');
    return { sha, key, size: bytes.length };
  };
  const look = (garment: Look['garment'], cloth: string, trim?: string, weave?: Look['weave']): Look =>
    ({ garment, cloth: hex(cloth), ...(trim === undefined ? {} : { trim: hex(trim) }), ...(weave === undefined ? {} : { weave }) });
  const art = {
    toile: await put(garmentCard(look('dress', '#e8dcc2', '#8a5a3c', 'linen'))),
    border: await put(swatchTile(hex('#c9822a'), 'zari', hex('#7a1f29'))),
    ikat: await put(fabricCard(hex('#1f3b5a'), 'check', hex('#e7b95b'))),
    buti: await put(fabricCard(hex('#efe1c4'), 'plain', hex('#7a1f29'))),
    madras: await put(swatchTile(hex('#4a5d3f'), 'check', hex('#c9a35a'))),
    walkingSuit: await put(garmentCard(look('spencer', '#4a2a3a', '#c8a14a', 'velvet'))),
    angrakha: await put(garmentCard(look('kurta', '#e9d7b4', '#7a1f29'))),
    blazer: await put(garmentCard(look('jacket', '#3a3f46'))),
    kurta: await put(garmentCard(look('kurta', '#1f3b5a', '#c9a35a'))),
    dress: await put(garmentCard(look('dress', '#e8dcc2', '#8a5a3c', 'linen'))),
    sandals: await put(swatchTile(hex('#3d2b1f'), 'plain', hex('#c48a2c'))),
    cuff: await put(swatchTile(hex('#c48a2c'), 'silk', hex('#fffdf5'))),
    mood: [
      await put(moodTile([hex('#4a2a3a'), hex('#c8a14a'), hex('#e9d7b4')], look('spencer', '#4a2a3a', '#c8a14a', 'velvet'))),
      await put(moodTile([hex('#26394f'), hex('#7a1f2a'), hex('#e8dcc2')], look('coat', '#26394f', '#7a1f2a'))),
      await put(moodTile([hex('#5e2a4a'), hex('#c8a14a'), hex('#efe1c4')], look('gown', '#5e2a4a', '#c8a14a', 'silk'))),
      await put(moodTile([hex('#3b2f2a'), hex('#a3865a'), hex('#e8dcc2')], look('greatcoat', '#3b2f2a'))),
      await put(moodTile([hex('#1f3b5a'), hex('#9fb4c7'), hex('#e7b95b')], look('raincoat', '#1f3b5a', '#e7b95b'))),
      await put(moodTile([hex('#2e6b6b'), hex('#c48a2c'), hex('#fffdf5')], look('kurta', '#2e6b6b', '#c48a2c'))),
      await put(moodTile([hex('#2b3a4a'), hex('#d8c7a1'), hex('#8a6a3a')], look('tee', '#2b3a4a'))),
    ],
    gallery: [
      await put(garmentCard(look('sherwani', '#7a1f29', '#c8a14a', 'zari'))),
      await put(garmentCard(look('gown', '#26394f', '#c8a14a', 'silk'))),
      await put(garmentCard(look('raincoat', '#1f3b5a', '#e7b95b'))),
    ],
  };

  const today = new Date();
  const day = (offset: number): string => new Date(today.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  const O = STUDENT_DEMO.orgId;
  await sql.begin(async (tx) => {
    await tx`insert into member_profiles (org_id, user_id, school, programme) values (${O}::uuid, ${student}::uuid, ${STUDENT_DEMO.school}, ${STUDENT_DEMO.programme})
      on conflict (org_id, user_id) do nothing`;

    /* ── Assignments: set by the teacher, every status a student meets ── */
    const A = async (title: string, subject: string, marks: number, due: string, instructions: string): Promise<string> => {
      const [r] = await tx<{ id: string }[]>`insert into assignments (org_id, title, subject, marks, due_on, published_at, instructions, created_by)
        values (${O}::uuid, ${title}, ${subject}, ${marks}, ${due}, now() - interval '20 days', ${instructions}, ${teacher}::uuid) returning id`;
      if (r === undefined) throw new Error(`the assignment "${title}" was not written`);
      return r.id;
    };
    const inProgress = await A(DRAFT_ASSIGNMENT, 'Semester 5 · Costume history', 30, day(12),
      'Break the script down, decide each character’s costume changes scene by scene, and note period-accurate garments. No AI tools for this assignment.');
    await A('Monsoon short — costume breakdown', 'Semester 5 · Film costume', 20, day(19),
      'A contemporary city in the rains. Show how weather drives costume changes and continuity.');
    await A('Period short — draft script', 'Semester 5 · Screen design', 40, day(26),
      'Write a three-to-five scene draft for a period short and plan the costumes.');
    const submitted = await A('Sustainable capsule — six looks', 'Semester 5 · Sustainable design', 25, day(5),
      'An upcycled capsule for one character across six scenes.');
    const graded = await A('Character colour story', 'Semester 5 · Design studio', 30, day(-9),
      'One character, three acts: a palette for each and the reason it changes.');
    await tx`insert into assignment_submissions (org_id, assignment_id, student_id, status) values (${O}::uuid, ${inProgress}::uuid, ${student}::uuid, 'in_progress')`;
    await tx`insert into assignment_submissions (org_id, assignment_id, student_id, status, project_id, submitted_at)
      values (${O}::uuid, ${submitted}::uuid, ${student}::uuid, 'submitted', ${STUDENT_DEMO.projectId}::uuid, now() - interval '1 day')`;
    const [gradedSub] = await tx<{ id: string }[]>`insert into assignment_submissions (org_id, assignment_id, student_id, status, project_id, submitted_at, grade, feedback, graded_by, graded_at)
      values (${O}::uuid, ${graded}::uuid, ${student}::uuid, 'graded', ${STUDENT_DEMO.projectId}::uuid, now() - interval '11 days', '26/30',
        'A clear palette logic across the three acts. Push the contrast in the market scene — the saffron and the indigo sit too close in value.',
        ${teacher}::uuid, now() - interval '8 days') returning id`;
    // A classmate's work on the same assignments, so the teacher's side has submissions too.
    await tx`insert into assignment_submissions (org_id, assignment_id, student_id, status, project_id, submitted_at)
      values (${O}::uuid, ${graded}::uuid, ${kabir}::uuid, 'submitted', ${STUDENT_DEMO.projectId}::uuid, now() - interval '10 days')`;

    /* ── Chat ── */
    const [a, b] = [student, teacher].sort();
    const [dm] = await tx<{ id: string }[]>`insert into message_threads (org_id, kind, direct_a, direct_b, created_by)
      values (${O}::uuid, 'direct', ${a ?? ''}::uuid, ${b ?? ''}::uuid, ${teacher}::uuid) returning id`;
    const [crit] = await tx<{ id: string }[]>`insert into message_threads (org_id, kind, title, created_by) values (${O}::uuid, 'group', 'Semester 5 crit', ${teacher}::uuid) returning id`;
    const [feedbackThread] = await tx<{ id: string }[]>`insert into message_threads (org_id, kind, submission_id, created_by)
      values (${O}::uuid, 'assignment', ${gradedSub?.id ?? ''}::uuid, ${teacher}::uuid) returning id`;
    const M = async (thread: string | undefined, body: string, by: string, minutesAgo: number): Promise<void> => {
      await tx`insert into messages (org_id, thread_id, body, created_by, created_at)
        values (${O}::uuid, ${thread ?? ''}::uuid, ${body}, ${by}::uuid, now() - make_interval(mins => ${minutesAgo}))`;
    };
    await M(dm?.id, 'Your scene list for the period piece is coming along. Remember the brief: no AI tools for this one.', teacher, 300);
    await M(dm?.id, 'Understood. I will plan the rooftop scene tonight.', student, 280);
    await M(dm?.id, 'Good. Bring your swatches to Thursday’s crit.', teacher, 45);
    await M(crit?.id, 'Crit moved to 4 pm on Thursday — bring your toiles.', teacher, 1500);
    await M(crit?.id, 'Can someone share the list of fabric shops from last week?', riya, 600);
    await M(crit?.id, 'Posted it in the Print & textile club.', kabir, 590);
    await M(feedbackThread?.id, 'Graded — my notes are on the submission. Ask me anything about the market scene.', teacher, 11_520);
    // The student has read their direct thread up to the reply; the teacher's last line is unread.
    await tx`insert into message_reads (thread_id, user_id, org_id, last_read_at) values (${dm?.id ?? ''}::uuid, ${student}::uuid, ${O}::uuid, now() - interval '270 minutes')`;
    await tx`insert into message_reads (thread_id, user_id, org_id, last_read_at) values (${feedbackThread?.id ?? ''}::uuid, ${student}::uuid, ${O}::uuid, now())`;

    /* ── Community ── */
    const G = async (name: string, description: string, members: readonly string[]): Promise<string> => {
      const [g] = await tx<{ id: string }[]>`insert into community_groups (org_id, name, description, created_by) values (${O}::uuid, ${name}, ${description}, ${teacher}::uuid) returning id`;
      for (const u of members) await tx`insert into group_members (group_id, user_id, org_id) values (${g?.id ?? ''}::uuid, ${u}::uuid, ${O}::uuid)`;
      return g?.id ?? '';
    };
    const history = await G('Dress history circle', 'Periods, sources and silhouettes — a crit every week.', [student, kabir, riya, teacher]);
    const tailoring = await G('Pattern & tailoring room', 'Construction questions, toiles and fittings.', [student, kabir]);
    const prints = await G('Print & textile club', 'Block prints, weaves and dyes from every region.', [kabir, riya]);
    const P = async (group: string, kind: string, body: string, by: string, hoursAgo: number, image?: { sha: string; key: string; size: number }): Promise<string> => {
      const [p] = await tx<{ id: string }[]>`insert into community_posts (org_id, group_id, kind, body, created_by, created_at,
          image_storage_key, image_sha256, image_media_type, image_byte_size)
        values (${O}::uuid, ${group}::uuid, ${kind}, ${body}, ${by}::uuid, now() - make_interval(hours => ${hoursAgo}),
          ${image?.key ?? null}, ${image?.sha ?? null}, ${image === undefined ? null : 'image/png'}, ${image?.size ?? null}) returning id`;
      return p?.id ?? '';
    };
    const showcase = await P(history, 'showcase', 'Final toile for my Edwardian walking skirt — the hem finally hangs straight. Feedback welcome.', kabir, 2, art.toile);
    const question = await P(tailoring, 'question', 'Has anyone pad-stitched a collar on handloom khadi? The slub keeps showing through the canvas.', riya, 5);
    const notice = await P(history, 'discussion', 'For Thursday: bring one primary source for your period — a photograph, a fashion plate or a catalogue page.', teacher, 26);
    await P(prints, 'showcase', 'Fabric shops from last week’s walk, with what each stocks, are pinned in the class library.', kabir, 30);
    await tx`insert into post_comments (org_id, post_id, body, created_by) values
      (${O}::uuid, ${showcase}::uuid, 'The hem is lovely. Did you weight it?', ${student}::uuid),
      (${O}::uuid, ${question}::uuid, 'Try a cotton organdy interlining instead of fusible — it stays crisp and lets the khadi breathe.', ${teacher}::uuid),
      (${O}::uuid, ${notice}::uuid, 'Can a museum catalogue page count?', ${riya}::uuid)`;
    for (const [post, who] of [[showcase, student], [showcase, riya], [showcase, teacher], [question, kabir], [notice, student]] as const) {
      await tx`insert into post_reactions (post_id, user_id, org_id) values (${post}::uuid, ${who}::uuid, ${O}::uuid)`;
    }

    /* ── Fashion Laws ── */
    for (const [title, jurisdiction, topics, year, url] of LAWS) {
      await tx`insert into law_articles (org_id, title, jurisdiction, topics, year, source_url, created_by)
        values (${O}::uuid, ${title}, ${jurisdiction}, ${`{${topics.join(',')}}`}::text[], ${year}, ${url}, ${teacher}::uuid)`;
    }

    /* ── Prints, Styles and Closet (library_items), with their pictures ── */
    const L = async (row: { library: string; title: string; by: string; shared?: boolean; technique?: string; era?: string; region?: string;
      category?: string; brand?: string; year?: number; note?: string; img: { sha: string; key: string; size: number } }): Promise<void> => {
      await tx`insert into library_items (org_id, library, title, technique, era, region, category, brand, year, note, shared, created_by,
          storage_key, sha256, media_type, byte_size)
        values (${O}::uuid, ${row.library}, ${row.title}, ${row.technique ?? null}, ${row.era ?? null}, ${row.region ?? null}, ${row.category ?? null},
          ${row.brand ?? null}, ${row.year ?? null}, ${row.note ?? null}, ${row.shared ?? false}, ${row.by}::uuid,
          ${row.img.key}, ${row.img.sha}, 'image/png', ${row.img.size})`;
    };
    await L({ library: 'print', title: 'Saffron jaal border', technique: 'Hand block', era: 'Contemporary', shared: true, by: student, img: art.border });
    await L({ library: 'print', title: 'Indigo ikat stripe', technique: 'Resist dye', era: '19th century', by: student, img: art.ikat });
    await L({ library: 'print', title: 'Bagru-style buti', technique: 'Hand block', era: 'Traditional', shared: true, by: riya, img: art.buti });
    await L({ library: 'print', title: 'Madras check', technique: 'Woven', era: '20th century', shared: true, by: kabir, img: art.madras });
    await L({ library: 'style', title: 'Edwardian walking suit', era: '1900s', region: 'Britain', by: student, img: art.walkingSuit });
    await L({ library: 'style', title: 'Angrakha study', era: '18th century', region: 'Rajasthan', shared: true, by: student, img: art.angrakha });
    await L({ library: 'closet', title: 'Thrifted wool blazer', category: 'outerwear', year: 2019, note: 'Size L. Vintage, formal.', by: student, img: art.blazer });
    await L({ library: 'closet', title: 'Indigo cotton kurta', category: 'top', year: 2023, note: 'Size M. Everyday.', by: student, img: art.kurta });
    await L({ library: 'closet', title: 'Linen midi dress', category: 'dress', year: 2022, note: 'Size S. Summer, cream.', by: student, img: art.dress });
    await L({ library: 'closet', title: 'Kolhapuri sandals', category: 'footwear', brand: 'Handmade', note: 'UK 6. Leather.', by: student, img: art.sandals });
    await L({ library: 'closet', title: 'Brass cuff', category: 'accessory', note: 'Jewellery.', by: student, img: art.cuff });

    /* ── Moodboard: the student's study boards (0085), with pins ── */
    const B = async (name: string, brief: string, keywords: readonly string[], pins: readonly { sha: string; key: string; size: number }[]): Promise<void> => {
      const [board] = await tx<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, name, brief, keywords, created_by)
        values (${O}::uuid, ${STUDENT_DEMO.projectId}::uuid, 'study', ${name}, ${brief}, ${tx.array([...keywords])}::text[], ${student}::uuid) returning id`;
      for (const pin of pins) {
        await tx`insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
          values (${O}::uuid, ${board?.id ?? ''}::uuid, ${pin.key}, ${pin.sha}, ${pin.size}, 'image/png', ${student}::uuid) on conflict (moodboard_id, storage_key) do nothing`;
      }
    };
    await B('Edwardian silhouettes', 'How did the S-bend corset change the walking suit?', ['1900s', 'silhouette', 'walking suit'], art.mood.slice(0, 4));
    await B('Monsoon palette', 'Which colours still read in rain, at night?', ['monsoon', 'night', 'palette'], art.mood.slice(4));

    /* ── My Gallery: pictures of the student's own work and what inspires it ── */
    const pictures: readonly (readonly [{ sha: string; key: string; size: number }, string, string, string, string, readonly string[], string])[] = [
      [art.gallery[0] as { sha: string; key: string; size: number }, 'My work', 'Character colour story', 'Market — day', 'VESNA', ['Palette', 'Act two'], 'The saffron look, before the feedback.'],
      [art.gallery[1] as { sha: string; key: string; size: number }, 'My work', DRAFT_ASSIGNMENT, 'Drawing room — night', 'DRAGUTIN MILOSAVLJEVIC', ['Period', 'Night'], 'First sketch for the soirée.'],
      [art.gallery[2] as { sha: string; key: string; size: number }, 'Inspiration', 'Monsoon short', 'Bus stop — rain', '', ['Monsoon', 'Rain'], 'A raincoat that still reads at night.'],
    ];
    for (const [img, kind, movie, scene, role, tags, note] of pictures) {
      const [file] = await tx<{ id: string }[]>`insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${O}::uuid, ${STUDENT_DEMO.projectId}::uuid, 'picture', ${img.key}, ${img.sha}, ${img.size}, 'image/png', ${`${movie}.png`}, ${student}::uuid) returning id`;
      await tx`insert into cast_gallery_items (org_id, user_id, file_id, kind, movie, scene, role, tags, note)
        values (${O}::uuid, ${student}::uuid, ${file?.id ?? ''}::uuid, ${kind}, ${movie}, ${scene}, ${role === '' ? null : role}, ${tx.array([...tags])}::text[], ${note})`;
    }
  });
  log('  student studio  5 assignments (2 not started · in progress · submitted · graded) · 3 chat threads · 3 groups · 4 posts · 10 laws (no summaries) · 4 prints · 2 styles · 5 closet pieces · 2 study boards · 3 gallery pictures');
}

/**
 * The in-progress assignment's draft: four scenes typed as screenplay lines in
 * the anonymised corpus vocabulary, PARSED BY THE SCREENPLAY PARSER exactly as
 * "Parse the scenes" does (apps/api/src/students/draft.ts), and a plan for two
 * of its scenes — so the screen shows a draft, its scenes, and a plan part
 * done. Written once: skipped when the student already has a draft for it.
 */
const DRAFT: readonly DraftLine[] = [
  { type: 'scene', text: 'INT. HAVELI COURTYARD - DAY' },
  { type: 'action', text: 'Morning light through carved screens. VESNA, twenties, in a white handloom saree with a red border, arranges marigolds.' },
  { type: 'action', text: 'DRAGUTIN MILOSAVLJEVIC, thirties, crosses the courtyard in a dhoti-kurta and a wool shawl.' },
  { type: 'character', text: 'DRAGUTIN MILOSAVLJEVIC' },
  { type: 'dialogue', text: 'The guests from the city arrive tonight.' },
  { type: 'character', text: 'VESNA' },
  { type: 'dialogue', text: 'Then I will wear my mother’s silk.' },
  { type: 'scene', text: 'EXT. RIVER GHAT - EVENING' },
  { type: 'action', text: 'Lanterns on the water. Vesna walks with ALEXEI, a friend, in a blouse with puffed sleeves.' },
  { type: 'character', text: 'ALEXEI' },
  { type: 'dialogue', text: 'City girls drape their sarees differently now.' },
  { type: 'scene', text: 'INT. DRAWING ROOM - NIGHT' },
  { type: 'action', text: 'A soirée. Dragutin in a black achkan. Vesna in the silk, heavy gold at her throat. DUBROV, a visiting officer, in mess dress.' },
  { type: 'character', text: 'DUBROV' },
  { type: 'dialogue', text: 'Your wife is the most elegant woman in the province.' },
  { type: 'character', text: 'DRAGUTIN MILOSAVLJEVIC' },
  { type: 'dialogue', text: 'She is my mother’s daughter-in-law first.' },
  { type: 'scene', text: 'EXT. HAVELI ROOFTOP - DAWN' },
  { type: 'action', text: 'Vesna alone, hair open, in a plain white saree. Alexei joins her with a shawl.' },
  { type: 'character', text: 'ALEXEI' },
  { type: 'parenthetical', text: 'softly' },
  { type: 'dialogue', text: 'You did not sleep.' },
];

export async function seedStudentDraft(sql: postgres.Sql, student: string, log: (line: string) => void): Promise<void> {
  const O = STUDENT_DEMO.orgId;
  const [assignment] = await sql<{ id: string }[]>`select id from assignments where org_id = ${O}::uuid and title = ${DRAFT_ASSIGNMENT}`;
  if (assignment === undefined) throw new Error(`impossible: the assignment "${DRAFT_ASSIGNMENT}" was not seeded`);
  const [present] = await sql<{ n: string }[]>`select count(*)::text as n from assignment_drafts where assignment_id = ${assignment.id}::uuid and student_id = ${student}::uuid`;
  if (Number(present?.n ?? 0) > 0) { log('  student studio  draft already present — not re-seeded'); return; }
  const parsed = await parseDraft(DRAFT);
  if (!parsed.ok) throw new Error('impossible: the seeded draft has no text');
  // The plan is keyed by each scene's slug identity, found here by its heading (unique in this draft) — never by position.
  const keyOf = (heading: string): string => {
    const scene = parsed.scenes.find((s) => s.heading === heading);
    if (scene === undefined) throw new Error(`impossible: the parser found no scene headed "${heading}" in the seeded draft`);
    return scene.key;
  };
  const courtyard = keyOf('INT. HAVELI COURTYARD - DAY');
  const soiree = keyOf('INT. DRAWING ROOM - NIGHT');
  await sql.begin(async (tx) => {
    await tx`insert into assignment_drafts (org_id, assignment_id, student_id, lines, scenes, parsed_at, parser_version)
      values (${O}::uuid, ${assignment.id}::uuid, ${student}::uuid, ${tx.json(DRAFT as never)}, ${tx.json(parsed.scenes as never)}, now(), ${parsed.parserVersion})`;
    await tx`insert into assignment_scene_plans (org_id, assignment_id, student_id, scene_key, plan) values
      (${O}::uuid, ${assignment.id}::uuid, ${student}::uuid, ${courtyard}, 'Morning at home: whites and one red, handloom textures. Keep the palette quiet before the soirée.'),
      (${O}::uuid, ${assignment.id}::uuid, ${student}::uuid, ${soiree}, 'Night soirée: the richest fabrics of the film, gold and sheen under lamplight.')`;
    // `added`: a character the student wrote in by hand. Vesna is in the soirée and says nothing there, so the
    // parser does not list her (who is present without speaking is never inferred) — the student adds her.
    const C = async (scene: string, character: string, changes: number, garments: string, idea: string, added = false): Promise<void> => {
      await tx`insert into assignment_character_plans (org_id, assignment_id, student_id, scene_key, character, added, changes, garments, idea)
        values (${O}::uuid, ${assignment.id}::uuid, ${student}::uuid, ${scene}, ${character}, ${added}, ${changes}, ${garments}, ${idea})`;
    };
    await C(courtyard, 'VESNA', 1, 'White handloom saree, red border, shell bangles', 'Everyday calm before the guests: the red border is her only colour.');
    await C(courtyard, 'DRAGUTIN MILOSAVLJEVIC', 1, 'Dhoti-kurta, wool shawl', 'At ease at home; the shawl is inherited and a little worn at the edge.');
    await C(soiree, 'VESNA', 1, 'Her mother’s silk saree, heavy gold necklace', 'The first time we see her dressed to be looked at.', true);
  });
  log(`  student studio  a draft of ${DRAFT.length} lines → ${parsed.scenes.length} scenes (parser ${parsed.parserVersion}) · 2 scene plans · 3 character plans`);
}

/**
 * THE DEMO STUDENT'S REGISTRATION WITH THE CLASS (0191), waiting for the demo
 * teacher — so the teacher's sign-in finds one to approve, and the student's
 * reads it pending until they do. Sir's form as a student would send it: the
 * demo school, a course, a year, two interests and two goals, 18 or older (so
 * no guardian), the named teacher, and an ID file — a drawn card
 * (scripts/demo-art.mts `idCard`), stored under the student's own key in the
 * studio exactly as the API stores an upload (`student-ids/<org>/<student>/<sha256>`,
 * which the table's CHECK insists on).
 *
 * Written ONCE: a registration already there — pending, approved or declined —
 * is left as the people using the demo left it. Delete the row to have the next
 * run send a fresh one.
 */
export async function seedStudentRegistration(
  sql: postgres.Sql,
  storage: StudentStorage,
  people: { student: string; teacher: string },
  log: (line: string) => void,
): Promise<void> {
  const O = STUDENT_DEMO.orgId;
  const [present] = await sql<{ status: string }[]>`
    select status from student_registrations where org_id = ${O}::uuid and student_id = ${people.student}::uuid`;
  if (present !== undefined) { log(`  student studio  registration already present (${present.status}) — not re-seeded`); return; }
  // The file first, outside the transaction: storage is not transactional, and a put is idempotent by its sha.
  const bytes = idCard(hex('#7a1f29'), hex('#3d2b1f'));
  const sha = createHash('sha256').update(bytes).digest('hex');
  const key = `student-ids/${O}/${people.student}/${sha}`;
  await storage.put(key, new Uint8Array(bytes), 'image/png');
  await sql`
    insert into student_registrations (org_id, student_id, institute, course, year_of_study, mentor_id, interests, goals, portfolio_url,
      id_file_storage_key, id_file_sha256, id_file_media_type, id_file_byte_size, id_file_name, adult, status, submitted_at)
    values (${O}::uuid, ${people.student}::uuid, ${STUDENT_DEMO.school}, ${STUDENT_DEMO.programme}, '3rd', ${people.teacher}::uuid,
      ${['Period costume', 'Film']}::text[], ${['Learn', 'Build a portfolio']}::text[], null,
      ${key}, ${sha}, 'image/png', ${bytes.length}, 'student-id-card (demo).png', true, 'pending', now())
    on conflict (org_id, student_id) do nothing`;
  log('  student studio  a registration sent for approval, naming the demo teacher');
}
