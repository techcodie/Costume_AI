/**
 * A PRODUCTION'S BRIEF AS THE TEACHER'S WIZARD HOLDS IT — the draft shape,
 * and how a saved production becomes one again for "Edit the brief".
 *
 * A plain module (no 'use client'), so the server page that reads the
 * production can build the draft and the wizard can hold it.
 */
import { PC_MIX, PC_MIX_START, PC_TYPES, type Billing } from './pc';

export type MixKey = (typeof PC_MIX)[number]['key'];
export interface Member { id: string; n: string; r: string; /** The team record's own row, kept whole so a save changes nothing else on it. */ raw?: Record<string, unknown> }
export interface StarCast { id: string; a: string; c: string; /** '' where the saved row has no billing: kept as none, never made Lead. */ t: Billing | '' }
export interface Draft {
  type: string; title: string; genre: string; lang: string; era: string; sub: string; about: string;
  house: string; city: string; director: string; lead: string; email: string; phone: string; wa: string;
  team: string; members: Member[]; castN: string; cast: StarCast[];
  scripts: string; scenes: string; days: string; locs: string;
  pbud: string; wbud: string; wmode: 'amt' | 'pct'; pct: string; mix: Record<MixKey, number>; mixTouched: boolean;
  fitting: string; shoot: string; remarks: string;
}

export function blankDraft(type: string, house: { name: string; city: string | null } | null): Draft {
  return {
    type: PC_TYPES.some((t) => t.key === type) ? type : '', title: '', genre: '', lang: '', era: '', sub: '', about: '',
    house: house?.name ?? '', city: house?.city ?? '', director: '', lead: '', email: '', phone: '', wa: '',
    team: '', members: [], castN: '', cast: [], scripts: '', scenes: '', days: '', locs: '',
    pbud: '', wbud: '', wmode: 'amt', pct: '10', mix: { ...PC_MIX_START }, mixTouched: false, fitting: '', shoot: '', remarks: '',
  };
}

const num = (v: string): number => (v.trim() === '' || !Number.isFinite(Number(v)) ? 0 : Number(v));
/** His wAmt: the costume budget in rupees, typed or as a share of the movie budget. */
export function wardrobeRupees(d: Pick<Draft, 'wmode' | 'pbud' | 'pct' | 'wbud'>): number {
  return d.wmode === 'pct' ? Math.round((num(d.pbud) * num(d.pct)) / 100) : num(d.wbud);
}

/** The details record's keys the wizard writes, from a draft. Every other key of the record is kept as it was. */
export function detailsFrom(d: Draft): Record<string, unknown> {
  const mix = d.mixTouched ? Object.fromEntries(PC_MIX.map((m) => [m.key, d.mix[m.key]])) : Object.fromEntries(PC_MIX.map((m) => [m.key, '']));
  return {
    language: d.lang, setting: d.era, logline: d.about, shootStart: d.shoot, movieBudget: d.pbud,
    genre: d.genre, category: d.sub, contactEmail: d.email, contactPhone: d.phone, contactWhatsapp: d.wa, costumeLead: d.lead,
    teamSize: d.team, castSize: d.castN, scriptCount: d.scripts, plannedScenes: d.scenes, shootDays: d.days, locationCount: d.locs,
    firstFitting: d.fitting, remarks: d.remarks, wardrobePercent: d.wmode === 'pct' ? d.pct : '', ...mix,
  };
}

const s = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** A saved production as the wizard's draft: its row, its brief, its team, its planned star cast and its target. */
export function draftFromSaved(input: {
  contentType: string | null; title: string; houseName: string | null; houseCity: string | null; director: string | null;
  details: Record<string, unknown>; team: Record<string, unknown>[]; stars: Record<string, unknown>[]; targetMinor: number | null;
}): Draft {
  const d = input.details;
  const pct = s(d['wardrobePercent']);
  const mixValues = PC_MIX.map((m) => s(d[m.key]));
  const mixSet = mixValues.every((v) => v !== '');
  return {
    ...blankDraft(input.contentType ?? '', input.houseName === null ? null : { name: input.houseName, city: input.houseCity }),
    title: input.title, genre: s(d['genre']), lang: s(d['language']), era: s(d['setting']), sub: s(d['category']), about: s(d['logline']),
    director: input.director ?? '', lead: s(d['costumeLead']), email: s(d['contactEmail']), phone: s(d['contactPhone']), wa: s(d['contactWhatsapp']),
    team: s(d['teamSize']), castN: s(d['castSize']), scripts: s(d['scriptCount']), scenes: s(d['plannedScenes']), days: s(d['shootDays']), locs: s(d['locationCount']),
    pbud: s(d['movieBudget']), fitting: s(d['firstFitting']), shoot: s(d['shootStart']), remarks: s(d['remarks']),
    wmode: pct !== '' ? 'pct' : 'amt', pct: pct !== '' ? pct : '10',
    wbud: pct === '' && input.targetMinor !== null ? String(input.targetMinor / 100) : '',
    mix: mixSet ? Object.fromEntries(PC_MIX.map((m, i) => [m.key, Number(mixValues[i])])) as Record<MixKey, number> : { ...PC_MIX_START },
    mixTouched: mixSet,
    members: input.team.map((m) => ({ id: s(m['id']), n: s(m['name']), r: s(m['role']), raw: m })),
    cast: input.stars.map((x) => ({ id: s(x['id']), a: s(x['actor']), c: s(x['character']), t: (['Lead', 'Supporting', 'Cameo'].includes(s(x['billing'])) ? s(x['billing']) as Billing : '') })),
  };
}
