/**
 * THE DOSSIER AS FILE A DESIGN EDITS IT (sir's Fashion Law Library, 16 December 2026: his `fileV` and its actions).
 *
 * Every row a person can add or remove — a picture, a material, an evidence line, an attached file — carries a ROW
 * ID, minted here when the row is created or loaded. React keys the row on it, and every edit finds the row by it.
 * It is never the typed text (a key that changes on a keystroke remounts the input and drops the focus) and never
 * the position (removing a row above moves every row below onto another row's key). Two identical pictures share a
 * sha, so a view needs a row id too. A row id is never sent or stored: `stored` takes it off.
 *
 * Pure: no React, no network. The tab (components/fashion-law/FileTab.tsx) holds the edited dossier and saves
 * `stored(edited)` with saveDraft('dossier', …) after each edit.
 */
import { LAW_TEXT_MAX, type Dossier, type DossierView, type Matter, type MatterFile } from './contract';
import { DOSSIER_VIEW_LABELS } from './design-data';

export type RowId = string;
type WithRow<T> = T & { readonly rid: RowId };

export type EditView = WithRow<DossierView>;
export type EditMaterial = WithRow<Dossier['mats'][number]>;
export type EditLogLine = WithRow<Dossier['log'][number]>;
export type EditFile = WithRow<MatterFile>;

export interface EditMatter extends Omit<Matter, 'files'> { readonly files: readonly EditFile[] }

export interface EditDossier extends Omit<Dossier, 'matter' | 'views' | 'mats' | 'log'> {
  readonly matter: EditMatter;
  readonly views: readonly EditView[];
  readonly mats: readonly EditMaterial[];
  readonly log: readonly EditLogLine[];
}

/** Mints a row id. One minter per page is enough: an id only has to be unique among the rows drawn. */
export type MintRowId = () => RowId;

export function rowIdMinter(): MintRowId {
  let n = 0;
  return () => {
    n += 1;
    return `row-${n}`;
  };
}

/**
 * How many of each the API keeps (apps/api/src/fashion-law/drafts.ts MAX_VIEWS, MAX_FILES, MAX_MATS, MAX_LOG). It
 * cuts a longer list without a word, so the page stops at these and says so rather than draw a row that is not kept.
 */
export const DOSSIER_LIMITS = { views: 12, files: 20, mats: 60, log: 120 } as const;

/** The dossier as stored, each row given a row id. */
export function editable(d: Dossier, mint: MintRowId): EditDossier {
  return {
    ...d,
    matter: { ...d.matter, files: d.matter.files.map((f) => ({ ...f, rid: mint() })) },
    views: d.views.map((v) => ({ ...v, rid: mint() })),
    mats: d.mats.map((x) => ({ ...x, rid: mint() })),
    log: d.log.map((x) => ({ ...x, rid: mint() })),
  };
}

/** The dossier to store: every field the contract names, and no row id. */
export function stored(e: EditDossier): Dossier {
  const m = e.matter;
  return {
    matter: {
      id: m.id, name: m.name, date: m.date, event: m.event, notes: m.notes,
      files: m.files.map((f) => ({ n: f.n, type: f.type, size: f.size, sha: f.sha, w: f.w, h: f.h })),
    },
    title: e.title, applicant: e.applicant, creators: e.creators, article: e.article, cls: e.cls,
    started: e.started, completed: e.completed, disclosed: e.disclosed, venue: e.venue, volume: e.volume, logo: e.logo,
    views: e.views.map((v) => ({ sha: v.sha, w: v.w, h: v.h, label: v.label, cap: v.cap })),
    story: e.story, novel: e.novel, wearer: e.wearer,
    hours: { ...e.hours },
    mats: e.mats.map((x) => ({ m: x.m, s: x.s, q: x.q, c: x.c })),
    tools: e.tools, team: e.team,
    log: e.log.map((x) => ({ d: x.d, t: x.t })),
  };
}

/* ── pictures ────────────────────────────────────────────────────────────── */

/**
 * The label a new picture gets: sir's views are labelled from his list in the order they are added — Front, Back,
 * Left side … — and every picture after the list runs out is a Reference.
 */
export function nextViewLabel(count: number): string {
  const last = DOSSIER_VIEW_LABELS[DOSSIER_VIEW_LABELS.length - 1];
  if (last === undefined) throw new Error('The dossier has no view labels.');
  return DOSSIER_VIEW_LABELS[Math.min(count, DOSSIER_VIEW_LABELS.length - 1)] ?? last;
}

/** A picture uploaded for the dossier, added after the others with the next label and no caption. */
export function withView(e: EditDossier, pic: { sha: string; w: number; h: number }, mint: MintRowId): EditDossier {
  if (e.views.length >= DOSSIER_LIMITS.views) return e;
  return { ...e, views: [...e.views, { sha: pic.sha, w: pic.w, h: pic.h, label: nextViewLabel(e.views.length), cap: '', rid: mint() }] };
}

export function changeView(e: EditDossier, rid: RowId, change: Partial<Pick<DossierView, 'label' | 'cap'>>): EditDossier {
  return { ...e, views: e.views.map((v) => (v.rid === rid ? { ...v, ...change } : v)) };
}

export function withoutView(e: EditDossier, rid: RowId): EditDossier {
  return { ...e, views: e.views.filter((v) => v.rid !== rid) };
}

/* ── materials and the evidence log ──────────────────────────────────────── */

const blankMaterial = (mint: MintRowId): EditMaterial => ({ m: '', s: '', q: '', c: '', rid: mint() });
const blankLogLine = (mint: MintRowId): EditLogLine => ({ d: '', t: '', rid: mint() });

export function withMaterial(e: EditDossier, mint: MintRowId): EditDossier {
  if (e.mats.length >= DOSSIER_LIMITS.mats) return e;
  return { ...e, mats: [...e.mats, blankMaterial(mint)] };
}

export function changeMaterial(e: EditDossier, rid: RowId, change: Partial<Pick<EditMaterial, 'm' | 's' | 'q' | 'c'>>): EditDossier {
  return { ...e, mats: e.mats.map((x) => (x.rid === rid ? { ...x, ...change } : x)) };
}

/** Sir's mrow: the row goes, and removing the last one leaves a blank row to type into. */
export function withoutMaterial(e: EditDossier, rid: RowId, mint: MintRowId): EditDossier {
  const mats = e.mats.filter((x) => x.rid !== rid);
  return { ...e, mats: mats.length > 0 ? mats : [blankMaterial(mint)] };
}

export function withLogLine(e: EditDossier, mint: MintRowId): EditDossier {
  if (e.log.length >= DOSSIER_LIMITS.log) return e;
  return { ...e, log: [...e.log, blankLogLine(mint)] };
}

export function changeLogLine(e: EditDossier, rid: RowId, change: Partial<Pick<EditLogLine, 'd' | 't'>>): EditDossier {
  return { ...e, log: e.log.map((x) => (x.rid === rid ? { ...x, ...change } : x)) };
}

/** Sir's lrow: the line goes, and removing the last one leaves a blank line to type into. */
export function withoutLogLine(e: EditDossier, rid: RowId, mint: MintRowId): EditDossier {
  const log = e.log.filter((x) => x.rid !== rid);
  return { ...e, log: log.length > 0 ? log : [blankLogLine(mint)] };
}

/* ── the matter's files ──────────────────────────────────────────────────── */

/** Cut to `max` characters by code point, as the API cuts (drafts.ts `words`), so a cut never splits a character. */
const cut = (v: string, max: number): string => Array.from(v).slice(0, max).join('');

/** A file listed with the matter. Its name and type are the browser's, so they are cut here as the API would keep them. */
export function withFile(e: EditDossier, file: MatterFile, mint: MintRowId): EditDossier {
  if (e.matter.files.length >= DOSSIER_LIMITS.files) return e;
  const kept = { ...file, n: cut(file.n, LAW_TEXT_MAX.file.name), type: cut(file.type, LAW_TEXT_MAX.file.type), rid: mint() };
  return { ...e, matter: { ...e.matter, files: [...e.matter.files, kept] } };
}

export function withoutFile(e: EditDossier, rid: RowId): EditDossier {
  return { ...e, matter: { ...e.matter, files: e.matter.files.filter((f) => f.rid !== rid) } };
}
