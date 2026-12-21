/**
 * THE TEACHER'S PROJECTS & CHARACTERS ("CostumeAI · Projects, Characters &
 * Scene Studio", 2 December 2026): his vocabularies and helpers, once.
 *
 * His file keeps sample productions and characters in memory; here every list
 * is the studio's own rows. What stays from his file is what he wrote as
 * fixed text: the sixteen kinds of work, the wizard's questions and hints, the
 * sourcing labels, the twenty-one measurements and their hints, and the six
 * costume questions. No React here, so a spec can import the lists.
 */
import { PROJECT_STATUS_LABEL } from './project-status';

/** His sixteen tiles, in his order, each mapped to the content-type key it saves as (0074, 0136, 0148). */
export const PC_TYPES: readonly { icon: string; label: string; key: string }[] = [
  { icon: '🎬', label: 'Feature film', key: 'feature' },
  { icon: '📺', label: 'TV series', key: 'series' },
  { icon: '💻', label: 'Web series', key: 'web_series' },
  { icon: '▶️', label: 'OTT original', key: 'ott' },
  { icon: '🎞', label: 'Short film', key: 'short' },
  { icon: '📢', label: 'TV commercial', key: 'tv_commercial' },
  { icon: '🏷', label: 'Ad / brand film', key: 'ad_film' },
  { icon: '🎵', label: 'Music video', key: 'music_video' },
  { icon: '🎥', label: 'Documentary', key: 'documentary' },
  { icon: '🎤', label: 'Reality show', key: 'reality_show' },
  { icon: '🎭', label: 'Theatre', key: 'theatre' },
  { icon: '🛍', label: 'Fashion / product shoot', key: 'fashion_shoot' },
  { icon: '📱', label: 'YouTube / Instagram film', key: 'social_film' },
  { icon: '🎸', label: 'Live concert', key: 'live_concert' },
  { icon: '🎟', label: 'Events & exhibitions', key: 'events' },
  { icon: '💍', label: 'Wedding', key: 'wedding' },
];

/** A content-type key as his tile names it; a key he has no tile for keeps the vocabulary's own label. */
export function typeLabel(key: string | null | undefined, fallback?: string | null): string | null {
  if (key === null || key === undefined) return fallback ?? null;
  return PC_TYPES.find((t) => t.key === key)?.label ?? fallback ?? key;
}

/** His follow-up question for two kinds of work, and its answers. */
export const PC_SUBS: Record<string, { q: string; options: readonly string[] }> = {
  events: { q: 'What kind of event is it?', options: ['Networking event', 'Poetry / spoken word', 'Wedding event', 'Exhibition', 'Fashion show', 'Corporate gala', 'Launch party', 'Festival', 'Other'] },
  wedding: { q: 'Which part of the wedding?', options: ['Full wedding', 'Mehendi', 'Haldi', 'Sangeet', 'Ceremony', 'Reception', 'Pre-wedding shoot'] },
};

/** His "What is it overall?" example, per kind of work. */
export const PC_ABOUT: Record<string, string> = {
  feature: 'e.g. A 1962 border-town drama about a family losing its land.',
  social_film: 'e.g. A 3-minute fashion reel for a festive collection, shot in one location.',
  live_concert: 'e.g. A two-hour stage show with four outfit changes for the lead singer.',
  events: 'e.g. A 200-guest founders networking evening with a dress code.',
  wedding: 'e.g. A 3-day Rajasthani wedding for 400 guests with four family looks.',
};
export const PC_ABOUT_DEFAULT = 'In two or three lines: what it is, who it is for, and what the costumes need to do.';

export const PC_STEPS: readonly [string, string][] = [
  ['What are you working on?', 'Type, title, language'],
  ['Production house', 'Who makes it, and who leads'],
  ['The team', 'Size and key members'],
  ['Star cast', 'Who plays whom'],
  ['Script and scale', 'Scripts, scenes, shoot days'],
  ['Budget and sourcing', 'Targets, how you will source'],
  ['Review', 'Check and create'],
];

/** His team roles, each with the department the production's team record files it under. */
export const PC_ROLES: readonly { role: string; department: string }[] = [
  { role: 'Director', department: 'Direction' },
  { role: 'Producer', department: 'Production' },
  { role: 'Line producer', department: 'Production' },
  { role: 'Assistant director', department: 'Direction' },
  { role: 'Costume assistant', department: 'Costume' },
  { role: 'Accountant', department: 'Production' },
  { role: 'Production manager', department: 'Production' },
];

export const PC_BILLINGS = ['Lead', 'Supporting', 'Cameo'] as const;
export type Billing = (typeof PC_BILLINGS)[number];

/** His five sourcing sliders: the details record's keys, his labels, his colours. */
export const PC_MIX: readonly { key: 'mixRent' | 'mixBuy' | 'mixMtm' | 'mixInhouse' | 'mixUpcycle'; label: string; colour: string }[] = [
  { key: 'mixRent', label: 'Rent', colour: '#5b4a9e' },
  { key: 'mixBuy', label: 'Buy ready-made', colour: '#2d6e8e' },
  { key: 'mixMtm', label: 'Made to measure', colour: '#c9b36a' },
  { key: 'mixInhouse', label: 'Stitch in-house', colour: '#a33a52' },
  { key: 'mixUpcycle', label: 'Upcycle / archive', colour: '#7aa874' },
];
/** His starting weights when a new brief opens (his `blank()`): a starting point the person moves, saved only with the brief. */
export const PC_MIX_START = { mixRent: 30, mixBuy: 25, mixMtm: 30, mixInhouse: 10, mixUpcycle: 5 } as const;

/** His colours that his templates write inline rather than as variables. */
export const PC_COLOUR = {
  six: ['#5b4a9e', '#2d6e8e', '#c9b36a', '#a33a52', '#7aa874', '#b9acdf', '#d9826a', '#8a6fb0'] as readonly string[],
  brandBand: '#5b4a9e', brandSoft: '#ede4ff', ok: '#2f7d5b', budgetBar: 'linear-gradient(90deg,#c9b36a,#a33a52)',
  /** His colour picker's starting colour, and a picker's fallback while the code typed is not yet a colour. */
  pickStart: '#8a6fb0', pickFallback: '#000000',
} as const;

/** His "Active · ongoing" for the production the session is in, carrying its own status where one is set — one spelling for the card and the view. */
export function activeLabel(status: string | null): string {
  return `Active · ${status === null ? 'ongoing' : PROJECT_STATUS_LABEL[status] ?? status}`;
}

/** ₹ with Indian grouping, from rupees. */
export function inr(rupees: number): string {
  return `₹${Math.round(rupees).toLocaleString('en-IN')}`;
}
/** ₹ from paise. */
export function inrMinor(minor: number): string {
  return inr(minor / 100);
}
/** His short form: ₹4.5Cr, ₹6.0L. */
export function lakh(rupees: number): string {
  return rupees >= 1e7 ? `₹${(rupees / 1e7).toFixed(1)}Cr` : rupees >= 1e5 ? `₹${(rupees / 1e5).toFixed(1)}L` : `₹${Math.round(rupees).toLocaleString('en-IN')}`;
}

/** His avatar colour: a hue from the name's letters, so a name keeps its colour on every screen. */
export function hue(name: string): string {
  const sum = [...name].reduce((a, ch) => a + (ch.codePointAt(0) ?? 0) * 7, 0);
  return `hsl(${((sum % 300) + 210) % 360},38%,46%)`;
}

/**
 * His twenty-one measurements in his three groups, each with the API field it
 * is kept in (`CharacterMeasurements`, centimetres; weight in kilograms) and
 * his hint. The same twenty-one `GET /v1/studio/characters` counts.
 */
export const PC_MEASURE_GROUPS: readonly { group: string; items: readonly { key: string; field: string; label: string; unit: 'cm' | 'kg'; hint: string }[] }[] = [
  { group: 'Basic', items: [
    { key: 'height', field: 'heightCm', label: 'Height', unit: 'cm', hint: 'Floor to crown, no shoes' },
    { key: 'weight', field: 'weightKg', label: 'Weight', unit: 'kg', hint: 'Optional' },
  ] },
  { group: 'Upper body', items: [
    { key: 'head', field: 'headCm', label: 'Head', unit: 'cm', hint: 'Around the widest part, above the brows' },
    { key: 'neck', field: 'neckCm', label: 'Neck', unit: 'cm', hint: 'Around the base' },
    { key: 'shoulder', field: 'shoulderWidthCm', label: 'Shoulder width', unit: 'cm', hint: 'Point to point across the back' },
    { key: 'chest', field: 'chestCm', label: 'Chest', unit: 'cm', hint: 'Fullest part, arms down' },
    { key: 'ubust', field: 'upperBustCm', label: 'Upper bust', unit: 'cm', hint: 'Above the bust, under the arms' },
    { key: 'under', field: 'underBustCm', label: 'Under bust', unit: 'cm', hint: 'Directly under the bust' },
    { key: 'waist', field: 'waistCm', label: 'Waist', unit: 'cm', hint: 'Natural waist, narrowest point' },
    { key: 'sleeve', field: 'sleeveLengthCm', label: 'Sleeve length', unit: 'cm', hint: 'Shoulder point to wrist, arm bent' },
    { key: 'arm', field: 'armLengthCm', label: 'Arm length', unit: 'cm', hint: 'Shoulder point to wrist, arm straight' },
    { key: 'bicep', field: 'bicepCm', label: 'Bicep', unit: 'cm', hint: 'Fullest part of the upper arm' },
    { key: 'wrist', field: 'wristCm', label: 'Wrist', unit: 'cm', hint: 'Around the wrist bone' },
    { key: 'back', field: 'backLengthCm', label: 'Back length', unit: 'cm', hint: 'Nape of neck to waist' },
  ] },
  { group: 'Lower body', items: [
    { key: 'hips', field: 'hipsCm', label: 'Hips', unit: 'cm', hint: 'Fullest part' },
    { key: 'thigh', field: 'thighCm', label: 'Thigh', unit: 'cm', hint: 'Fullest part of the upper leg' },
    { key: 'knee', field: 'kneeCm', label: 'Knee', unit: 'cm', hint: 'Around the knee' },
    { key: 'calf', field: 'calfCm', label: 'Calf', unit: 'cm', hint: 'Fullest part' },
    { key: 'ankle', field: 'ankleCm', label: 'Ankle', unit: 'cm', hint: 'Around the ankle bone' },
    { key: 'inseam', field: 'inseamCm', label: 'Inseam', unit: 'cm', hint: 'Crotch to ankle, inside leg' },
    { key: 'outseam', field: 'outseamCm', label: 'Outseam', unit: 'cm', hint: 'Waist to ankle, outside leg' },
  ] },
];
export const PC_MEASURES = PC_MEASURE_GROUPS.flatMap((g) => g.items);
/** His "Other" group: sizes as written, and the date measured. */
export const PC_OTHER: readonly { field: string; label: string; hint: string }[] = [
  { field: 'shoeSize', label: 'Shoe size', hint: '9 UK / 43 EU' },
  { field: 'shirtSize', label: 'Shirt size', hint: '40, M' },
  { field: 'trouserSize', label: 'Trouser size', hint: '34' },
  { field: 'measuredOn', label: 'Measured on', hint: '' },
];

/** His profile tabs, in his order, each at its own address under /characters/<id>. */
export const PC_PROFILE_TABS: readonly { key: string; label: string; path: string }[] = [
  { key: 'overview', label: 'Overview', path: '' },
  { key: 'identity', label: 'Identity & Contact', path: '/identity' },
  { key: 'gallery', label: 'Gallery', path: '/gallery' },
  { key: 'measurements', label: 'Measurements', path: '/measurements' },
  { key: 'moodboard', label: 'Moodboard', path: '/moodboard' },
  { key: 'hair-makeup', label: 'Hair & Makeup', path: '/hair-makeup' },
  { key: 'palettes', label: 'Colour Palettes', path: '/palettes' },
  { key: 'co-stars', label: 'Co-stars', path: '/co-stars' },
];
