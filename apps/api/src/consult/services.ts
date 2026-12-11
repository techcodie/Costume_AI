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
 *
 * 0190 · sir's 10 December pages ask more: the movie-project wizard's seven
 * steps, the scripts page's stages and his six AI services. Their lists are
 * below, in his words, and 0190's app.consult_details_valid has the same.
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

/*
 * SIR'S 10 DECEMBER LISTS, in his words. The words are what is stored (0190's app.consult_details_valid has the
 * same lists), so a request reads the same in the CMS as on the page it came from.
 */
const said = (words: readonly string[]): readonly { key: string; label: string }[] => words.map((w) => ({ key: w, label: w }));
/** His "What is it exactly?" */
export const PRODUCTION_KINDS = ['Feature film', 'OTT series', 'Web series', 'TV serial', 'Short film', 'Documentary', 'Ad film / TVC',
  'Music video', 'Theatre / stage', 'Fashion show', 'Photoshoot', 'Event / wedding'] as const;
export const INDUSTRIES = ['Bollywood', 'Hollywood', 'Kollywood', 'Tollywood', 'Nollywood', 'K-cinema', 'European film', 'OTT series',
  'Ad film / TVC', 'Theatre', 'Music video'] as const;
export const GENRES = ['Period drama', 'Mythology', 'Historical war', 'Fantasy', 'Sci-fi', 'Romance', 'Crime thriller', 'Comedy', 'Biopic',
  'Horror', 'Family drama', 'Western', 'Animation'] as const;
/** His "Are you looking for" */
export const LOOKING_FOR = ['Lead characters', 'Supporting cast', 'Villains / antagonists', 'Ensemble and groups', 'Background crowd',
  'Child artists', 'Dance and song costumes', 'Fantasy / creature looks'] as const;
/** A character row's role. */
export const CAST_ROLES = ['Lead', 'Co-lead', 'Supporting', 'Antagonist', 'Cameo', 'Ensemble', 'Child', 'Dancer'] as const;
/** His "Costume budget" bands: stored as the budget column's words, never parsed into a figure. */
export const BUDGET_BANDS = ['Under ₹5 lakh', '₹5–10 lakh', '₹10–25 lakh', '₹25–50 lakh', '₹50 lakh – 1 crore', '₹1 – 3 crore',
  'Above ₹3 crore', 'Not decided'] as const;
export const TIMELINES = ['Under 1 month', '1–3 months', '3–6 months', '6–12 months', 'Over a year', 'Flexible'] as const;
export const SCOPES = [
  { key: 'design', label: 'Design only' },
  { key: 'make', label: 'Design and manufacture' },
] as const;
/** His Prepare multiple scripts: how many ideas, the genre mix, and what we deliver. */
export const SCRIPT_IDEAS = ['10', '20', '30'] as const;
export const GENRE_MIX = ['Mixed genres', ...GENRES] as const;
export const DELIVER_AS = ['Documents', 'One-page outlines', 'Full treatments'] as const;
/** His Implement AI services: the six he offers. */
export const IMPLEMENT_SERVICES = [
  { key: 'design_map', label: 'Design mapping' },
  { key: 'scene_research', label: 'Scene research' },
  { key: 'content_studio', label: 'Content studio' },
  { key: 'costume_intelligence', label: 'Costume intelligence' },
  { key: 'admin_dashboards', label: 'Admin dashboards' },
  { key: 'design_studio', label: 'Design studio' },
] as const;

/** One of his character rows, as stored. */
export interface CastRow { name: string; role: string; look?: string; ref?: string; from: number; to: number }
export const MAX_CAST_ROWS = 100;

/** One of a service's own questions. `key` is its name in `details`. */
export interface ConsultQuestion {
  key: string;
  label: string;
  /** choice: one from the list; choices: one or more; rows: his character rows. */
  kind: 'whole' | 'day' | 'text' | 'choice' | 'choices' | 'rows';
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
  /** Which shared questions the form shows. */
  asks: { production: boolean; contentType: boolean; startOn: boolean; budget: boolean };
  /** 0190: the production's name is required (his scripts page: "Name your script first"). */
  productionRequired: boolean;
  /**
   * 0190: whether the message is required. 'unlessScript' — his wizard asks for "a short brief, or upload the script
   * as a PDF", so either does. Scripts and AI services carry their own answers instead.
   */
  message: 'required' | 'unlessScript' | 'optional';
  questions: readonly ConsultQuestion[];
}

export const CONSULT: readonly ConsultServiceDef[] = [
  {
    key: 'design', label: 'Design a movie project', caption: 'Consult on costume design',
    about: 'Our designers work with your costume department on a film, a series or a show — the looks, the plan and the fittings.',
    asks: { production: true, contentType: true, startOn: true, budget: true },
    productionRequired: false, message: 'unlessScript',
    // His seven-step wizard (10 December), in his order and words.
    questions: [
      { key: 'kind', label: 'What is it exactly?', kind: 'choice', required: false, choices: said(PRODUCTION_KINDS) },
      { key: 'industry', label: 'Industry', kind: 'choice', required: false, choices: said(INDUSTRIES) },
      { key: 'genres', label: 'Genre', kind: 'choices', required: false, choices: said(GENRES) },
      { key: 'want', label: 'Are you looking for', kind: 'choices', required: false, choices: said(LOOKING_FOR) },
      { key: 'characters', label: 'Total characters', kind: 'whole', required: false, min: 1, max: 5000 },
      { key: 'cast', label: 'Characters', kind: 'rows', required: false, max: MAX_CAST_ROWS },
      { key: 'refs', label: 'Reference movies or YouTube links for the overall look', kind: 'text', required: false, max: 2000 },
      { key: 'songs', label: 'Songs', kind: 'whole', required: false, min: 0, max: 200 },
      { key: 'scenes', label: 'Scenes', kind: 'whole', required: false, min: 0, max: 5000 },
      { key: 'locations', label: 'Locations', kind: 'whole', required: false, min: 0, max: 2000 },
      { key: 'shootDays', label: 'Shoot days', kind: 'whole', required: false, min: 1, max: 1000 },
      { key: 'exactBudget', label: 'Exact budget', kind: 'text', required: false, max: 120 },
      { key: 'timeline', label: 'Timeline', kind: 'choice', required: false, choices: said(TIMELINES) },
      { key: 'scope', label: 'What do you need from us', kind: 'choice', required: false, choices: SCOPES },
      { key: 'remarks', label: 'Your remarks', kind: 'text', required: false, max: 2000 },
    ],
  },
  {
    key: 'merchandise', label: 'Manufacture movie merchandise', caption: 'From idea to made product',
    about: 'From the idea to the made product: merchandise for a release, a promotion or a crew.',
    asks: { production: true, contentType: false, startOn: false, budget: true },
    productionRequired: false, message: 'required',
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
    // His 10 December page: name it, then the premise (the message), then the stages; the count and pages stay for
    // requests sent before it.
    productionRequired: true, message: 'optional',
    questions: [
      { key: 'scripts', label: 'How many scripts', kind: 'whole', required: false, min: 1, max: 500 },
      { key: 'pages', label: 'Pages in all, roughly', kind: 'whole', required: false, min: 1, max: 20000 },
      { key: 'deadline', label: 'Needed by', kind: 'day', required: false },
      { key: 'characterNotes', label: 'Characters', kind: 'text', required: false, max: 4000 },
      { key: 'world', label: 'World and look', kind: 'text', required: false, max: 4000 },
      { key: 'beats', label: 'Scene beats', kind: 'text', required: false, max: 4000 },
      { key: 'tone', label: 'Tone and notes', kind: 'text', required: false, max: 4000 },
      { key: 'ideas', label: 'Script ideas', kind: 'choice', required: false, choices: said(SCRIPT_IDEAS) },
      { key: 'genreMix', label: 'Genre mix', kind: 'choice', required: false, choices: said(GENRE_MIX) },
      { key: 'deliverAs', label: 'Deliver as', kind: 'choice', required: false, choices: said(DELIVER_AS) },
    ],
  },
  {
    key: 'ai', label: 'Implement AI services', caption: 'AI inside your movie project',
    about: 'AI set up inside your project: research, breakdowns, transcription, images or budgeting.',
    asks: { production: true, contentType: true, startOn: true, budget: true },
    // One list or the other (parseDetails asks for at least one service between them): his six, or 0152's.
    productionRequired: false, message: 'optional',
    questions: [
      { key: 'implement', label: 'Services to implement', kind: 'choices', required: false, choices: IMPLEMENT_SERVICES },
      { key: 'services', label: 'Which services', kind: 'choices', required: false, choices: AI_SERVICES },
    ],
  },
  {
    key: 'ask', label: 'Ask us more', caption: 'Anything else, just ask',
    about: 'Anything else — write it and the team answers.',
    asks: { production: false, contentType: false, startOn: false, budget: false },
    productionRequired: false, message: 'required',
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
    } else if (q.kind === 'choice') {
      if (typeof v !== 'string' || !(q.choices ?? []).some((c) => c.key === v)) return { ok: false, error: `Choose from the list for “${q.label}”.` };
      details[q.key] = v;
    } else if (q.kind === 'rows') {
      const rows = parseCast(v);
      if (typeof rows === 'string') return { ok: false, error: rows };
      if (rows.length > 0) details[q.key] = rows;
    } else {
      const keys = new Set((q.choices ?? []).map((c) => c.key));
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !keys.has(x)) || new Set(v).size !== v.length) {
        return { ok: false, error: `Choose from the list for “${q.label}”.` };
      }
      details[q.key] = v;
    }
  }
  // His AI services page: "Select at least one service".
  if (def.key === 'ai' && details['implement'] === undefined && details['services'] === undefined) {
    return { ok: false, error: 'Select at least one service.' };
  }
  return { ok: true, details };
}

/**
 * His character rows. A row with no name is a row he left blank (his wizard starts with one), so it is left out
 * rather than refused; a named row is whole: a role from his list, the look and a reference at most 600 and 300
 * characters, and where in the film they appear, a% to b%, a ≤ b. The sentence says which row is wrong.
 */
export function parseCast(raw: unknown): CastRow[] | string {
  if (!Array.isArray(raw)) return 'The characters are a list of rows.';
  const out: CastRow[] = [];
  for (const [i, r] of raw.entries()) {
    if (typeof r !== 'object' || r === null || Array.isArray(r)) return `Character ${i + 1} is not a row.`;
    const row = r as Record<string, unknown>;
    for (const k of Object.keys(row)) {
      if (!['name', 'role', 'look', 'ref', 'from', 'to'].includes(k)) return `A character row does not ask for ${k}.`;
    }
    const name = plainText(row['name'], 120);
    if (name === undefined) return `Character ${i + 1}: the name is at most 120 characters.`;
    if (name === null) continue;
    const role = row['role'] ?? 'Lead';
    if (typeof role !== 'string' || !(CAST_ROLES as readonly string[]).includes(role)) return `${name}: choose the role from the list.`;
    const look = plainText(row['look'], 600);
    if (look === undefined) return `${name}: the look is at most 600 characters.`;
    const ref = plainText(row['ref'], 300);
    if (ref === undefined) return `${name}: the reference is at most 300 characters.`;
    const from = row['from'] ?? 0;
    const to = row['to'] ?? 100;
    if (typeof from !== 'number' || typeof to !== 'number' || !Number.isInteger(from) || !Number.isInteger(to)
      || from < 0 || to > 100 || from > to) {
      return `${name}: “Appears in the film” runs from 0% to 100%, the start first.`;
    }
    out.push({ name, role, ...(look === null ? {} : { look }), ...(ref === null ? {} : { ref }), from, to });
  }
  if (out.length > MAX_CAST_ROWS) return `At most ${MAX_CAST_ROWS} characters in one request.`;
  return out;
}

/** The answers in words, one line each, for the team's email and the person's confirmation. */
export function detailsInWords(def: ConsultServiceDef, details: Record<string, unknown>): string[] {
  return def.questions.flatMap((q) => {
    const v = details[q.key];
    if (v === undefined) return [];
    if (q.kind === 'choices' && Array.isArray(v)) {
      return [`${q.label}: ${v.map((k) => q.choices?.find((c) => c.key === k)?.label ?? String(k)).join(', ')}`];
    }
    if (q.kind === 'choice') return [`${q.label}: ${q.choices?.find((c) => c.key === v)?.label ?? String(v)}`];
    if (q.kind === 'rows' && Array.isArray(v)) {
      return (v as CastRow[]).map((r) => `Character: ${r.name} · ${r.role} · in the film ${r.from}% to ${r.to}%${r.look === undefined ? '' : ` · ${r.look}`}${r.ref === undefined ? '' : ` · ${r.ref}`}`);
    }
    return [`${q.label}: ${typeof v === 'number' ? v.toLocaleString('en-IN') : String(v)}`];
  });
}
