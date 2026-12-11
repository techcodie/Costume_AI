/**
 * THE TEACHER'S "CONSULT US" (his 30 November top menu) — what the pages
 * read. No React here, so a spec can import it.
 *
 * The services' names and captions are his menu's (lib/studio.ts STUDIO_TOP.con),
 * the one place they are written in the web app. What each service ASKS is
 * the API's (apps/api/src/consult/services.ts, served by /v1/consult/services),
 * so the form and the check that refuses a bad request are the same list.
 */
import { STUDIO_TOP } from './studio';

export const CONSULT_KEYS = ['design', 'merchandise', 'scripts', 'ai', 'ask'] as const;
export type ConsultKey = (typeof CONSULT_KEYS)[number];

export function isConsultKey(v: string): v is ConsultKey {
  return (CONSULT_KEYS as readonly string[]).includes(v);
}

/** His menu's entry for a service: its label and caption. */
export function consultMenuItem(key: string): { label: string; caption: string } | undefined {
  const item = STUDIO_TOP['con']?.items.find((i) => i.key === `consult-${key}`);
  return item === undefined ? undefined : { label: item.label, caption: item.caption };
}

/** His menu's caption for Consult us itself. */
export const CONSULT_CAPTION = STUDIO_TOP['con']?.cap ?? '';

/** As GET /v1/consult/services sends them. 0190 added `choice` (one from the list) and `rows` (his character rows). */
export interface ConsultQuestion {
  key: string; label: string; kind: 'whole' | 'day' | 'text' | 'choice' | 'choices' | 'rows'; required: boolean;
  hint?: string; min?: number; max?: number; choices?: readonly { key: string; label: string }[];
}
export interface ConsultServiceDef {
  key: ConsultKey; label: string; caption: string; about: string;
  asks: { production: boolean; contentType: boolean; startOn: boolean; budget: boolean };
  /** 0190: the production's name is required (his scripts page), and whether the message is. */
  productionRequired?: boolean;
  message?: 'required' | 'unlessScript' | 'optional';
  questions: readonly ConsultQuestion[];
}

/** The choices one of a service's questions offers, from the API's list (never a second copy here). */
export function choicesOf(def: ConsultServiceDef, key: string): readonly { key: string; label: string }[] {
  return def.questions.find((q) => q.key === key)?.choices ?? [];
}

/** As GET /v1/consult/requests/mine sends them. */
export interface ConsultMine {
  id: string; service: string; serviceLabel: string; productionName: string | null; message: string | null;
  status: 'new' | 'in_review' | 'quoted' | 'scheduled' | 'done' | 'closed' | 'in_progress' | 'answered'; statusLabel: string; statusChangedAt: string | null; createdAt: string;
  confirmationMailId: string | null;
  /** 0168 · sir's five steps (Received, In review, Quoted, In progress, Done), as his drawer shows them to the team. */
  progress: ConsultProgress;
}
export interface ConsultProgress { steps: string[]; at: number; closed: boolean }

/** A day and time as the studio reads them (India). */
export function dayTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
}

/* ── 0190 · sir's 10 December Ask us more: the calendar and a booked call ── */

/** As GET /v1/consult/slots sends it: the hours, and one day's half hours. */
export interface CallHours { days: number[]; opens: string; closes: string; breakFrom?: string; breakTo?: string }
export interface CallSlot { time: string; free: boolean; why?: 'taken' | 'too-soon' }
export interface SlotsAnswer {
  timeZone: string; hours: CallHours; hoursInWords: string; today: string; lastDay: string; leadHours: number; minutes: number;
  lengths: number[]; modes: string[]; topics: string[]; roles: string[];
  date: string | null; closed: null | 'past' | 'closed-day' | 'too-far'; slots: CallSlot[];
}

/** As GET /v1/care/calls/mine sends a call; `booking` is set for one booked on his pages. */
export interface CallMine {
  id: string; topic: string; onDate: string; atTime: string; minutes: number; timeZone: string;
  state: 'requested' | 'handled' | 'confirmed' | 'declined' | 'cancelled'; decidedAt: string | null; createdAt: string;
  status: string;
  booking: null | {
    slot: string; mode: string; phone: string | null; house: string | null; role: string | null; query: string | null; name: string;
    requestId: string | null; cancelledAt: string | null; canCancel: boolean; progress: ConsultProgress;
  };
}

/**
 * His Ask us more timeline, in his words. "Slot confirmed" says email only: WhatsApp messages are not connected yet
 * (the API's cms/messages.ts records them as not sent), so the page does not promise one.
 */
export const ASK_STEPS: readonly { name: string; says: string; when: string }[] = [
  { name: 'Query sent', says: 'You send the form with a date and a time.', when: 'Now' },
  { name: 'Admin reads it', says: 'Our admin team reads your query and prepares.', when: 'Within 24 h' },
  { name: 'Slot confirmed', says: 'You get an email confirming the slot.', when: 'Same day' },
  { name: 'Consulting call', says: 'We talk, 30 minutes by default.', when: 'On your slot' },
  { name: 'Notes sent', says: 'A short note with next steps and a quote.', when: 'Next day' },
];

/** "2:30 PM" for a half hour written 14:30. */
export function clockWords(hhmm: string): string {
  const h = Number(hhmm.slice(0, 2));
  const m = hhmm.slice(3, 5);
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "Wed 16 Dec" for a YYYY-MM-DD, as his calendar's summary writes it. */
export function dayWords(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** A booked slot's IST date and time, from the instant the API sends. IST is UTC+5:30 all year. */
export function istParts(iso: string): { date: string; time: string } {
  const at = new Date(new Date(iso).getTime() + 330 * 60_000).toISOString();
  return { date: at.slice(0, 10), time: at.slice(11, 16) };
}

/** An instant as RFC 5545 writes one in UTC: 20261216T083000Z. */
function icsUtc(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * His "Add to calendar": an .ics for the booked call (RFC 5545, one VEVENT, CRLF lines). Built from what the API
 * answered for the booking, never from what the form typed. The start is written in UTC (IST is UTC+5:30 all year):
 * a TZID would need a VTIMEZONE block in the file (RFC 5545 §3.2.19), and a bare UTC time needs nothing.
 * TEXT values escape backslash, semicolon, comma and newline (§3.3.11).
 */
export function callIcs(c: { id: string; date: string; time: string; minutes: number; mode: string; topic: string }, now: Date = new Date()): string {
  const esc = (t: string): string => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const [y, mo, d] = c.date.split('-').map(Number);
  const [h, mi] = c.time.split(':').map(Number);
  const start = Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1, h ?? 0, mi ?? 0) - 330 * 60_000;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CostumeAI//Consult//EN', 'BEGIN:VEVENT',
    `UID:${c.id}@costumeai`, `DTSTAMP:${icsUtc(now.getTime())}`,
    `DTSTART:${icsUtc(start)}`, `DURATION:PT${c.minutes}M`,
    'SUMMARY:CostumeAI consulting call', `DESCRIPTION:${esc(`${c.mode} · ${c.topic}`)}`,
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

/* ── 0190 · sir's 10 December service pages: the words his pages say about themselves ── */

/** His confidentiality box. "Encrypted" is said only of what is: the connection, not storage (a question for sir). */
export const CONFIDENTIAL = 'Everything you enter is confidential. Only the CostumeAI admin team can see it.';
export const CONFIDENTIAL_POINTS: readonly [string, string][] = [
  ['Admin team only', 'Only the CostumeAI admin team opens it.'],
  ['Never shared', 'Hidden from designers, tailors and vendors.'],
  ['NDA on request', 'Ask for a signed NDA first.'],
  ['Secure connection', 'Protected in transit.'],
];

/** His wizard's banners (Design a movie project). */
export const DESIGN_BANNERS: readonly { title: string; line: string; tag: string }[] = [
  { title: 'Plan and execute a movie project', line: 'Costume design with CostumeAI, inside your budget.', tag: 'Start here' },
  { title: 'Every character, every scene', line: 'A scene-wise costume plan, fully documented.', tag: 'Scene plan' },
  { title: 'Budgets that stay on track', line: 'Costs tracked from first sketch to last fitting.', tag: 'Budget' },
  { title: 'Live updates, every step', line: 'From cutting to dispatch, you see every step.', tag: 'Making' },
  { title: 'Confidential by design', line: 'Your script is seen only by our admin team.', tag: 'Privacy' },
];

/** His wizard's seven tabs. */
export const DESIGN_TABS = ['About', 'Characters', 'Film scale', 'Budget', 'What we do', 'Remarks', 'Book a call'] as const;

/** His "How you get updates" when the team designs and makes. */
export const MAKE_STEPS: readonly [string, string][] = [
  ['Brief reviewed', 'Our admin team reads your brief and confirms scope in 24 hours.'],
  ['Designs approved', 'You approve sketches and swatches scene by scene.'],
  ['Fabric sourced', 'Fabric and trims are bought against your approved list.'],
  ['Cutting and stitching', 'Each garment is cut, stitched and photographed.'],
  ['Fittings', 'Fitting slots are booked with your cast and notes recorded.'],
  ['Quality check and dispatch', 'Checked piece by piece, then shipped with tracking.'],
];

/** His Prepare multiple scripts: six stages, and the questions each one asks. */
export type ScriptStageKey = 'name' | 'idea' | 'chars' | 'world' | 'beats' | 'tone';
export const SCRIPT_STAGES: readonly { key: ScriptStageKey; name: string; asks: string[] }[] = [
  { key: 'name', name: 'Name it', asks: ['What is the working title of your script?', 'Is it a film, series or short?'] },
  { key: 'idea', name: 'Premise', asks: ['Who wants what, and what stands in the way?', 'What is the story in two or three lines?'] },
  { key: 'chars', name: 'Characters', asks: ['Who are the main characters?', 'What does each want, and what is their flaw?', 'What look do you imagine for them?'] },
  { key: 'world', name: 'World and look', asks: ['Which era and place is it set in?', 'Which palette, fabrics or textures fit the world?'] },
  { key: 'beats', name: 'Scene beats', asks: ['What are the 3 to 5 key scene beats?', 'Which scene is the turning point?'] },
  { key: 'tone', name: 'Tone and notes', asks: ['What is the tone and mood?', 'Any reference films, and anything to avoid?'] },
];

/** His "How scene research works". */
export const RESEARCH_STEPS: readonly [string, string][] = [
  ['Read the scene', 'We break the scene into who, where, when and mood.'],
  ['Era and place', 'Period, region, season and time of day are fixed.'],
  ['Palette and mood', 'Colours that suit the light and the story.'],
  ['Fabric and trims', 'Weaves, weights, prints and finishes that fit the era.'],
  ['Reference images', 'Paintings, photographs and film stills gathered.'],
  ['Costume list', 'A garment list per character, ready to design.'],
];

/**
 * His Implement AI services: six dossiers. `key` is what a request stores (the API's list); `live` is the tool in
 * this app his "Try it live" opens, where there is one; the others show his walkthrough.
 */
export interface AiDossier {
  key: string; name: string; cat: string; no: string; does: string; best: string; get: string; setup: string; works: string;
  chips: string[]; steps: [string, string][]; live: string | null;
}
export const AI_DOSSIERS: readonly AiDossier[] = [
  { key: 'design_map', name: 'Design mapping', cat: 'Planning', no: '0101', does: 'Maps every garment to a character and a scene', best: 'Films with 20+ characters',
    get: 'Character x scene grid', setup: '2 days', works: 'Planner, Inventory', chips: ['Continuity flags', 'Change counts', 'Idea maps'], live: '/scene-research?mod=design',
    steps: [['Upload the script', 'We read scenes and characters from your script or brief.'], ['Build the grid', 'Every character gets a row, every scene a column.'],
      ['Place garments', 'Each look is dropped into the cell where it is worn.'], ['Check continuity', 'Repeat looks and changes are flagged before shoot.']] },
  { key: 'scene_research', name: 'Scene research', cat: 'Research', no: '0102', does: 'Era, place and palette research for each scene', best: 'Period and fantasy films',
    get: 'Reference board per scene', setup: '1 day', works: 'Content studio, Mood boards', chips: ['Fabric notes', 'Period checks', 'Story frameworks'], live: '/scene-research',
    steps: [['Pick a scene', 'Choose the scene and its mood.'], ['Set era and place', 'Period, region, season and time of day.'],
      ['Gather references', 'Paintings, photographs and film stills.'], ['Get the costume list', 'Garments, fabrics and palette per character.']] },
  { key: 'content_studio', name: 'Content studio', cat: 'Writing', no: '0103', does: 'Scripts, breakdowns and look books in one place', best: 'Writers and costume supervisors',
    get: 'Scene breakdowns', setup: 'Same day', works: 'Scene research, Design mapping', chips: ['Dictate with the mic', 'Script stages', 'Video analysis'], live: '/video-analysis',
    steps: [['Add a script or video', 'Paste text, upload a PDF or add a clip.'], ['Transcribe and analyse', 'Speakers, scenes and garments are counted.'],
      ['Break it down', 'Scene by scene, character by character.'], ['Write the look book', 'Notes and looks are saved for your team.']] },
  { key: 'costume_intelligence', name: 'Costume intelligence', cat: 'AI', no: '0104', does: 'AI suggestions for looks, budgets and sourcing', best: 'Teams on a tight budget',
    get: 'Ranked look ideas', setup: '3 days', works: 'Budgeting, Marketplace', chips: ['Look suggestions', 'Budget warnings', 'Supplier matches'], live: null,
    steps: [['Tell it the character', 'Age, status, era and what the scene needs.'], ['See look ideas', 'Ranked looks with fabrics and trims.'],
      ['Check the cost', 'Each idea is priced against your budget.'], ['Match suppliers', 'Verified shops and workshops that can deliver.']] },
  { key: 'admin_dashboards', name: 'Admin dashboards', cat: 'Control', no: '0105', does: 'One view of budgets, orders and approvals', best: 'Producers and production managers',
    get: 'Live spend against budget', setup: '2 days', works: 'Budgeting, Tailor requests', chips: ['Workshop progress', 'Team roles', 'Approvals'], live: '/budget',
    steps: [['Set the budget', 'Per character, scene and location.'], ['Track spend', 'Orders and bills update the numbers.'],
      ['Follow workshops', 'Cutting, stitching and dispatch status.'], ['Approve and share', 'Roles decide who sees and signs off.']] },
  { key: 'design_studio', name: 'Design studio', cat: 'Design', no: '0106', does: 'Boards, sketches and fit sheets for each look', best: 'Costume designers and assistants',
    get: 'Fit sheets and tech packs', setup: '2 days', works: 'Tailor requests, Shop', chips: ['Mood boards', 'Fit sheets', 'Tech packs'], live: null,
    steps: [['Start a board', 'Colours, fabrics and references in one place.'], ['Sketch the look', 'Draw or upload each costume.'],
      ['Write the fit sheet', 'Measurements and notes for the tailor.'], ['Send the tech pack', 'One file for the workshop.']] },
];

/** His "Costume budget" bands, stored as the request's budget in these words (never parsed into a figure). */
export const BUDGET_BANDS = ['Under ₹5 lakh', '₹5–10 lakh', '₹10–25 lakh', '₹25–50 lakh', '₹50 lakh – 1 crore', '₹1 – 3 crore', 'Above ₹3 crore', 'Not decided'] as const;
