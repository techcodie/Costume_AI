/**
 * A STUDENT'S REGISTRATION WITH THEIR STUDIO, AND ITS APPROVAL (0191) — sir's
 * 10 December Studio file, "Register as Student": Work profile (institute,
 * course, year of study, mentor or faculty, interests, what you want from the
 * studio), Verification (student ID or admission letter; 18 or older, or a
 * guardian's consent), Review & send, then "Sent for approval".
 *
 *   GET  /v1/students/registration                    mine in this studio (or null), the teachers I may name, who decides it
 *   PUT  /v1/students/registration                    send it, or send it again after a decline; an approved one is final
 *   GET  /v1/students/registration/id-file            a 60-second link to my own ID file
 *   GET  /v1/students/registrations?status=           the queue: registrations I may decide (the owners see every one, a teacher theirs)
 *   GET  /v1/students/registrations/:id/id-file       a 60-second link for the owner or the named teacher, audited
 *   POST /v1/students/registrations/:id/approve
 *   POST /v1/students/registrations/:id/decline       {reason}
 *
 * ── WHO DECIDES ──
 *
 * The studio's owner, or the teacher the student named — nobody else, and
 * never the student, even a student who owns the studio. Nothing approves by
 * itself. Who may READ a registration is the table's own policy (0191): the
 * student, the named teacher and the owners; to anyone else a registration is
 * a 404 exactly like one that does not exist.
 *
 * ── THE ID FILE ──
 *
 * Sent with the registration as a data URL, as an identity document is on
 * Settings (routes/me-cms.ts): the server reads its first bytes, keeps it only
 * as a PDF, PNG, JPEG or WebP of 5 MB at most, and stores it under the
 * student's own key in this studio, `student-ids/<org>/<student>/<sha256>` —
 * outside every production, so no file route of the studio can name it. The
 * key is only on the registration row, so the row's policy is the file's.
 */
import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, unknownFields } from '../library.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { sniffType } from './files.js';

/* Sir's lists, word for word (the Student form in his 10 December file). The table refuses anything else. */
export const YEARS_OF_STUDY = ['1st', '2nd', '3rd', '4th', 'Postgraduate'] as const;
export const INTERESTS = ['Period costume', 'Fashion', 'Film', 'Theatre', 'Pattern making', 'Illustration', 'Textiles'] as const;
export const GOALS = ['Learn', 'Build a portfolio', 'Find an internship', 'Join the community'] as const;

export const ID_FILE_MAX_BYTES = 5 * 1024 * 1024;
const ID_FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'] as const;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[0-9][0-9 ()-]{5,22}$/;
const DATA_URL = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/;

export const NOT_YOURS_TO_DECIDE = 'Only the studio’s owner or the teacher this student named decides a registration.';
export const DECIDED_ALREADY = 'This registration has already been decided.';
export const APPROVED_IS_FINAL = 'Your registration is approved. Ask your teacher or the studio’s owner if something in it needs to change.';

const FIELDS = ['institute', 'course', 'yearOfStudy', 'mentorId', 'interests', 'goals', 'portfolioUrl', 'adult',
  'guardianName', 'guardianEmail', 'guardianPhone', 'guardianConsent', 'confirmAccurate', 'agreeContact', 'idFile'] as const;

const iso = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));
const keyFor = (orgId: string, studentId: string, sha: string): string => `student-ids/${orgId}/${studentId}/${sha}`;
/** The reference sir's "Sent for approval" shows, derived from the row's own id: the same for as long as the registration lives. */
export const referenceOf = (id: string): string => `CAI-S-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

interface Row {
  id: string; student_id: string; student_name: string; student_email: string;
  institute: string; course: string; year_of_study: string; mentor_id: string | null; mentor_name: string | null;
  interests: string[]; goals: string[]; portfolio_url: string | null;
  id_file_storage_key: string; id_file_name: string; id_file_media_type: string; id_file_byte_size: number;
  adult: boolean; guardian_name: string | null; guardian_email: string | null; guardian_phone: string | null; guardian_consent_at: Date | null;
  status: 'pending' | 'approved' | 'declined'; submitted_at: Date; decided_at: Date | null; decider_name: string | null; decline_reason: string | null;
}

const SELECT = `
  select r.id::text, r.student_id::text, coalesce(nullif(btrim(s.display_name), ''), s.email) as student_name, s.email as student_email,
         r.institute, r.course, r.year_of_study, r.mentor_id::text, coalesce(nullif(btrim(t.display_name), ''), t.email) as mentor_name,
         r.interests, r.goals, r.portfolio_url, r.id_file_storage_key, r.id_file_name, r.id_file_media_type, r.id_file_byte_size,
         r.adult, r.guardian_name, r.guardian_email, r.guardian_phone, r.guardian_consent_at,
         r.status, r.submitted_at, r.decided_at, coalesce(nullif(btrim(d.display_name), ''), d.email) as decider_name, r.decline_reason
  from student_registrations r
  join users s on s.id = r.student_id
  left join users t on t.id = r.mentor_id
  left join users d on d.id = r.decided_by`;

/** A registration as either side reads it. The file is named, never linked: a link is its own, short-lived request. */
function toRegistration(r: Row): Record<string, unknown> {
  return {
    id: r.id, reference: referenceOf(r.id), status: r.status,
    student: { id: r.student_id, name: r.student_name, email: r.student_email },
    institute: r.institute, course: r.course, yearOfStudy: r.year_of_study,
    mentor: r.mentor_id === null ? null : { id: r.mentor_id, name: r.mentor_name },
    interests: r.interests, goals: r.goals, portfolioUrl: r.portfolio_url,
    idFile: { name: r.id_file_name, mediaType: r.id_file_media_type, byteSize: Number(r.id_file_byte_size) },
    adult: r.adult,
    guardian: r.adult ? null : { name: r.guardian_name, email: r.guardian_email, phone: r.guardian_phone, consentAt: iso(r.guardian_consent_at) },
    submittedAt: iso(r.submitted_at), decidedAt: iso(r.decided_at), decidedBy: r.decider_name, declineReason: r.decline_reason,
  };
}

/** Is the caller an owner of the studio in context? The membership was read inside the context (org-context.ts). */
const isOwner = (membership: Membership): boolean => membership.role === 'owner';

/**
 * The members a student may name as their teacher: everyone in the studio who
 * is not a guest, not the student, and not an account made for a student.
 */
async function teachers(tx: OrgTx, me: string): Promise<{ id: string; name: string }[]> {
  return tx<{ id: string; name: string }[]>`
    select u.id::text as id, coalesce(nullif(btrim(u.display_name), ''), u.email) as name
    from memberships m join users u on u.id = m.user_id
    where m.user_id <> ${me}::uuid and m.role in ('owner', 'admin', 'designer') and u.persona is distinct from 'student'
    order by lower(coalesce(nullif(btrim(u.display_name), ''), u.email)), u.id`;
}

/** Who can decide this student's registration: the studio's owners but the student, and the named teacher while they are a member. */
async function deciders(tx: OrgTx, studentId: string, mentorId: string | null): Promise<{ id: string; name: string; as: 'owner' | 'teacher' }[]> {
  const rows = await tx<{ id: string; name: string; role: string }[]>`
    select u.id::text as id, coalesce(nullif(btrim(u.display_name), ''), u.email) as name, m.role
    from memberships m join users u on u.id = m.user_id
    where m.user_id <> ${studentId}::uuid and (m.role = 'owner' or m.user_id = ${mentorId}::uuid)
    order by (m.user_id = ${mentorId}::uuid) desc, lower(coalesce(nullif(btrim(u.display_name), ''), u.email)), u.id`;
  return rows.map((r) => ({ id: r.id, name: r.name, as: r.id === mentorId ? 'teacher' : 'owner' }));
}

/** Words, trimmed, within a length; null for absent or blank; undefined when the value is not text or too long. */
function words(v: unknown, max: number): string | null | undefined {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  if (t === '') return null;
  return t.length <= max ? t : undefined;
}

/** Chips from one of sir's lists: at least one, each from the list, each once. */
function chips(v: unknown, list: readonly string[]): string[] | null {
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !list.includes(x))) return null;
  const picked = [...new Set(v as string[])];
  return picked.length === 0 ? null : picked;
}

/** A portfolio or Instagram link, as sir's form takes it — "instagram.com/name" is given its https://. */
function portfolio(v: unknown): string | null | undefined {
  const t = words(v, 500);
  if (t === undefined || t === null) return t;
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  return /^https?:\/\/[\w-]+(\.[\w-]+)+\S*$/i.test(url) && url.length <= 500 && !/\s/.test(url) ? url : undefined;
}

interface Checked {
  institute: string; course: string; yearOfStudy: string; mentorId: string | null; interests: string[]; goals: string[];
  portfolioUrl: string | null; adult: boolean;
  guardian: { name: string; email: string | null; phone: string | null } | null;
  idFile: { bytes: Buffer; type: string; sha: string; name: string } | null;
}

/** Read and check a registration as sent. Every refusal is a sentence the form shows as it is. */
export function readRegistration(body: Record<string, unknown>): Checked | { error: string } {
  const extra = unknownFields(body, FIELDS);
  if (extra.length > 0) return { error: `unknown field(s): ${extra.join(', ')}` };
  const institute = words(body['institute'], 120);
  if (institute === null || institute === undefined) return { error: 'Institute is required (120 characters at most).' };
  const course = words(body['course'], 120);
  if (course === null || course === undefined) return { error: 'Course is required (120 characters at most).' };
  const year = body['yearOfStudy'];
  if (typeof year !== 'string' || !(YEARS_OF_STUDY as readonly string[]).includes(year)) return { error: 'Year of study is required: choose one from the list.' };
  const mentor = body['mentorId'];
  if (mentor !== undefined && mentor !== null && mentor !== '' && (typeof mentor !== 'string' || !UUID.test(mentor))) return { error: 'Choose your mentor from the studio’s teachers, or leave it empty.' };
  const interests = chips(body['interests'], INTERESTS);
  if (interests === null) return { error: 'Interests is required: choose at least one.' };
  const goals = chips(body['goals'], GOALS);
  if (goals === null) return { error: 'What do you want from the studio? is required: choose at least one.' };
  const portfolioUrl = portfolio(body['portfolioUrl']);
  if (portfolioUrl === undefined) return { error: 'Enter a valid link for portfolio or Instagram, or leave it empty.' };
  if (typeof body['adult'] !== 'boolean') return { error: 'Say whether you are 18 or older.' };
  const adult = body['adult'];
  let guardian: Checked['guardian'] = null;
  if (!adult) {
    const name = words(body['guardianName'], 120);
    if (name === null || name === undefined) return { error: 'Under 18, your guardian’s full name is required.' };
    const email = words(body['guardianEmail'], 200);
    if (email === undefined || (email !== null && !EMAIL.test(email))) return { error: 'Enter a valid e-mail for your guardian, or leave it empty and give a phone.' };
    const phone = words(body['guardianPhone'], 30);
    if (phone === undefined || (phone !== null && !PHONE.test(phone))) return { error: 'Enter your guardian’s phone with digits, and a + for the country code.' };
    if (email === null && phone === null) return { error: 'Under 18, give your guardian’s e-mail or phone.' };
    if (body['guardianConsent'] !== true) return { error: 'Under 18, your guardian’s consent is required: tick the box once they have agreed.' };
    guardian = { name, email, phone };
  }
  if (body['confirmAccurate'] !== true || body['agreeContact'] !== true) return { error: 'Please tick both confirmations to send your registration.' };
  let idFile: Checked['idFile'] = null;
  const f = body['idFile'];
  if (f !== undefined && f !== null) {
    if (typeof f !== 'object' || Array.isArray(f)) return { error: 'Attach your student ID or admission letter.' };
    const file = f as Record<string, unknown>;
    const m = typeof file['dataUrl'] === 'string' ? DATA_URL.exec(file['dataUrl']) : null;
    if (m === null) return { error: 'Attach your student ID or admission letter as a PDF, JPG, PNG or WebP.' };
    const bytes = Buffer.from(m[2] ?? '', 'base64');
    if (bytes.length === 0) return { error: 'The file is empty. Attach your student ID or admission letter.' };
    if (bytes.length > ID_FILE_MAX_BYTES) return { error: 'The student ID or admission letter is 5 MB at most.' };
    const sniffed = sniffType(new Uint8Array(bytes.subarray(0, 64)), 'kyc');
    if (sniffed === null || !(ID_FILE_TYPES as readonly string[]).includes(sniffed)) return { error: 'The file is not a PDF, JPG, PNG or WebP. Attach your student ID or admission letter as one of those.' };
    if (sniffed !== m[1]) return { error: `The file was sent as ${m[1] ?? 'unknown'}, but its contents are ${sniffed}.` };
    const name = typeof file['name'] === 'string' ? file['name'].split(/[\\/]/).pop()?.trim().slice(0, 200) ?? '' : '';
    if (name === '') return { error: 'The file needs its name.' };
    idFile = { bytes, type: sniffed, sha: createHash('sha256').update(bytes).digest('hex'), name };
  }
  return {
    institute, course, yearOfStudy: year, mentorId: typeof mentor === 'string' && mentor !== '' ? mentor.toLowerCase() : null,
    interests, goals, portfolioUrl, adult, guardian, idFile,
  };
}

export function registerStudentRegistrations(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: { publicUrl: string }): void {
  const mine = async (tx: OrgTx, me: string): Promise<Row | undefined> =>
    (await tx.unsafe<Row[]>(`${SELECT} where r.student_id = $1::uuid`, [me]))[0];

  app.get('/v1/students/registration', orgRoute(async ({ tx, membership }) => {
    const row = await mine(tx, membership.userId);
    const [me] = await tx<{ name: string; email: string }[]>`
      select coalesce(nullif(btrim(display_name), ''), email) as name, email from users where id = ${membership.userId}::uuid`;
    if (me === undefined) throw new Error('impossible: the signed-in member is not readable');
    return {
      registration: row === undefined ? null : toRegistration(row),
      account: me,
      teachers: await teachers(tx, membership.userId),
      // Who decides it: the named teacher first, then the owners. Empty means nobody here can, and the page says so.
      deciders: await deciders(tx, membership.userId, row?.mentor_id ?? null),
      options: { yearsOfStudy: YEARS_OF_STUDY, interests: INTERESTS, goals: GOALS, idFileMaxBytes: ID_FILE_MAX_BYTES },
    };
  }));

  app.put('/v1/students/registration', { bodyLimit: Math.ceil(ID_FILE_MAX_BYTES * 1.4) + 64 * 1024 }, orgRoute(async ({ tx, membership, request, reply }) => {
    const checked = readRegistration((request.body ?? {}) as Record<string, unknown>);
    if ('error' in checked) return reply.code(400).send({ error: checked.error });
    const existing = await mine(tx, membership.userId);
    if (existing?.status === 'approved') return reply.code(409).send({ error: APPROVED_IS_FINAL });
    if (checked.mentorId !== null && !(await teachers(tx, membership.userId)).some((t) => t.id === checked.mentorId)) {
      return reply.code(400).send({ error: 'Choose your mentor from the studio’s teachers, or leave it empty.' });
    }
    if (checked.idFile === null && existing === undefined) return reply.code(400).send({ error: 'Student ID or admission letter is required.' });

    let file = existing === undefined ? null : {
      key: existing.id_file_storage_key, sha: existing.id_file_storage_key.split('/').pop() ?? '',
      type: existing.id_file_media_type, size: Number(existing.id_file_byte_size), name: existing.id_file_name,
    };
    if (checked.idFile !== null) {
      const key = keyFor(membership.orgId, membership.userId, checked.idFile.sha);
      await storage.put(key, new Uint8Array(checked.idFile.bytes), checked.idFile.type);
      file = { key, sha: checked.idFile.sha, type: checked.idFile.type, size: checked.idFile.bytes.length, name: checked.idFile.name };
    }
    if (file === null) throw new Error('impossible: a registration with no ID file passed the check above');
    const g = checked.guardian;
    await tx`
      insert into student_registrations (org_id, student_id, institute, course, year_of_study, mentor_id, interests, goals, portfolio_url,
        id_file_storage_key, id_file_sha256, id_file_media_type, id_file_byte_size, id_file_name,
        adult, guardian_name, guardian_email, guardian_phone, guardian_consent_at, status, submitted_at)
      values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${checked.institute}, ${checked.course}, ${checked.yearOfStudy},
        ${checked.mentorId}::uuid, ${checked.interests}::text[], ${checked.goals}::text[], ${checked.portfolioUrl},
        ${file.key}, ${file.sha}, ${file.type}, ${file.size}, ${file.name},
        ${checked.adult}, ${g?.name ?? null}, ${g?.email ?? null}, ${g?.phone ?? null}, ${g === null ? null : new Date()}, 'pending', now())
      on conflict (org_id, student_id) do update set
        institute = excluded.institute, course = excluded.course, year_of_study = excluded.year_of_study, mentor_id = excluded.mentor_id,
        interests = excluded.interests, goals = excluded.goals, portfolio_url = excluded.portfolio_url,
        id_file_storage_key = excluded.id_file_storage_key, id_file_sha256 = excluded.id_file_sha256, id_file_media_type = excluded.id_file_media_type,
        id_file_byte_size = excluded.id_file_byte_size, id_file_name = excluded.id_file_name,
        adult = excluded.adult, guardian_name = excluded.guardian_name, guardian_email = excluded.guardian_email,
        guardian_phone = excluded.guardian_phone,
        -- Consent given before and still given keeps its moment; a fresh tick is now.
        guardian_consent_at = case when excluded.guardian_consent_at is null then null
                                   else coalesce(student_registrations.guardian_consent_at, excluded.guardian_consent_at) end,
        status = 'pending', submitted_at = now(), decided_by = null, decided_at = null, decline_reason = null, updated_at = now()`;
    // The file it replaced, once nothing names it. Its key is the student's own, so no other row can.
    if (existing !== undefined && existing.id_file_storage_key !== file.key) await storage.delete(existing.id_file_storage_key).catch(() => undefined);
    const row = await mine(tx, membership.userId);
    if (row === undefined) throw new Error('impossible: the registration was written and is not readable to its student');

    // Tell whoever decides it: the named teacher, else the studio's owners.
    const to = await deciders(tx, membership.userId, row.mentor_id);
    const notify = row.mentor_id === null ? to : to.filter((d) => d.as === 'teacher');
    for (const d of notify) {
      const [u] = await tx<{ email: string }[]>`select email from users where id = ${d.id}::uuid`;
      if (u === undefined) continue;
      await enqueueMail(tx, membership, {
        to: u.email, kind: 'notify',
        ...layout({
          subject: `${row.student_name} sent their student registration`,
          heading: `${row.student_name} is waiting for your approval`,
          paragraphs: [`${row.course}, ${row.institute} · year of study: ${row.year_of_study}. Their student ID or admission letter is attached to the registration.`],
          button: { label: 'Open the registrations', href: `${options.publicUrl}/students/registrations` },
        }),
      });
    }
    return { registration: toRegistration(row), deciders: to };
  }));

  app.get('/v1/students/registration/id-file', orgRoute(async ({ tx, membership, reply }) => {
    const row = await mine(tx, membership.userId);
    if (row === undefined) return reply.code(404).send({ error: 'You have not sent a registration in this studio.' });
    return storage.presignDownload(row.id_file_storage_key, 60);
  }));

  /* ── the side that decides ── */

  app.get('/v1/students/registrations', orgRoute(async ({ tx, membership, request, reply }) => {
    const status = (request.query as Record<string, unknown>)['status'] ?? 'all';
    if (typeof status !== 'string' || !['pending', 'approved', 'declined', 'all'].includes(status)) {
      return reply.code(400).send({ error: 'status must be pending, approved, declined or all' });
    }
    // The table's policy has already narrowed this to what the caller may read: the owners every one, a teacher theirs.
    const rows = await tx.unsafe<Row[]>(`${SELECT} where r.student_id <> $1::uuid and ($2 = 'all' or r.status = $2)
      order by (r.status = 'pending') desc, r.submitted_at asc, r.id`, [membership.userId, status]);
    const owner = isOwner(membership);
    return {
      registrations: rows.map((r) => ({
        ...toRegistration(r),
        decideAs: r.mentor_id === membership.userId ? 'teacher' : owner ? 'owner' : null,
        canDecide: r.status === 'pending' && (owner || r.mentor_id === membership.userId),
      })),
    };
  }));

  /** One registration the caller may decide, or the reply that refuses. Invisible and absent read the same. */
  const decidable = async (tx: OrgTx, membership: Membership, id: string): Promise<Row | { status: number; error: string }> => {
    if (!UUID.test(id)) return { status: 404, error: 'registration not found' };
    const [row] = await tx.unsafe<Row[]>(`${SELECT} where r.id = $1::uuid`, [id]);
    if (row === undefined) return { status: 404, error: 'registration not found' };
    if (row.student_id === membership.userId || !(isOwner(membership) || row.mentor_id === membership.userId)) {
      return { status: 403, error: NOT_YOURS_TO_DECIDE };
    }
    return row;
  };

  app.get('/v1/students/registrations/:id/id-file', orgRoute(async ({ tx, membership, request, reply }) => {
    const found = await decidable(tx, membership, (request.params as { id: string }).id);
    if ('error' in found) return reply.code(found.status).send({ error: found.error });
    // Every look at a student's identity document is written down, as a KYC document's is (routes/files.ts).
    await tx`insert into audit_events (org_id, actor_user_id, action, target_kind, target_id)
             values (${membership.orgId}, ${membership.userId}, 'student.id_file.url', 'student_registration', ${found.id})`;
    return storage.presignDownload(found.id_file_storage_key, 60);
  }));

  const decide = (verdict: 'approved' | 'declined') => orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, verdict === 'declined' ? ['reason'] : []);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const reason = verdict === 'declined' ? words(body['reason'], 1000) : null;
    if (verdict === 'declined' && (reason === null || reason === undefined)) {
      return reply.code(400).send({ error: 'Say why it is declined (1,000 characters at most): the student reads it and corrects their registration.' });
    }
    const found = await decidable(tx, membership, (request.params as { id: string }).id);
    if ('error' in found) return reply.code(found.status).send({ error: found.error });
    if (found.status !== 'pending') return reply.code(409).send({ error: DECIDED_ALREADY });
    await tx`update student_registrations set status = ${verdict}, decided_by = ${membership.userId}::uuid, decided_at = now(),
      decline_reason = ${reason ?? null}, updated_at = now() where id = ${found.id}::uuid and status = 'pending'`;
    const [row] = await tx.unsafe<Row[]>(`${SELECT} where r.id = $1::uuid`, [found.id]);
    if (row === undefined) throw new Error('impossible: a decided registration is not readable to who decided it');
    const [studio] = await tx<{ name: string }[]>`select name from orgs`;
    await enqueueMail(tx, membership, {
      to: row.student_email, kind: 'notify',
      ...layout(verdict === 'approved'
        ? {
          subject: `Your student registration with ${studio?.name ?? 'your studio'} is approved`,
          heading: 'Your registration is approved',
          paragraphs: [`${row.decider_name ?? 'Your studio'} approved your registration (${referenceOf(row.id)}). Your assignments, moodboards and the community are waiting.`],
          button: { label: 'Open your workspace', href: `${options.publicUrl}/students` },
        }
        : {
          subject: `Your student registration with ${studio?.name ?? 'your studio'} needs a change`,
          heading: 'Your registration was declined',
          paragraphs: [`${row.decider_name ?? 'Your studio'} declined your registration (${referenceOf(row.id)}), and said why:`, reason ?? '', 'Correct it and send it again.'],
          button: { label: 'Correct your registration', href: `${options.publicUrl}/students/register` },
        }),
    });
    return { registration: { ...toRegistration(row), canDecide: false } };
  });

  app.post('/v1/students/registrations/:id/approve', decide('approved'));
  app.post('/v1/students/registrations/:id/decline', decide('declined'));
}
