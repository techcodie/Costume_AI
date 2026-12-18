'use client';

/**
 * His File a design tab (#file-a-design, his `fileV`, 16 December 2026): the filing dossier in seven steps — the
 * matter, the basics, the pictures, the concept, the creation record, the protection route and the dossier itself,
 * with its export and Send for review.
 *
 * WHAT IS KEPT WHERE
 *   The dossier is the person's stored draft (useKept().dossier), copied here once when the tab is drawn and edited
 *   in place. Every edit is saved with saveDraft('dossier', …): one lane per kind, sent after a pause, and the last
 *   edit always lands (lib/fashion-law/draft-saver.ts). Totals, the readiness bar and the checks are worked out from
 *   the dossier as it is being typed, so they move with every keystroke, as his do.
 *
 *   Rows — pictures, materials, evidence lines, attached files — are keyed by a row id minted when the row is made
 *   or loaded (lib/fashion-law/dossier-edit.ts), never by what was typed in it and never by where it sits.
 *
 *   Pictures are shrunk in the browser exactly as his are (lib/fashion-law/pictures.ts), uploaded (POST images) and
 *   kept by their sha; the page shows them from the API. No picture's bytes are kept in the draft.
 *
 * WHERE A REVIEW GOES, said plainly on the page: the Styleit team and the Admin read it in their review inbox (sir's
 * CMS, Consult us ▸ Design reviews) and reply there; "A lawyer" sends nothing anywhere — the packet is downloaded for
 * the person to send. His prototype said delivery was not connected; here it is, for the first two.
 *
 * Every fixed word is a W in a "fashion-law.file…" section (Live editing). His lists — steps, articles, view labels,
 * hour phases — and what docs.ts works out (routes, checks) are data, not page words.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { HOUR_PHASES, LAW_TEXT_MAX, REVIEW_NOTE_MAX, type Dossier, type HourPhase, type ReviewRecipient } from '../../lib/fashion-law/contract';
import { DOSSIER_STEPS, DOSSIER_VIEW_LABELS, LAW_ARTICLES } from '../../lib/fashion-law/design-data';
import { checks, dossierDoc, formatDate, nameOnly, readinessPercent, routes, rupee, sumCost, sumHours, type LawDoc } from '../../lib/fashion-law/docs';
import {
  changeLogLine, changeMaterial, changeView, DOSSIER_LIMITS, editable, rowIdMinter, stored, withFile, withLogLine, withMaterial,
  withoutFile, withoutLogLine, withoutMaterial, withoutView, withView, type EditDossier, type EditMatter, type RowId,
} from '../../lib/fashion-law/dossier-edit';
import { exportLawDoc } from '../../lib/fashion-law/exporting';
import { lawImageSrc } from '../../lib/fashion-law/paths';
import { MATTER_PICTURE, shrinkPicture, VIEW_PICTURE } from '../../lib/fashion-law/pictures';
import { W, useWordOf } from '../site/Words';
import { useLawIntent, useLawShell } from './FashionLawApp';
import { LawIcon } from './LawIcon';
import { DraftConflict } from './DraftConflict';
import { useKept, useLawActions, useLibrary } from './LawProvider';
import { LawTabSection } from './LawTabSection';
import { useLawExport } from './useLawExport';

/** Row ids for every row this page draws; never stored. */
const mint = rowIdMinter();

type Edit = (change: (e: EditDossier) => EditDossier) => void;

/** A step's index in his list, found by its name: a reordered list cannot draw one step under another's name. */
function stepIndex(name: string): number {
  const i = DOSSIER_STEPS.indexOf(name);
  if (i < 0) throw new Error(`The dossier has no step called "${name}".`);
  return i;
}

/** His Locarno classes, as his Basics step offers them. */
const LOCARNO_CLASSES = ['02', '05', '03', '11'] as const;

/** His recipients (`rcpt`), with his names. */
const RECIPIENTS: readonly (readonly [ReviewRecipient, string])[] = [['styleit', 'Styleit team'], ['admin', 'Admin'], ['lawyer', 'A lawyer']];

/** The API's refusal when the stored dossier's matter has no name (POST /v1/fashion-law/reviews). */
const NAME_FIRST = 'Name your matter first.';

export function FileTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="file" testId="fl-tab-file" active={active} needs="both" heading={
      <section className="fl-hero fl-sm">
        <p className="fl-eb"><W s="fashion-law.file">[File a design]</W></p>
        <h1><W s="fashion-law.file">Build your filing dossier.</W></h1>
        <p className="fl-lead"><W s="fashion-law.file">Record the images, the idea behind the design, the hours and materials it took, and see which protection fits. Everything is saved to your account as you type.</W></p>
      </section>
    }>
      <FileDossier active={active} />
    </LawTabSection>
  );
}

function FileDossier({ active }: { active: boolean }): React.ReactElement {
  const kept = useKept();
  const actions = useLawActions();
  const shell = useLawShell();
  const word = useWordOf();
  const [draft, setDraft] = useState<EditDossier>(() => editable(kept.dossier, mint));
  const draftRef = useRef(draft);
  const [step, setStep] = useState(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const focusName = useRef(false);
  const [focusTick, setFocusTick] = useState(0);
  const [attaching, setAttaching] = useState(false);
  const [adding, setAdding] = useState(false);

  const { saveDraft, uploadImage } = actions;
  const edit: Edit = useCallback((change) => {
    const next = change(draftRef.current);
    if (next === draftRef.current) return;
    draftRef.current = next;
    setDraft(next);
    saveDraft('dossier', stored(next));
  }, [saveDraft]);

  const replace = useCallback((d: Dossier): void => {
    const next = editable(d, mint);
    draftRef.current = next;
    setDraft(next);
  }, []);

  /* "Load the newer version" after a conflict: the kept dossier is the stored one now, so this copy becomes it. */
  const replacedCount = actions.replacedDrafts.dossier;
  const shownCount = useRef(replacedCount);
  useEffect(() => {
    if (shownCount.current === replacedCount) return;
    shownCount.current = replacedCount;
    replace(kept.dossier);
  }, [replacedCount, kept.dossier, replace]);

  const goStep = useCallback((i: number): void => {
    setStep(i);
    window.scrollTo({ top: 0 });
  }, []);

  /** Step one, with the matter's name ready to type (his "New matter", and a review sent with no matter named). */
  const toMatterName = useCallback((): void => {
    focusName.current = true;
    goStep(stepIndex('Your matter'));
    setFocusTick((n) => n + 1);
  }, [goStep]);

  /* The name is focused once the step is drawn and the tab is shown (an intent can arrive before the tab is). */
  useEffect(() => {
    if (!focusName.current || !active) return;
    const el = nameRef.current;
    if (el === null) return;
    focusName.current = false;
    el.focus();
  }, [active, step, focusTick]);

  useLawIntent('file', (intent) => {
    if (intent.to === 'file' && intent.kind === 'new-matter') toMatterName();
  });

  /**
   * His matter upload: any file is listed by name, type and size; an image also gets a 320px picture. Only that picture
   * is uploaded: every other file is listed by its name only, and says so wherever it is listed (docs.ts NAME_ONLY).
   */
  const attach = async (ev: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = Array.from(ev.target.files ?? []);
    ev.target.value = '';
    if (files.length === 0) return;
    setAttaching(true);
    let left = 0;
    try {
      for (const f of files) {
        if (draftRef.current.matter.files.length >= DOSSIER_LIMITS.files) { left += 1; continue; }
        let pic: { sha: string; w: number; h: number } | null = null;
        if (f.type.startsWith('image/')) {
          const shrunk = await shrinkPicture(f, MATTER_PICTURE);
          const up = shrunk === null ? null : await uploadImage(shrunk);
          if (up !== null && up.ok) pic = up.value;
          else shell.toast(`${f.name}: ${up === null ? word('fashion-law.file.matter', 'its picture could not be read, so only its name is kept.') : up.error}`);
        }
        edit((e) => withFile(e, { n: f.name, type: f.type, size: f.size, sha: pic?.sha ?? null, w: pic?.w ?? null, h: pic?.h ?? null }, mint));
      }
    } finally {
      setAttaching(false);
    }
    if (left > 0) shell.toast(`${word('fashion-law.file.matter', 'A matter keeps up to 20 files. Not attached:')} ${left}`);
  };

  /** His dossier upload: up to twelve pictures, each 900px on white, labelled from his list in order. */
  const addViews = async (ev: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = Array.from(ev.target.files ?? []);
    ev.target.value = '';
    if (files.length === 0) return;
    setAdding(true);
    let left = 0;
    try {
      for (const f of files) {
        if (draftRef.current.views.length >= DOSSIER_LIMITS.views) { left += 1; continue; }
        const shrunk = await shrinkPicture(f, VIEW_PICTURE);
        if (shrunk === null) { shell.toast(`${f.name}: ${word('fashion-law.file.images', 'this file could not be read as a picture.')}`); continue; }
        const up = await uploadImage(shrunk);
        if (!up.ok) { shell.toast(`${f.name}: ${up.error}`); continue; }
        edit((e) => withView(e, up.value, mint));
      }
    } finally {
      setAdding(false);
    }
    if (left > 0) shell.toast(`${word('fashion-law.file.images', 'A dossier holds up to 12 images. Not added:')} ${left}`);
  };

  const pct = readinessPercent(draft);
  const stepName = DOSSIER_STEPS[step] ?? '';
  const last = DOSSIER_STEPS.length - 1;
  const save = actions.drafts.dossier;

  let body: React.ReactNode;
  switch (stepName) {
    case 'Your matter': body = <MatterStep draft={draft} edit={edit} nameRef={nameRef} attach={attach} attaching={attaching} />; break;
    case 'Basics': body = <BasicsStep draft={draft} edit={edit} />; break;
    case 'Images': body = <ImagesStep draft={draft} edit={edit} addViews={addViews} adding={adding} />; break;
    case 'Concept': body = <ConceptStep draft={draft} edit={edit} />; break;
    case 'Creation record': body = <RecordStep draft={draft} edit={edit} />; break;
    case 'Route': body = <RouteStep draft={draft} goStep={goStep} />; break;
    case 'Dossier': body = <DossierStep draft={draft} current={() => draftRef.current} toMatterName={toMatterName} replace={replace} />; break;
    default: throw new Error(`File a design has no view for the step "${stepName}".`);
  }

  return (
    <>
      <div className="fl-pbar" role="progressbar" aria-label={word('fashion-law.file.ready', 'Dossier completeness')}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct}% ${word('fashion-law.file.ready', 'ready')}`}
        data-testid="fl-file-ready" data-percent={pct}>
        <div><i style={{ width: `${pct}%` }} /></div>
        <span>{pct}% <W s="fashion-law.file.ready">ready</W></span>
      </div>
      <ol className="fl-stp" data-testid="fl-file-steps">
        {DOSSIER_STEPS.map((name, i) => (
          <li key={name}>
            <button data-w-view type="button" className={step === i ? 'fl-on' : i < step ? 'fl-dn' : ''} aria-current={step === i ? 'step' : undefined}
              data-testid="fl-file-step" data-step={name} onClick={() => goStep(i)}>
              <i>{i < step ? <LawIcon n="ck" s={12} w={3} /> : i + 1}</i><span>{name}</span>
            </button>
          </li>
        ))}
      </ol>
      <section className="fl-panel" data-testid="fl-file-body" data-step={stepName}>{body}</section>
      <div className="fl-nav2">
        <button data-w-view type="button" className="fl-btn fl-o" disabled={step === 0} data-testid="fl-file-back" onClick={() => goStep(Math.max(0, step - 1))}>
          <W s="fashion-law.file.nav">Back</W>
        </button>
        <span className="fl-hint" style={{ alignSelf: 'center' }} data-testid="fl-file-save" data-status={save.status}
          role={save.status === 'failed' ? 'alert' : undefined}>
          {save.status === 'conflict'
            ? <DraftConflict kind="dossier" />
            : save.status === 'failed'
              ? <><W s="fashion-law.file.nav">Not saved.</W> {save.error}</>
              : save.status === 'saved' ? <W s="fashion-law.file.nav">Saved</W> : <W s="fashion-law.file.nav">Saving…</W>}
        </span>
        <button data-w-view type="button" className="fl-btn" disabled={step >= last} data-testid="fl-file-next" onClick={() => goStep(Math.min(last, step + 1))}>
          {stepName === 'Route' ? <W s="fashion-law.file.nav">Open dossier</W> : <W s="fashion-law.file.nav">Next</W>}
        </button>
      </div>
    </>
  );
}

/* ── 1 · your matter ─────────────────────────────────────────────────────── */

function MatterStep({ draft, edit, nameRef, attach, attaching }: {
  draft: EditDossier; edit: Edit; nameRef: React.RefObject<HTMLInputElement | null>;
  attach: (ev: React.ChangeEvent<HTMLInputElement>) => Promise<void>; attaching: boolean;
}): React.ReactElement {
  const word = useWordOf();
  const M = draft.matter;
  const set = (change: Partial<Pick<EditMatter, 'name' | 'date' | 'event' | 'notes'>>): void => edit((e) => ({ ...e, matter: { ...e.matter, ...change } }));
  return (
    <>
      <p className="fl-hint"><W s="fashion-law.file.matter">Start here. A matter is the subject you are working on: a collection, a print, a client piece. It travels with your dossier and shows up as a chip when you ask the library a question.</W></p>
      <div className="fl-f2">
        <label><W s="fashion-law.file.matter">Subject name</W>
          <input ref={nameRef} value={M.name} maxLength={LAW_TEXT_MAX.matter.name} placeholder={word('fashion-law.file.matter', 'e.g. Festive 2027 marigold kurta')} data-testid="fl-m-name"
            onChange={(ev) => set({ name: ev.target.value })} />
        </label>
        <label><W s="fashion-law.file.matter">Date</W>
          <input type="date" value={M.date} data-testid="fl-m-date" onChange={(ev) => set({ date: ev.target.value })} />
        </label>
      </div>
      <label><W s="fashion-law.file.matter">Event or collection</W>
        <input value={M.event} maxLength={LAW_TEXT_MAX.matter.event} placeholder={word('fashion-law.file.matter', 'e.g. Lakme Fashion Week showcase, buyer meeting')} data-testid="fl-m-event"
          onChange={(ev) => set({ event: ev.target.value })} />
      </label>
      <label><W s="fashion-law.file.matter">Notes</W>
        <textarea rows={3} value={M.notes} maxLength={LAW_TEXT_MAX.matter.notes} placeholder={word('fashion-law.file.matter', 'What do you want to find out or protect?')} data-testid="fl-m-notes"
          onChange={(ev) => set({ notes: ev.target.value })} />
      </label>
      <div className="fl-fl">
        <label className="fl-vup fl-flat">
          <LawIcon n="up" s={20} w={1.6} />
          <b>{attaching ? <W s="fashion-law.file.matter">Attaching…</W> : <W s="fashion-law.file.matter">Attach files</W>}</b>
          <small><W s="fashion-law.file.matter">Concept notes, images, PDFs</W></small>
          <input className="fl-vh" type="file" multiple disabled={attaching} data-testid="fl-m-file" onChange={(ev) => void attach(ev)} />
        </label>
        {M.files.map((f) => (
          <span key={f.rid} className="fl-fchip" data-testid="fl-m-filechip" data-sha={f.sha ?? ''} data-name-only={nameOnly(f) ? 'yes' : 'no'}>
            {f.sha === null ? <LawIcon n="file" s={14} /> : <img src={lawImageSrc(f.sha)} alt="" />}
            {f.n}
            {nameOnly(f) ? <small className="fl-fonly">(<W s="fashion-law.file.matter">listed by name only, not uploaded</W>)</small> : null}
            <button type="button" aria-label={`${word('fashion-law.file.matter', 'Remove')} ${f.n}`} data-testid="fl-m-fileremove"
              onClick={() => edit((e) => withoutFile(e, f.rid))}>
              <LawIcon n="x" s={11} w={2.6} />
            </button>
          </span>
        ))}
      </div>
      <p className="fl-hint" data-testid="fl-m-file-hint"><W s="fashion-law.file.matter">Only pictures are uploaded. Any other file is listed by its name only, so keep the file itself.</W></p>
    </>
  );
}

/* ── 2 · basics ──────────────────────────────────────────────────────────── */

type BasicsField = 'title' | 'applicant' | 'creators' | 'started' | 'completed' | 'disclosed' | 'venue' | 'volume';

function BasicsStep({ draft, edit }: { draft: EditDossier; edit: Edit }): React.ReactElement {
  const word = useWordOf();
  const set = (k: BasicsField) => (ev: React.ChangeEvent<HTMLInputElement>): void => {
    const v = ev.target.value;
    edit((e) => ({ ...e, [k]: v }));
  };
  return (
    <>
      <div className="fl-f2">
        <label><W s="fashion-law.file.basics">Design title</W>
          <input value={draft.title} maxLength={LAW_TEXT_MAX.dossier.title} placeholder={word('fashion-law.file.basics', 'e.g. Marigold block-print kurta')} data-testid="fl-d-title" onChange={set('title')} />
        </label>
        <label><W s="fashion-law.file.basics">Applicant (person or company)</W>
          <input value={draft.applicant} maxLength={LAW_TEXT_MAX.dossier.applicant} placeholder={word('fashion-law.file.basics', 'Who will own the registration')} data-testid="fl-d-applicant" onChange={set('applicant')} />
        </label>
      </div>
      <label><W s="fashion-law.file.basics">Creator or creators</W>
        <input value={draft.creators} maxLength={LAW_TEXT_MAX.dossier.creators} placeholder={word('fashion-law.file.basics', 'Names of everyone who designed it')} data-testid="fl-d-creators" onChange={set('creators')} />
      </label>
      <div className="fl-f2">
        <label><W s="fashion-law.file.basics">Article</W>
          <select value={draft.article} data-testid="fl-d-article" onChange={(ev) => { const v = ev.target.value; edit((e) => ({ ...e, article: v })); }}>
            {LAW_ARTICLES.map(([name]) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label><W s="fashion-law.file.basics">Locarno class</W>
          <select value={draft.cls} data-testid="fl-d-class" onChange={(ev) => { const v = ev.target.value; edit((e) => ({ ...e, cls: v })); }}>
            {LOCARNO_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <div className="fl-f2">
        <label><W s="fashion-law.file.basics">Concept started</W>
          <input type="date" value={draft.started} data-testid="fl-d-started" onChange={set('started')} />
        </label>
        <label><W s="fashion-law.file.basics">Design completed</W>
          <input type="date" value={draft.completed} data-testid="fl-d-completed" onChange={set('completed')} />
        </label>
      </div>
      <div className="fl-f2">
        <label><W s="fashion-law.file.basics">First public disclosure</W> <small><W s="fashion-law.file.basics">leave empty if not yet shown</W></small>
          <input type="date" value={draft.disclosed} data-testid="fl-d-disclosed" onChange={set('disclosed')} />
        </label>
        <label><W s="fashion-law.file.basics">Where it was shown</W>
          <input value={draft.venue} maxLength={LAW_TEXT_MAX.dossier.venue} placeholder={word('fashion-law.file.basics', 'Instagram, fashion week, buyer')} data-testid="fl-d-venue" onChange={set('venue')} />
        </label>
      </div>
      <div className="fl-f2">
        <label><W s="fashion-law.file.basics">Planned volume (pieces)</W>
          <input inputMode="numeric" value={draft.volume} maxLength={LAW_TEXT_MAX.dossier.volume} placeholder={word('fashion-law.file.basics', 'e.g. 500')} data-testid="fl-d-volume" onChange={set('volume')} />
        </label>
        <label className="fl-chk">
          <input type="checkbox" checked={draft.logo} data-testid="fl-d-logo" onChange={(ev) => { const v = ev.target.checked; edit((e) => ({ ...e, logo: v })); }} />
          <W s="fashion-law.file.basics">The product carries a logo or brand name</W>
        </label>
      </div>
      <p className="fl-hint"><W s="fashion-law.file.basics">Dates matter. The first disclosure date decides whether the design is still new (DA-4).</W></p>
    </>
  );
}

/* ── 3 · images ──────────────────────────────────────────────────────────── */

function ImagesStep({ draft, edit, addViews, adding }: {
  draft: EditDossier; edit: Edit; addViews: (ev: React.ChangeEvent<HTMLInputElement>) => Promise<void>; adding: boolean;
}): React.ReactElement {
  const word = useWordOf();
  return (
    <>
      <p className="fl-hint"><W s="fashion-law.file.images">Add every view you would file: front, back, both sides, a detail and a technical flat. Plain background, no logos or text in the image (FD-2).</W></p>
      <div className="fl-vgrid">
        {draft.views.map((v) => (
          <figure key={v.rid} className="fl-vw" data-testid="fl-view" data-sha={v.sha}>
            <img src={lawImageSrc(v.sha)} alt={v.label} data-testid="fl-view-img" />
            <select value={v.label} aria-label={word('fashion-law.file.images', 'View label')} data-testid="fl-view-label"
              onChange={(ev) => { const label = ev.target.value; edit((e) => changeView(e, v.rid, { label })); }}>
              {DOSSIER_VIEW_LABELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <input value={v.cap} maxLength={LAW_TEXT_MAX.caption} placeholder={word('fashion-law.file.images', 'Caption (optional)')} aria-label={word('fashion-law.file.images', 'Caption')}
              data-testid="fl-view-cap" onChange={(ev) => { const cap = ev.target.value; edit((e) => changeView(e, v.rid, { cap })); }} />
            <button type="button" className="fl-rm" aria-label={word('fashion-law.file.images', 'Remove image')} data-testid="fl-view-remove"
              onClick={() => edit((e) => withoutView(e, v.rid))}>
              <LawIcon n="x" s={13} w={2.4} />
            </button>
          </figure>
        ))}
        {draft.views.length < DOSSIER_LIMITS.views ? (
          <label className="fl-vup">
            <LawIcon n="img" s={26} w={1.4} />
            <b>{adding ? <W s="fashion-law.file.images">Adding…</W> : <W s="fashion-law.file.images">Add images</W>}</b>
            <small><W s="fashion-law.file.images">JPG or PNG, up to 12</W></small>
            <input className="fl-vh" type="file" accept="image/*" multiple disabled={adding} data-testid="fl-view-file" onChange={(ev) => void addViews(ev)} />
          </label>
        ) : null}
      </div>
    </>
  );
}

/* ── 4 · concept ─────────────────────────────────────────────────────────── */

function ConceptStep({ draft, edit }: { draft: EditDossier; edit: Edit }): React.ReactElement {
  const word = useWordOf();
  const set = (k: 'story' | 'novel' | 'wearer') => (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    const v = ev.target.value;
    edit((e) => ({ ...e, [k]: v }));
  };
  return (
    <>
      <label><W s="fashion-law.file.concept">The concept behind the design</W>
        <textarea rows={5} value={draft.story} maxLength={LAW_TEXT_MAX.dossier.story} data-testid="fl-d-story" onChange={set('story')}
          placeholder={word('fashion-law.file.concept', 'Where did the idea come from? Which craft, place, story or reference? What problem does it solve for the wearer?')} />
      </label>
      <label><W s="fashion-law.file.concept">Statement of novelty</W> <small><W s="fashion-law.file.concept">what is new about it, in one or two sentences</W></small>
        <textarea rows={3} value={draft.novel} maxLength={LAW_TEXT_MAX.dossier.novel} data-testid="fl-d-novel" onChange={set('novel')}
          placeholder={word('fashion-law.file.concept', 'e.g. A four-colour marigold block print with an asymmetric border that wraps from the hem to the left shoulder.')} />
      </label>
      <label><W s="fashion-law.file.concept">Intended wearer or use</W>
        <input value={draft.wearer} maxLength={LAW_TEXT_MAX.dossier.wearer} placeholder={word('fashion-law.file.concept', 'e.g. Festive wear for women, size XS to 3XL')} data-testid="fl-d-wearer" onChange={set('wearer')} />
      </label>
    </>
  );
}

/* ── 5 · creation record ─────────────────────────────────────────────────── */

function RecordStep({ draft, edit }: { draft: EditDossier; edit: Edit }): React.ReactElement {
  const word = useWordOf();
  const setHours = (phase: HourPhase, v: string): void => edit((e) => ({ ...e, hours: { ...e.hours, [phase]: v } }));
  const setMat = (rid: RowId, k: 'm' | 's' | 'q' | 'c') => (ev: React.ChangeEvent<HTMLInputElement>): void => {
    const v = ev.target.value;
    edit((e) => changeMaterial(e, rid, { [k]: v }));
  };
  const setText = (k: 'tools' | 'team') => (ev: React.ChangeEvent<HTMLInputElement>): void => {
    const v = ev.target.value;
    edit((e) => ({ ...e, [k]: v }));
  };
  return (
    <>
      <div className="fl-two-col">
        <div>
          <h4 className="fl-sh4"><W s="fashion-law.file.record">Hours taken</W></h4>
          <div className="fl-hrs">
            {HOUR_PHASES.map((phase) => (
              <label key={phase}>{phase}
                <input inputMode="decimal" value={draft.hours[phase]} maxLength={LAW_TEXT_MAX.hours} placeholder="0" data-testid="fl-hours" data-phase={phase}
                  onChange={(ev) => setHours(phase, ev.target.value)} />
              </label>
            ))}
          </div>
          <p className="fl-tot"><W s="fashion-law.file.record">Total</W> <b data-testid="fl-total-hours">{Math.round(sumHours(draft) * 10) / 10}</b> <W s="fashion-law.file.record">hours</W></p>
        </div>
        <div>
          <h4 className="fl-sh4"><W s="fashion-law.file.record">Materials</W></h4>
          {draft.mats.map((x) => (
            <div key={x.rid} className="fl-mrw" data-testid="fl-mat" data-row={x.rid}>
              <input value={x.m} maxLength={LAW_TEXT_MAX.material.m} placeholder={word('fashion-law.file.record', 'Material')} aria-label={word('fashion-law.file.record', 'Material')} data-testid="fl-mat-m" onChange={setMat(x.rid, 'm')} />
              <input value={x.s} maxLength={LAW_TEXT_MAX.material.s} placeholder={word('fashion-law.file.record', 'Supplier')} aria-label={word('fashion-law.file.record', 'Supplier')} data-testid="fl-mat-s" onChange={setMat(x.rid, 's')} />
              <input value={x.q} maxLength={LAW_TEXT_MAX.material.q} placeholder={word('fashion-law.file.record', 'Qty')} aria-label={word('fashion-law.file.record', 'Quantity')} data-testid="fl-mat-q" onChange={setMat(x.rid, 'q')} />
              <input value={x.c} inputMode="decimal" maxLength={LAW_TEXT_MAX.material.c} placeholder={word('fashion-law.file.record', 'Cost ₹')} aria-label={word('fashion-law.file.record', 'Cost')} data-testid="fl-mat-c" onChange={setMat(x.rid, 'c')} />
              <button type="button" className="fl-rm2" aria-label={word('fashion-law.file.record', 'Remove row')} data-testid="fl-mat-remove"
                onClick={() => edit((e) => withoutMaterial(e, x.rid, mint))}>
                <LawIcon n="x" s={13} w={2.4} />
              </button>
            </div>
          ))}
          <button type="button" className="fl-btn fl-o fl-s" disabled={draft.mats.length >= DOSSIER_LIMITS.mats} data-testid="fl-mat-add"
            onClick={() => edit((e) => withMaterial(e, mint))}>
            <LawIcon n="plus" s={14} w={2.2} /><W s="fashion-law.file.record">Add material</W>
          </button>
          <p className="fl-tot"><W s="fashion-law.file.record">Material cost</W> <b data-testid="fl-total-cost">{rupee(sumCost(draft))}</b></p>
        </div>
      </div>
      <div className="fl-f2">
        <label><W s="fashion-law.file.record">Tools and methods</W>
          <input value={draft.tools} maxLength={LAW_TEXT_MAX.dossier.tools} placeholder={word('fashion-law.file.record', 'Hand block printing, pleating machine, CLO')} data-testid="fl-d-tools" onChange={setText('tools')} />
        </label>
        <label><W s="fashion-law.file.record">Team and roles</W>
          <input value={draft.team} maxLength={LAW_TEXT_MAX.dossier.team} placeholder={word('fashion-law.file.record', 'Who did what')} data-testid="fl-d-team" onChange={setText('team')} />
        </label>
      </div>
      <h4 className="fl-sh4"><W s="fashion-law.file.record">Dated evidence</W></h4>
      <p className="fl-hint"><W s="fashion-law.file.record">Sketches saved, samples approved, files sent. These dates help prove you made it first (EN-1).</W></p>
      <div>
        {draft.log.map((x) => (
          <div key={x.rid} className="fl-lrw" data-testid="fl-log" data-row={x.rid}>
            <input type="date" value={x.d} aria-label={word('fashion-law.file.record', 'Date')} data-testid="fl-log-d"
              onChange={(ev) => { const d = ev.target.value; edit((e) => changeLogLine(e, x.rid, { d })); }} />
            <input value={x.t} maxLength={LAW_TEXT_MAX.logLine} placeholder={word('fashion-law.file.record', 'What happened')} aria-label={word('fashion-law.file.record', 'What happened')} data-testid="fl-log-t"
              onChange={(ev) => { const t = ev.target.value; edit((e) => changeLogLine(e, x.rid, { t })); }} />
            <button type="button" className="fl-rm2" aria-label={word('fashion-law.file.record', 'Remove entry')} data-testid="fl-log-remove"
              onClick={() => edit((e) => withoutLogLine(e, x.rid, mint))}>
              <LawIcon n="x" s={13} w={2.4} />
            </button>
          </div>
        ))}
      </div>
      <div>
        <button type="button" className="fl-btn fl-o fl-s" disabled={draft.log.length >= DOSSIER_LIMITS.log} data-testid="fl-log-add"
          onClick={() => edit((e) => withLogLine(e, mint))}>
          <LawIcon n="plus" s={14} w={2.2} /><W s="fashion-law.file.record">Add entry</W>
        </button>
      </div>
    </>
  );
}

/* ── 6 · route ───────────────────────────────────────────────────────────── */

function RouteStep({ draft, goStep }: { draft: EditDossier; goStep: (i: number) => void }): React.ReactElement {
  const library = useLibrary();
  const { openChapter } = useLawShell();
  return (
    <>
      <div className="fl-rts">
        {routes(draft).map((r) => (
          <article key={r.id} className={`fl-rt fl-${r.tone}`} data-testid="fl-route" data-route={r.id} data-tone={r.tone}>
            <div className="fl-rh"><b>{r.name}</b><em data-testid="fl-route-level">{r.level}</em></div>
            <p>{r.text}</p>
            <div className="fl-srcs">
              {r.chapters.map((code) => {
                const c = library.chapter(code);
                return c === undefined ? null : (
                  <button data-w-view key={code} type="button" data-testid="fl-route-chapter" data-chapter={code} onClick={() => openChapter(code)}>
                    <code>{code}</code>{c.title}
                  </button>
                );
              })}
            </div>
          </article>
        ))}
      </div>
      <h4 className="fl-sh4"><W s="fashion-law.file.route">Filing readiness</W></h4>
      <ul className="fl-chk2">
        {checks(draft).map((c) => (
          <li key={c.id} className={c.done ? 'fl-ok' : ''} data-testid="fl-check" data-check={c.id} data-done={c.done ? 'yes' : 'no'}>
            <LawIcon n={c.done ? 'ck' : 'warn'} s={15} w={2.2} />
            <span>{c.label}</span>
            {c.done ? null : (
              <button data-w-view type="button" className="fl-lk" data-testid="fl-check-fix" onClick={() => goStep(c.step)}><W s="fashion-law.file.route">Fix</W></button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/* ── 7 · dossier ─────────────────────────────────────────────────────────── */

function DossierStep({ draft, current, toMatterName, replace }: {
  draft: EditDossier; current: () => EditDossier; toMatterName: () => void; replace: (d: Dossier) => void;
}): React.ReactElement {
  const word = useWordOf();
  const shell = useLawShell();
  const { sendReview, newDossier } = useLawActions();
  const exportDoc = useLawExport();
  const [recipient, setRecipient] = useState<ReviewRecipient>('styleit');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [clearing, setClearing] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { if (asking) confirmRef.current?.focus(); }, [asking]);

  const pct = readinessPercent(draft);
  const exportAs = (format: 'pdf' | 'docx' | 'html'): void => { void exportDoc(dossierDoc(stored(draft)), format); };

  /** His sendgo: the request is kept, then the packet — the dossier, with whom it went to and the note — downloads. */
  const send = async (): Promise<void> => {
    if (sending) return;
    if (current().matter.name.trim() === '') {
      shell.toast(word('fashion-law.file.send', NAME_FIRST));
      toMatterName();
      return;
    }
    setSending(true);
    try {
      const sentNote = note.trim();
      const r = await sendReview({ recipient, note: sentNote });
      if (!r.ok) {
        shell.toast(r.error);
        // The stored dossier's matter has no name, in the API's own words: step one, to name it.
        if (r.httpStatus === 400 && r.error === NAME_FIRST) toMatterName();
        return;
      }
      setNote('');
      const to = RECIPIENTS.find(([id]) => id === recipient)?.[1] ?? recipient;
      const d = stored(current());
      const packet: LawDoc = {
        title: `Review request: ${d.title || d.matter.name}`,
        sub: `For ${to}`,
        blocks: [{ t: 'kv', k: 'Sent to', v: to }, { t: 'kv', k: 'Note', v: sentNote || '-' }, ...dossierDoc(d).blocks],
      };
      const out = await exportLawDoc(packet, 'pdf', lawImageSrc);
      const saved = word('fashion-law.file.send', 'Request saved under Saved');
      shell.toast(out.kind === 'failed' ? `${saved}. ${out.message}` : saved);
    } finally {
      setSending(false);
    }
  };

  const startNew = async (): Promise<void> => {
    setClearing(true);
    try {
      const r = await newDossier();
      if (!r.ok) { shell.toast(r.error); return; }
      setAsking(false);
      replace(r.value.dossier);
      toMatterName();
    } finally {
      setClearing(false);
    }
  };

  const keep = (): void => {
    setAsking(false);
    requestAnimationFrame(() => newRef.current?.focus());
  };

  const named = draft.matter.name.trim() !== '';

  return (
    <>
      <div className="fl-dsr">
        <div>
          <h3><W s="fashion-law.file.dossier">Your filing dossier</W></h3>
          <p><W s="fashion-law.file.dossier">One document with your images, concept, statement of novelty, hours, materials, evidence log, recommended route and a declaration. Hand it to your attorney or use it to fill the Design Office form.</W></p>
          <span className="fl-exp" data-testid="fl-dossier-export">
            <b><W s="fashion-law.file.dossier">Export</W></b>
            <button type="button" data-format="pdf" onClick={() => exportAs('pdf')}><W s="fashion-law.file.dossier">PDF</W></button>
            <button type="button" data-format="docx" onClick={() => exportAs('docx')}><W s="fashion-law.file.dossier">Word</W></button>
            <button type="button" data-format="html" onClick={() => exportAs('html')}><W s="fashion-law.file.dossier">HTML viewer</W></button>
          </span>
          <p className="fl-hint"><W s="fashion-law.file.dossier">Completeness</W> {pct}%. <W s="fashion-law.file.dossier">You can export at any time and keep editing.</W></p>
        </div>
        <div className="fl-pv" data-testid="fl-dossier-preview">
          <b>{draft.title === '' ? <W s="fashion-law.file.dossier">Untitled design</W> : draft.title}</b>
          <small>{draft.applicant === '' ? <W s="fashion-law.file.dossier">Applicant not set</W> : draft.applicant}</small>
          <div className="fl-pvi">
            {draft.views.length === 0
              ? <span><W s="fashion-law.file.dossier">No images yet</W></span>
              : draft.views.slice(0, 4).map((v) => <img key={v.rid} src={lawImageSrc(v.sha)} alt={v.label} />)}
          </div>
          <dl>
            <dt><W s="fashion-law.file.dossier">Hours</W></dt><dd data-testid="fl-preview-hours">{Math.round(sumHours(draft) * 10) / 10}</dd>
            <dt><W s="fashion-law.file.dossier">Materials</W></dt><dd data-testid="fl-preview-cost">{rupee(sumCost(draft))}</dd>
            <dt><W s="fashion-law.file.dossier">First shown</W></dt>
            <dd>{draft.disclosed === '' ? <W s="fashion-law.file.dossier">Not yet</W> : formatDate(draft.disclosed)}</dd>
          </dl>
        </div>
      </div>

      <div className="fl-snd" data-testid="fl-send">
        <h4 className="fl-sh4"><W s="fashion-law.file.send">Send for review</W></h4>
        <p className="fl-hint"><W s="fashion-law.file.send">Hand this matter and dossier to someone who can act on it.</W></p>
        <div className="fl-pl">
          {RECIPIENTS.map(([id, name]) => (
            <button key={id} type="button" className={recipient === id ? 'fl-on' : ''} aria-pressed={recipient === id}
              data-testid="fl-send-to" data-recipient={id} onClick={() => setRecipient(id)}>
              <W s="fashion-law.file.send">{name}</W>
            </button>
          ))}
        </div>
        <label><W s="fashion-law.file.send">Note to them</W>
          <textarea rows={3} value={note} maxLength={REVIEW_NOTE_MAX} data-testid="fl-send-note" onChange={(ev) => setNote(ev.target.value)}
            placeholder={word('fashion-law.file.send', 'What do you need? e.g. confirm the class, check novelty, draft the filing.')} />
        </label>
        <div className="fl-acts">
          <button type="button" className="fl-btn" disabled={sending} data-testid="fl-send-go" onClick={() => void send()}>
            <LawIcon n="r" s={14} w={2.4} />
            {sending ? <W s="fashion-law.file.send">Sending…</W> : <W s="fashion-law.file.send">Send for review</W>}
          </button>
        </div>
        <p className="fl-hint" data-testid="fl-send-where" data-recipient={recipient}>
          {recipient === 'lawyer'
            ? <W s="fashion-law.file.send">Nothing is sent to a lawyer from here. The packet downloads for you to send to your own lawyer, and the request is kept under Saved.</W>
            : recipient === 'admin'
              ? <W s="fashion-law.file.send">The Admin receives it in their review inbox and replies there; you read the reply under Saved. The packet also downloads, for your own records.</W>
              : <W s="fashion-law.file.send">The Styleit team receives it in their review inbox and replies there; you read the reply under Saved. The packet also downloads, for your own records.</W>}
        </p>
      </div>

      {asking ? (
        <div className="fl-panel" role="group" aria-label={word('fashion-law.file.new', 'Start a new design')} data-testid="fl-new-asking"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); keep(); } }}>
          <p className="fl-hint">
            {named
              ? <><W s="fashion-law.file.new">The matter</W> “{draft.matter.name.trim()}” <W s="fashion-law.file.new">is put aside and stays as a chip in the Law library. Everything else in this dossier is cleared.</W></>
              : <W s="fashion-law.file.new">Everything in this dossier is cleared. Its matter has no name, so nothing is put aside.</W>}
          </p>
          <div className="fl-acts">
            <button ref={confirmRef} type="button" className="fl-btn fl-s" disabled={clearing} data-testid="fl-new-confirm" onClick={() => void startNew()}>
              <W s="fashion-law.file.new">Clear it and start again</W>
            </button>
            <button type="button" className="fl-btn fl-o fl-s" disabled={clearing} data-testid="fl-new-cancel" onClick={keep}>
              <W s="fashion-law.file.new">Keep this design</W>
            </button>
          </div>
        </div>
      ) : (
        <button ref={newRef} type="button" className="fl-btn fl-o fl-s" data-testid="fl-new" onClick={() => setAsking(true)}>
          <W s="fashion-law.file.new">Start a new design</W>
        </button>
      )}
    </>
  );
}
