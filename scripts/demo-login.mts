/**
 * SIGN-INS FOR THE DEMO STUDIOS — so a person can open Costume AI with every screen filled.
 *
 *     DATABASE_URL=… DEMO_EMAIL=… DEMO_PASSWORD=… pnpm demo:login
 *     DATABASE_URL=… DEMO_STUDENT_EMAIL=… DEMO_STUDENT_PASSWORD=… pnpm demo:login
 *     DATABASE_URL=… DEMO_STUDENT_EMAIL=… DEMO_TEACHER_EMAIL=… DEMO_STUDENT_PASSWORD=… pnpm demo:login
 *
 * Either pair, or both together; the teacher only with the student.
 *
 * ── THE DESIGNER DEMO (DEMO_EMAIL) ──
 *
 * `pnpm dev --demo` fills the development studio with sample data a person
 * could plausibly have entered, and marks it `source = 'demo'` so every screen
 * says so. Locally its owner signs in with the development button; a deployed
 * site has no such button (`DEV_LOGIN` refuses production,
 * apps/web/instrumentation.ts). This gives the studio a sign-in of its own, in
 * three idempotent steps:
 *
 *   1. the development studio, its owner and first production, when missing
 *      (scripts/seed.mts);
 *   2. the sample data, when missing (scripts/seed-demo.mts: each tier checks
 *      what is already there and never adds it twice);
 *   3. a DEMO ACCOUNT — DEMO_EMAIL, confirmed, a designer, an admin of the demo
 *      studio — with its password set to DEMO_PASSWORD through
 *      `app.auth_set_password` (0123), hashed exactly as the API hashes one
 *      (`hashPassword`, apps/api/src/auth/credential.ts). Run again with a new
 *      DEMO_PASSWORD to change it.
 *
 * The development user is left exactly as the seed made it: the seed finds
 * that user by its email, and a renamed one would collide with itself.
 *
 * ── THE STUDENT DEMO (DEMO_STUDENT_EMAIL) ──
 *
 * The students section shows only to a student (preview36 draws it for the
 * student role alone), so a designer's sign-in never sees it. This makes a
 * second sign-in, the same three steps for a student:
 *
 *   1. a class's studio, its production, an invented teacher and two invented
 *      classmates (scripts/seed-demo-student.mts `seedStudentStudio`);
 *   2. a STUDENT ACCOUNT — DEMO_STUDENT_EMAIL, confirmed, persona `student`, an
 *      admin of that studio — with its password set to DEMO_STUDENT_PASSWORD
 *      (DEMO_PASSWORD when that is not set), hashed the same way;
 *   3. the sample data of every student screen, once (`seedStudentContent`,
 *      then `seedStudentDraft` for the assignment in progress). The studio is
 *      `source = 'demo'`, so every screen says it is sample data.
 *
 * ── THE TEACHER DEMO (DEMO_TEACHER_EMAIL, with DEMO_STUDENT_EMAIL) ──
 *
 * A student's registration with the class (0191) waits for the teacher it
 * names, so the approve flow needs a teacher who can sign in. With
 * DEMO_TEACHER_EMAIL set as well, the student run also makes:
 *
 *   1. a TEACHER ACCOUNT — DEMO_TEACHER_EMAIL, confirmed, a designer, and a
 *      `designer` member of the class studio (a teacher there, as the invented
 *      one is; never its owner, so a demo visitor cannot close or hand over the
 *      studio) — with its password set to DEMO_TEACHER_PASSWORD
 *      (DEMO_STUDENT_PASSWORD, then DEMO_PASSWORD, when it is not set);
 *   2. the demo student's registration with the class, sent and PENDING, naming
 *      that teacher, with a drawn ID card as its file (`seedStudentRegistration`),
 *      once: what the people using the demo decide is left as they left it.
 *
 * The teacher signs in, opens /students/registrations (the link the
 * registration's mail carries), and approves or declines; the student's
 * sign-in then reads the decision.
 *
 * ── IT WAITS FOR THE REAL OWNER ──
 *
 * While no account has a password, the API signs in the configured bootstrap
 * owner (AUTH_EMAIL / AUTH_PASSWORD_HASH) and makes them the platform admin —
 * once (apps/api/src/routes/auth.ts). A password made here first would close
 * that window, and the real owner could never claim the site. So this refuses
 * while no account has a password, unless DEMO_FIRST=1 says the database has no
 * bootstrap owner to wait for (a development database).
 *
 * It also refuses an email that belongs to an account outside its demo studio,
 * the same address for two demos, a teacher without the student, and a
 * password shorter than twelve characters. Nothing is printed but what was done: never a password.
 */
import { randomBytes } from 'node:crypto';
import process from 'node:process';

import postgres from 'postgres';

import { createS3Storage, storageKeyFor } from '@costume/api';
import { hashPassword } from '@costume/api/dist/auth/credential.js';

import { DEV, seed } from './seed.mts';
import { seedDemo } from './seed-demo.mts';
import { demoMou } from './seed-demo-fill.mts';
import { demoVideo } from './seed-demo-video.mts';
import { seedLookStudio } from './seed-look-studio.mts';
import { STUDENT_DEMO, seedStudentContent, seedStudentDraft, seedStudentRegistration, seedStudentStudio } from './seed-demo-student.mts';

class Refused extends Error {}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** One demo sign-in asked for: its email, its password and the studio it belongs to. */
interface Wanted { email: string; password: string; name: string; orgId: string }

function wanted(): { designer: Wanted | null; student: Wanted | null; teacher: Wanted | null } {
  const designerEmail = (process.env['DEMO_EMAIL'] ?? '').trim().toLowerCase();
  const studentEmail = (process.env['DEMO_STUDENT_EMAIL'] ?? '').trim().toLowerCase();
  const teacherEmail = (process.env['DEMO_TEACHER_EMAIL'] ?? '').trim().toLowerCase();
  if (teacherEmail !== '' && studentEmail === '') {
    throw new Refused('DEMO_TEACHER_EMAIL approves the student demo\'s registration, so set DEMO_STUDENT_EMAIL in the same run.');
  }
  if (designerEmail === '' && studentEmail === '') {
    throw new Refused('Set DEMO_EMAIL (the designer demo), DEMO_STUDENT_EMAIL (the student demo), or both.');
  }
  const designer = designerEmail === '' ? null : {
    email: designerEmail,
    password: process.env['DEMO_PASSWORD'] ?? '',
    name: (process.env['DEMO_NAME'] ?? '').trim() || 'Demo designer',
    orgId: DEV.orgId,
  };
  const student = studentEmail === '' ? null : {
    email: studentEmail,
    password: process.env['DEMO_STUDENT_PASSWORD'] ?? process.env['DEMO_PASSWORD'] ?? '',
    name: (process.env['DEMO_STUDENT_NAME'] ?? '').trim() || 'Demo student',
    orgId: STUDENT_DEMO.orgId,
  };
  const teacher = teacherEmail === '' ? null : {
    email: teacherEmail,
    password: process.env['DEMO_TEACHER_PASSWORD'] ?? process.env['DEMO_STUDENT_PASSWORD'] ?? process.env['DEMO_PASSWORD'] ?? '',
    name: (process.env['DEMO_TEACHER_NAME'] ?? '').trim() || 'Demo teacher',
    orgId: STUDENT_DEMO.orgId,
  };
  if (designer !== null) {
    if (!EMAIL.test(designer.email)) throw new Refused('DEMO_EMAIL is not an email address.');
    if (designer.password.length < 12) throw new Refused('DEMO_PASSWORD must be at least twelve characters.');
  }
  if (student !== null) {
    if (!EMAIL.test(student.email)) throw new Refused('DEMO_STUDENT_EMAIL is not an email address.');
    if (student.password.length < 12) {
      throw new Refused('DEMO_STUDENT_PASSWORD (or DEMO_PASSWORD, when it is not set) must be at least twelve characters.');
    }
  }
  if (designer !== null && student !== null && designer.email === student.email) {
    throw new Refused('DEMO_EMAIL and DEMO_STUDENT_EMAIL are the same address; a person is a designer or a student here, so choose two.');
  }
  if (teacher !== null) {
    if (!EMAIL.test(teacher.email)) throw new Refused('DEMO_TEACHER_EMAIL is not an email address.');
    if (teacher.password.length < 12) {
      throw new Refused('DEMO_TEACHER_PASSWORD (or DEMO_STUDENT_PASSWORD, then DEMO_PASSWORD, when it is not set) must be at least twelve characters.');
    }
    if (teacher.email === student?.email || teacher.email === designer?.email) {
      throw new Refused('DEMO_TEACHER_EMAIL is the address of another demo; the teacher is a person of their own, so choose another.');
    }
  }
  return { designer, student, teacher };
}

/**
 * Make or update one demo account: confirmed, with its persona, a member of its studio (an admin, or for the
 * teacher a designer), with this password. A membership already there keeps its role.
 */
async function account(ownerUrl: string, who: Wanted, persona: 'designer' | 'student', role: 'admin' | 'designer' = 'admin'): Promise<string> {
  const hash = await hashPassword(who.password, randomBytes(16));
  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => {
      await tx`
        insert into users (email, display_name, persona, email_verified_at)
        values (${who.email}, ${who.name}, ${persona}, now())
        on conflict do nothing`;
      const [user] = await tx<{ id: string }[]>`select id::text from users where lower(email) = ${who.email}`;
      if (user === undefined) throw new Error(`the ${persona} demo account could not be made`);
      await tx`
        update users set persona = coalesce(persona, ${persona}), email_verified_at = coalesce(email_verified_at, now())
        where id = ${user.id}::uuid`;
      await tx`
        insert into memberships (org_id, user_id, role) values (${who.orgId}::uuid, ${user.id}::uuid, ${role})
        on conflict (org_id, user_id) do nothing`;
      await tx`select app.auth_set_password(${user.id}::uuid, ${hash})`;
      return user.id;
    }) as unknown as string;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function main(): Promise<void> {
  const pgPort = process.env['POSTGRES_PORT'] ?? '5432';
  const ownerUrl = (process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${pgPort}/costume`).trim();
  const { designer, student, teacher } = wanted();

  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    const [any] = await sql<{ any: boolean }[]>`select app.auth_any_credential() as any`;
    if (any?.any !== true && process.env['DEMO_FIRST'] !== '1') {
      throw new Refused(
        'No account has a password yet, so the bootstrap owner has not signed in. A password made now would\n'
        + '  end the window in which the configured owner (AUTH_EMAIL) claims the site. Sign in as that owner\n'
        + '  first, then run this again. On a development database with no owner to wait for, set DEMO_FIRST=1.',
      );
    }
    for (const [who, variable] of [[designer, 'DEMO_EMAIL'], [student, 'DEMO_STUDENT_EMAIL'], [teacher, 'DEMO_TEACHER_EMAIL']] as const) {
      if (who === null) continue;
      const [taken] = await sql<{ id: string }[]>`
        select u.id::text from users u
        where lower(u.email) = ${who.email}
          and not exists (select 1 from memberships m where m.user_id = u.id and m.org_id = ${who.orgId}::uuid)
        limit 1`;
      if (taken !== undefined) throw new Refused(`${variable} already belongs to an account outside its demo studio; choose another address.`);
    }
  } finally {
    await sql.end({ timeout: 5 });
  }

  const minioPort = process.env['MINIO_PORT'] ?? '9000';
  const storageConfig = {
    endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${minioPort}`,
    region: process.env['S3_REGION'] ?? 'us-east-1',
    bucket: process.env['S3_BUCKET'] ?? 'costume-dev',
    accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
    secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
  };
  const log = (line: string): void => { process.stdout.write(`${line}\n`); };

  if (designer !== null) {
    // 1 and 2: the studio and its sample data, each step a no-op once done.
    const seeded = await seed(ownerUrl);
    log(`demo studio: ${seeded.created ? 'created' : 'already present'}`);
    await seedDemo(ownerUrl, storageConfig, {
      analyse: !process.argv.includes('--no-analyse'),
      log,
      webOrigin: process.env['PUBLIC_WEB_URL'] ?? 'http://localhost:3000',
    });
    // 3: the demo account — a separate person, an admin of the demo studio.
    const designerId = await account(ownerUrl, designer, 'designer');
    // 4: the one sample that must be the demo account's own: an MOU draft is read only by its author.
    const sql3 = postgres(ownerUrl, { max: 1, onnotice: () => {} });
    try {
      await demoMou(sql3, designerId, log);
      await demoVideo(sql3, createS3Storage(storageConfig), storageKeyFor, designerId, log);
      await seedLookStudio(sql3, createS3Storage(storageConfig), storageKeyFor, designerId, log);
    } finally {
      await sql3.end({ timeout: 5 });
    }
    log(`demo sign-in: ${designer.email} signs in to "${DEV.orgName}" (every figure marked as sample data)`);
  }

  if (student !== null) {
    const sql2 = postgres(ownerUrl, { max: 1, onnotice: () => {} });
    try {
      const people = await seedStudentStudio(sql2);
      log(`student demo studio: "${STUDENT_DEMO.orgName}" ready`);
      const studentId = await account(ownerUrl, student, 'student');
      const storage = createS3Storage(storageConfig);
      await seedStudentContent(sql2, storage, storageKeyFor, { student: studentId, ...people }, log);
      await seedStudentDraft(sql2, studentId, log);
      log(`demo student sign-in: ${student.email} signs in to "${STUDENT_DEMO.orgName}" as a student (every figure marked as sample data)`);
      if (teacher !== null) {
        const teacherId = await account(ownerUrl, teacher, 'designer', 'designer');
        await seedStudentRegistration(sql2, storage, { student: studentId, teacher: teacherId }, log);
        log(`demo teacher sign-in: ${teacher.email} signs in to "${STUDENT_DEMO.orgName}" as a teacher, with the student's registration to approve at /students/registrations`);
      }
    } finally {
      await sql2.end({ timeout: 5 });
    }
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${error instanceof Refused ? 'Refused' : 'The demo sign-in failed'}: ${message}\n`);
  process.exit(1);
});
