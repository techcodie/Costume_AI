/**
 * THE TEACHER'S "CONSULT US" — his five services, and what each one asks.
 *
 * His 30 November top menu names the five and their captions; his file draws
 * nothing behind them. The questions are the ones that let the team answer
 * the request without writing back first. The shared questions are columns of
 * `consult_requests`; a service's own questions go in its `details`, which
 * 0152's app.consult_details_valid checks with exactly this list — the two
 * must agree, and the constraint tests and this module's parser are tested
 * against the same rows.
 *
 * Served to the form by GET /v1/consult/services, so the page never keeps a
 * second copy of the questions.
 */

export const CONSULT_SERVICES = ['design', 'merchandise', 'scripts', 'ai', 'ask'] as const;
export type ConsultService = (typeof CONSULT_SERVICES)[number];

/** The four the console's route moves a request between (0152). */
export const CONSULT_STATUSES = ['new', 'in_progress', 'answered', 'closed'] as const;
/** Every status a request may be in: the console's four, and sir's In review, Quoted, Scheduled and Done (0168). */
export const CONSULT_STORED_STATUSES = ['new', 'in_review', 'quoted', 'scheduled', 'done', 'closed', 'in_progress', 'answered'] as const;
export type ConsultStatus = (typeof CONSULT_STORED_STATUSES)[number];

/** What a status says to the person who asked. */
export const CONSULT_STATUS_LABEL: Readonly<Record<ConsultStatus, string>> = {
  new: 'Sent — the team has not picked it up yet',
  in_progress: 'The team is working on it',
  answered: 'Answered — see your email',
  closed: 'Closed',
  in_review: 'In review — the team is reading it',
  quoted: 'Quoted — the team sent you a quote',
  scheduled: 'In progress — the work is under way',
  done: 'Done',
};

/**
 * SIR'S PROGRESS STEPS (his Consult us drawer, "Progress shown to the customer"): the same five the person
 * reads on their own page. `at` is the last step reached; a closed request is closed wherever it stopped.
 */
export const CONSULT_STEPS = ['Received', 'In review', 'Quoted', 'In progress', 'Done'] as const;
const STEP_AT: Readonly<Record<ConsultStatus, number>> = {
  new: 0, in_review: 1, in_progress: 1, quoted: 2, scheduled: 3, done: 4, answered: 4, closed: 4,
};
export function consultProgress(status: ConsultStatus): { steps: readonly string[]; at: number; closed: boolean } {
  return { steps: CONSULT_STEPS, at: STEP_AT[status], closed: status === 'closed' };
}

export const AI_SERVICES = [
  { key: 'research', label: 'Costume research from your own library' },
  { key: 'breakdown', label: 'Script breakdowns for many scripts' },
  { key: 'transcription', label: 'Transcribing interviews and reference videos' },
  { key: 'images', label: 'Reference images and look boards' },
  { key: 'budgeting', label: 'Budgets and costing' },
  { key: 'other', label: 'Something else' },
] as const;

/** One of a service's own questions. `key` is its name in `details`. */
export interface ConsultQuestion {
  key: string;
  label: string;
  kind: 'whole' | 'day' | 'text' | 'choices';
  required: boolean;
  hint?: string;
  min?: number;
  max?: number;
  choices?: readonly { key: string; label: string }[];
}

export interface ConsultServiceDef {
  key: ConsultService;
  /** His menu's words, exactly. */
  label: string;
  caption: string;
  /** What the service is, in a sentence, for its page. */
  about: string;
  /** Which shared questions the form shows. The message is always asked. */
  asks: { production: boolean; contentType: boolean; startOn: boolean; budget: boolean };
  questions: readonly ConsultQuestion[];
}

export const CONSULT: readonly ConsultServiceDef[] = [
  {
    key: 'design', label: 'Design a movie project', caption: 'Consult on costume design',
    about: 'Our designers work with your costume department on a film, a series or a show — the looks, the plan and the fittings.',
    asks: { production: true, contentType: true, startOn: true, budget: true },
    questions: [
      { key: 'characters', label: 'How many characters to dress', kind: 'whole', required: false, min: 1, max: 5000 },
      { key: 'shootDays', label: 'Shoot days', kind: 'whole', required: false, min: 1, max: 1000 },
    ],
  },
  {
    key: 'merchandise', label: 'Manufacture movie merchandise', caption: 'From idea to made product',
    about: 'From the idea to the made product: merchandise for a release, a promotion or a crew.',
    asks: { production: true, contentType: false, startOn: false, budget: true },
    questions: [
      { key: 'items', label: 'What to make', kind: 'text', required: true, max: 300, hint: 'e.g. tote bags, tees and enamel pins' },
      { key: 'pieces', label: 'How many pieces in all', kind: 'whole', required: true, min: 1, max: 1_000_000 },
      { key: 'deliverBy', label: 'Needed by', kind: 'day', required: false },
    ],
  },
  {
    key: 'scripts', label: 'Prepare multiple scripts', caption: 'Scene and script breakdowns',
    about: 'Scene and script breakdowns prepared for several scripts at once, ready for the costume department.',
    asks: { production: true, contentType: true, startOn: false, budget: true },
    questions: [
      { key: 'scripts', label: 'How many scripts', kind: 'whole', required: true, min: 1, max: 500 },
      { key: 'pages', label: 'Pages in all, roughly', kind: 'whole', required: false, min: 1, max: 20000 },
      { key: 'deadline', label: 'Needed by', kind: 'day', required: false },
    ],
  },
  {
    key: 'ai', label: 'Implement AI services', caption: 'AI inside your movie project',
    about: 'AI set up inside your project: research, breakdowns, transcription, images or budgeting.',
    asks: { production: true, contentType: true, startOn: true, budget: true },
    questions: [
      { key: 'services', label: 'Which services', kind: 'choices', required: true, choices: AI_SERVICES },
    ],
  },
  {
    key: 'ask', label: 'Ask us more', caption: 'Anything else, just ask',
    about: 'Anything else — write it and the team answers.',
    asks: { production: false, contentType: false, startOn: false, budget: false },
    questions: [],
  },
];

export function consultService(key: string): ConsultServiceDef | undefined {
  return CONSULT.find((s) => s.key === key);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A calendar day that exists, written YYYY-MM-DD (2027-02-30 is not one), in the years a request can mean.
 *
 * Bounded because JavaScript and Postgres disagree outside them: `0000-01-01` is a real day to `Date` and not to
 * Postgres, which has no year zero — the `date` column raised 22008 and 0152's app.consult_day refused it, and either
 * way the person got a 500 instead of "is a date".
 */
export function realDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return false;
  return value >= '2000-01-01' && value <= '2100-12-31';
}

/**
 * Text Postgres can store. A NUL (U+0000) is refused by a `text` column (22021) and by `jsonb` (22P05) — as a 500, after
 * everything else had passed. Refused here, with the field's own sentence, before anything is written.
 */
export function storableText(value: string): boolean {
  return !value.includes('\u0000');
}

/** A trimmed string of at most `max` characters, or null when absent or blank; undefined when it is not text, too long, or not storable. */
export function plainText(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !storableText(value)) return undefined;
  const t = value.trim();
  if (t === '') return null;
  return t.length <= max ? t : undefined;
}

/**
 * A service's own answers, checked as app.consult_details_valid checks them:
 * only its keys, the required ones present, every value its kind. Empty
 * answers to optional questions are left out rather than stored blank.
 * Returns the object to store, or the sentence that says what is wrong.
 */
export function parseDetails(def: ConsultServiceDef, raw: unknown): { ok: true; details: Record<string, unknown> } | { ok: false; error: string } {
  const given = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const known = new Set(def.questions.map((q) => q.key));
  for (const k of Object.keys(given)) {
    if (!known.has(k)) return { ok: false, error: `“${def.label}” does not ask for ${k}.` };
  }
  const details: Record<string, unknown> = {};
  for (const q of def.questions) {
    const v = given[q.key];
    const blank = v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
    if (blank) {
      if (q.required) return { ok: false, error: `Answer “${q.label}”.` };
      continue;
    }
    if (q.kind === 'whole') {
      const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v.trim()) : Number.NaN;
      if (!Number.isInteger(n) || n < (q.min ?? 1) || n > (q.max ?? Number.MAX_SAFE_INTEGER)) {
        return { ok: false, error: `“${q.label}” is a whole number from ${(q.min ?? 1).toLocaleString('en-IN')} to ${(q.max ?? 0).toLocaleString('en-IN')}.` };
      }
      details[q.key] = n;
    } else if (q.kind === 'day') {
      if (!realDay(v)) return { ok: false, error: `“${q.label}” is a date.` };
      details[q.key] = v;
    } else if (q.kind === 'text') {
      if (typeof v !== 'string' || !storableText(v) || v.trim().length > (q.max ?? 300)) return { ok: false, error: `“${q.label}” is at most ${q.max ?? 300} characters.` };
      details[q.key] = v.trim();
    } else {
      const keys = new Set((q.choices ?? []).map((c) => c.key));
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !keys.has(x)) || new Set(v).size !== v.length) {
        return { ok: false, error: `Choose from the list for “${q.label}”.` };
      }
      details[q.key] = v;
    }
  }
  return { ok: true, details };
}

/** The answers in words, one line each, for the team's email and the person's confirmation. */
export function detailsInWords(def: ConsultServiceDef, details: Record<string, unknown>): string[] {
  return def.questions.flatMap((q) => {
    const v = details[q.key];
    if (v === undefined) return [];
    if (q.kind === 'choices' && Array.isArray(v)) {
      return [`${q.label}: ${v.map((k) => q.choices?.find((c) => c.key === k)?.label ?? String(k)).join(', ')}`];
    }
    return [`${q.label}: ${typeof v === 'number' ? v.toLocaleString('en-IN') : String(v)}`];
  });
}
