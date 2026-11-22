/**
 * THE EIGHT ROLES AND THEIR FIVE QUESTIONS (preview36 `ROLE_DEFS`) — Update 5,
 * Prompt 6. The questions live HERE, in one place: the web reads them from
 * `GET /v1/roles`, and sign-up and the account page are validated against
 * them (known keys only, an option from the list, text up to 200 characters).
 * Where each role starts (its tiles) is the web's (`apps/web/lib/roles.ts`).
 * Each description is the HTML's `desc`, word for word (Update 5, Prompt 18.4,
 * where the sign-in's role cards show it); the web's copy says the same.
 */
export const PERSONAS = ['production', 'designer', 'tailor', 'freelancer', 'cast', 'crew', 'director', 'student'] as const;
export type Persona = (typeof PERSONAS)[number];
export const isPersona = (v: unknown): v is Persona => typeof v === 'string' && (PERSONAS as readonly string[]).includes(v);

/** Who gets an organisation of their own at sign-up; the rest join a production by invitation. */
export const OWN_ORGANISATION: readonly Persona[] = ['designer', 'production', 'tailor', 'freelancer', 'student'];

export interface RoleQuestion { key: string; label: string; kind: 'text' | 'select' | 'multi'; options?: readonly string[] }
export interface RoleDef { key: Persona; label: string; description: string; questions: readonly RoleQuestion[] }

const FORMATS = ['Feature Film', 'TV Series', 'OTT Series', 'Web Series', 'Commercial'] as const;
const YEARS = ['0–2', '3–5', '6–10', '10+'] as const;

export const ROLES: readonly RoleDef[] = [
  {
    key: 'production', label: 'Production House', description: 'Studios & producers — projects, designer hierarchy, approvals.',
    questions: [
      { key: 'banner', label: 'Production house or banner name', kind: 'text' },
      { key: 'formats', label: 'What do you produce?', kind: 'multi', options: FORMATS },
      { key: 'city', label: 'Head-office city', kind: 'text' },
      { key: 'perYear', label: 'Productions a year', kind: 'select', options: ['1–2', '3–5', '6–10', '10+'] },
      { key: 'budget', label: 'Typical costume budget for a production', kind: 'select', options: ['Under ₹10 L', '₹10 L – ₹50 L', '₹50 L – ₹2 Cr', '₹2 Cr +'] },
    ],
  },
  {
    key: 'designer', label: 'Costume Designer', description: 'Lead designers — build projects, characters & your team.',
    questions: [
      { key: 'studio', label: 'Studio or professional name', kind: 'text' },
      { key: 'years', label: 'Years of experience', kind: 'select', options: YEARS },
      { key: 'specialisation', label: 'Specialisation', kind: 'multi', options: ['Period', 'Contemporary', 'Fantasy', 'Action', 'Commercial'] },
      { key: 'formats', label: 'Formats you design for', kind: 'multi', options: FORMATS },
      { key: 'portfolio', label: 'Portfolio or IMDb link', kind: 'text' },
    ],
  },
  {
    key: 'tailor', label: 'Tailor', description: 'Workshops & masters — orders, sizes, fittings.',
    questions: [
      { key: 'workshop', label: 'Workshop name', kind: 'text' },
      { key: 'area', label: 'City or area', kind: 'text' },
      { key: 'specialities', label: 'Specialities', kind: 'multi', options: ['Stitching', 'Embroidery', 'Period wear', 'Alterations', 'Leather'] },
      { key: 'capacity', label: 'Garments a month', kind: 'select', options: ['Under 50', '50–150', '150–400', '400+'] },
      { key: 'rush', label: 'Rush-order turnaround', kind: 'select', options: ['24 hours', '2–3 days', '1 week', 'Not available'] },
    ],
  },
  {
    key: 'freelancer', label: 'Freelancer', description: 'Stylists, illustrators, pattern makers, buyers.',
    questions: [
      { key: 'skill', label: 'Main skill', kind: 'select', options: ['Stylist', 'Illustrator', 'Pattern maker', 'Dresser', 'Buyer or sourcing', 'Graphic designer'] },
      { key: 'years', label: 'Years of experience', kind: 'select', options: YEARS },
      { key: 'dayRate', label: 'Day rate (₹)', kind: 'text' },
      { key: 'availability', label: 'Availability', kind: 'select', options: ['Now', 'Within two weeks', 'Next month', 'Weekends only'] },
      { key: 'portfolio', label: 'Portfolio link', kind: 'text' },
    ],
  },
  {
    key: 'cast', label: 'Cast', description: 'Actors — your projects, scenes and looks to review.',
    questions: [
      { key: 'screenName', label: 'Screen name', kind: 'text' },
      { key: 'agency', label: 'Agency or manager', kind: 'text' },
      { key: 'height', label: 'Height', kind: 'text' },
      { key: 'sizes', label: 'Standard sizes (shirt, waist, shoe)', kind: 'text' },
      { key: 'fitting', label: 'Fitting notes or fabric sensitivities', kind: 'text' },
    ],
  },
  {
    key: 'crew', label: 'Crew', description: 'Wardrobe, HMU, art, continuity & production crew.',
    questions: [
      { key: 'department', label: 'Department', kind: 'select', options: ['Wardrobe', 'Hair & Makeup', 'Art', 'Continuity', 'Camera', 'Production'] },
      { key: 'designation', label: 'Designation', kind: 'text' },
      { key: 'years', label: 'Years of experience', kind: 'select', options: YEARS },
      { key: 'production', label: 'Current production', kind: 'text' },
      { key: 'phone', label: 'Phone for call sheets', kind: 'text' },
    ],
  },
  {
    key: 'director', label: 'Director', description: 'Review and approve looks, scene by scene.',
    questions: [
      { key: 'credit', label: 'Name as credited', kind: 'text' },
      { key: 'production', label: 'Current production', kind: 'text' },
      { key: 'formats', label: 'Formats you direct', kind: 'multi', options: FORMATS },
      { key: 'house', label: 'Production house', kind: 'text' },
      { key: 'approves', label: 'How do you approve looks?', kind: 'select', options: ['Scene by scene', 'Character by character', 'In a weekly batch'] },
    ],
  },
  {
    key: 'student', label: 'Student', description: 'Learners — assignments, moodboards & community.',
    questions: [
      { key: 'institute', label: 'Institute', kind: 'text' },
      { key: 'programme', label: 'Programme and semester', kind: 'text' },
      { key: 'interest', label: 'Area of interest', kind: 'multi', options: ['Film costume', 'Fashion', 'Textiles', 'Styling', 'Merchandise'] },
      { key: 'graduation', label: 'Graduation year', kind: 'select', options: ['2026', '2027', '2028', '2029', '2030'] },
      { key: 'lookingFor', label: 'Looking for', kind: 'multi', options: ['An internship', 'Assisting a designer', 'A portfolio review', 'A mentor'] },
    ],
  },
];

const MAX_TEXT = 200;

/**
 * A role's answers, checked: known keys only, an option from the list for a
 * choice, text up to 200 characters. A blank answer is left out, not stored.
 */
export function checkAnswers(persona: Persona, raw: unknown): { ok: true; answers: Record<string, string | string[]> } | { ok: false; error: string } {
  const role = ROLES.find((r) => r.key === persona);
  if (role === undefined) return { ok: false, error: 'that role is not one of the eight' };
  if (raw === undefined || raw === null) return { ok: true, answers: {} };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'answers must be an object of question keys' };
  const answers: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const q = role.questions.find((x) => x.key === key);
    if (q === undefined) return { ok: false, error: `${key} is not one of the ${role.label} questions` };
    if (q.kind === 'multi') {
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !(q.options ?? []).includes(v))) {
        return { ok: false, error: `${q.label}: choose from the list` };
      }
      if (value.length > 0) answers[key] = [...new Set(value as string[])];
    } else if (typeof value !== 'string') {
      return { ok: false, error: `${q.label}: must be text` };
    } else if (value.trim() === '') {
      continue;
    } else if (q.kind === 'select' && !(q.options ?? []).includes(value)) {
      return { ok: false, error: `${q.label}: choose from the list` };
    } else if (value.trim().length > MAX_TEXT) {
      return { ok: false, error: `${q.label}: ${MAX_TEXT} characters or fewer` };
    } else {
      answers[key] = value.trim();
    }
  }
  return { ok: true, answers };
}

/** The name an organisation is given at sign-up: the role's first answer (e.g. "Studio or professional name"), else the person's name. */
export function organisationName(persona: Persona, answers: Record<string, string | string[]>, name: string): string {
  const first = ROLES.find((r) => r.key === persona)?.questions[0]?.key;
  const from = first === undefined ? undefined : answers[first];
  return (typeof from === 'string' && from !== '' ? from : name).slice(0, 120);
}
