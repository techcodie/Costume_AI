'use client';

/**
 * His Protect and enforce tab (#protect, his `protectV`): four views under one heading.
 *
 *   Compare rights         his five rights side by side, each with the chapters it rests on (RIGHTS_COMPARED).
 *   Which fits me          three questions; the protections that fit the answers (fitResult), redrawn on each choice.
 *   Filing roadmaps        his three timelines, design, copyright and trade mark (ROADMAPS), step by step.
 *   If someone copies you  his six steps to tick (COPIED_STEPS) and the notice to draft (letterDoc).
 *
 * What is ticked and what is typed is the person's, kept by the API: each step's tick under its CHAPTER CODE
 * (EN-1 … EN-6), never its place in the list, saved as the `checks` draft; the notice saved as the `letter` draft,
 * edited in place (useLawActions().saveDraft). The view chosen and the three answers are the page's, as in his.
 * Every chapter named opens in the reader.
 */
import { useState } from 'react';

import { LAW_TEXT_MAX, type Letter, type LetterRight } from '../../lib/fashion-law/contract';
import { COPIED_STEPS, FIT_CHOICES, RIGHTS_COMPARED, ROADMAPS } from '../../lib/fashion-law/design-data';
import { fitResult, letterDoc, type FitPick } from '../../lib/fashion-law/docs';
import { W, useWordOf } from '../site/Words';
import { ChapterButtons } from './ChapterButtons';
import { DraftConflict } from './DraftConflict';
import { ExportButtons } from './ExportButtons';
import { useLawShell } from './FashionLawApp';
import { LawIcon } from './LawIcon';
import { useKept, useLawActions, useLibrary } from './LawProvider';
import { LawTabSection } from './LawTabSection';

type View = 'cmp' | 'fit' | 'road' | 'copied';
/** His four views, in his order, with his names. */
const VIEWS: readonly (readonly [View, string])[] = [
  ['cmp', 'Compare rights'], ['fit', 'Which fits me'], ['road', 'Filing roadmaps'], ['copied', 'If someone copies you'],
];

type FitQuestion = keyof FitPick;
/** His three questions, in his order. */
const FIT_QUESTIONS: readonly (readonly [FitQuestion, string])[] = [
  ['t', 'What is it?'], ['v', 'How many will you make?'], ['s', 'Has it been shown or sold?'],
];
/** What his page starts on: a print, over fifty pieces, not shown yet. */
const FIT_START: FitPick = { t: 'print', v: 'big', s: 'no' };

/** The rights the notice can rely on, his value and his words. */
const LETTER_RIGHT_NAMES: readonly (readonly [LetterRight, string])[] = [
  ['cp', 'Copyright in the original artwork'], ['rd', 'Registered design'], ['tm', 'Registered trade mark'], ['un', 'Unregistered design'],
];
const isLetterRight = (v: string): v is LetterRight => LETTER_RIGHT_NAMES.some(([id]) => id === v);

/** How a protection's level is drawn: his amber for Careful, his muted pill for Weak, green otherwise. */
const fitTone = (level: string): string => (level === 'Careful' ? 'fl-warn' : level === 'Weak' ? 'fl-weak' : 'fl-go');

export function ProtectTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="protect" testId="fl-tab-protect" active={active} needs="both" heading={
      <section className="fl-hero fl-sm">
        <p className="fl-eb"><W s="fashion-law.protect">[Protect and enforce]</W></p>
        <h1><W s="fashion-law.protect">Know your rights. Act in order.</W></h1>
        <p className="fl-lead"><W s="fashion-law.protect">Choose the right protection, follow the filing roadmap, and work through the steps when someone copies you.</W></p>
      </section>
    }>
      <Protect />
    </LawTabSection>
  );
}

/** A chapter's title, by its code, for the chapter buttons; the reader opens it. */
function useChapters(): { title: (code: string) => string | null; open: (code: string) => void } {
  const library = useLibrary();
  const { openChapter } = useLawShell();
  return { title: (code) => library.chapter(code)?.title ?? null, open: (code) => openChapter(code) };
}

function Protect(): React.ReactElement {
  const [view, setView] = useState<View>('cmp');
  return (
    <>
      <div className="fl-seg3" data-testid="fl-protect-views">
        {VIEWS.map(([id, name]) => (
          <button data-w-view key={id} type="button" className={view === id ? 'fl-on' : ''} aria-pressed={view === id} data-view={id} onClick={() => setView(id)}>
            <W s="fashion-law.protect.views">{name}</W>
          </button>
        ))}
      </div>
      <section className="fl-panel" data-testid="fl-protect-view" data-view={view}>
        {view === 'cmp' ? <Compare /> : view === 'fit' ? <Fits /> : view === 'road' ? <Roadmaps /> : <Copied />}
      </section>
    </>
  );
}

/** His `cmpV`: the five rights, each with what it protects, how you get it, how long, what for, and if copied. */
function Compare(): React.ReactElement {
  const chapters = useChapters();
  return (
    <>
      <p className="fl-intro"><W s="fashion-law.protect.compare">Five different rights can sit on one product. Compare what each protects, how you get it and what it lets you do.</W></p>
      <div className="fl-cmp">
        {RIGHTS_COMPARED.map(([name, protects, how, lasts, best, copied, codes]) => (
          <article key={name} className="fl-cmpc" data-testid="fl-right" data-right={name}>
            <h4>{name}</h4>
            <dl className="fl-sp2">
              <div><dt><W s="fashion-law.protect.compare">Protects</W></dt><dd>{protects}</dd></div>
              <div><dt><W s="fashion-law.protect.compare">How you get it</W></dt><dd>{how}</dd></div>
              <div><dt><W s="fashion-law.protect.compare">Lasts</W></dt><dd>{lasts}</dd></div>
              <div><dt><W s="fashion-law.protect.compare">Best for</W></dt><dd>{best}</dd></div>
              <div><dt><W s="fashion-law.protect.compare">If copied</W></dt><dd>{copied}</dd></div>
            </dl>
            <ChapterButtons codes={codes} title={chapters.title} onOpen={chapters.open} />
          </article>
        ))}
      </div>
    </>
  );
}

/** His "Which fits me": three questions, and the protections his fitRes gives for the answers. */
function Fits(): React.ReactElement {
  const chapters = useChapters();
  const [pick, setPick] = useState<FitPick>(FIT_START);
  const rows = fitResult(pick);
  return (
    <>
      <p className="fl-intro"><W s="fashion-law.protect.fit">Answer three questions to see which right to lead with.</W></p>
      <div className="fl-fitq">
        {FIT_QUESTIONS.map(([q, question]) => (
          <div key={q} data-testid="fl-fit-question" data-question={q}>
            <h4><W s="fashion-law.protect.fit">{question}</W></h4>
            <div className="fl-pl">
              {FIT_CHOICES[q].map(([id, name]) => (
                <button data-w-view key={id} type="button" className={pick[q] === id ? 'fl-on' : ''} aria-pressed={pick[q] === id} data-choice={id}
                  onClick={() => setPick((p) => ({ ...p, [q]: id }))}>{name}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="fl-rts" data-testid="fl-fit-result">
        {rows.map((r) => (
          <article key={r.name} className={`fl-rt ${fitTone(r.level)}`} data-testid="fl-fit-row" data-name={r.name} data-level={r.level}>
            <div className="fl-rh"><b>{r.name}</b><em>{r.level}</em></div>
            <p>{r.text}</p>
            <ChapterButtons codes={r.chapters} title={chapters.title} onOpen={chapters.open} />
          </article>
        ))}
      </div>
      <p className="fl-hint"><W s="fashion-law.protect.fit">A starting point only. Several rights can apply to one product, and the right choice depends on your facts.</W></p>
    </>
  );
}

const ROADMAP_IDS = Object.keys(ROADMAPS);

/** His filing roadmaps: one timeline at a time, each step with the chapter that explains it. */
function Roadmaps(): React.ReactElement {
  const chapters = useChapters();
  const [road, setRoad] = useState<string>('des');
  const map = ROADMAPS[road];
  return (
    <>
      <p className="fl-intro"><W s="fashion-law.protect.roadmaps">Step by step, from first check to registration.</W></p>
      <div className="fl-pl" data-testid="fl-roadmap-choice">
        {ROADMAP_IDS.map((id) => (
          <button data-w-view key={id} type="button" className={road === id ? 'fl-on' : ''} aria-pressed={road === id} data-roadmap={id} onClick={() => setRoad(id)}>
            {ROADMAPS[id]?.n ?? id}
          </button>
        ))}
      </div>
      {map === undefined ? null : (
        <ol className="fl-tl" data-testid="fl-roadmap" data-roadmap={road}>
          {map.s.map(([step, what, code], i) => (
            <li key={step} data-testid="fl-roadmap-step" data-step={step}>
              <i>{i + 1}</i>
              <div>
                <b>{step}</b>
                <p>{what}</p>
                <ChapterLink code={code} title={chapters.title(code)} onOpen={chapters.open} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/** His link under a step: the chapter's code and title, and an arrow. */
function ChapterLink({ code, title, onOpen }: { code: string; title: string | null; onOpen: (code: string) => void }): React.ReactElement | null {
  if (title === null) return null;
  return (
    <button data-w-view type="button" className="fl-lk" data-chapter={code} onClick={() => onOpen(code)}>
      {code} {title} <LawIcon n="r" s={12} w={2.4} />
    </button>
  );
}

/** His "If someone copies you": six steps to tick, how many are done, and the notice to draft. */
function Copied(): React.ReactElement {
  const chapters = useChapters();
  const word = useWordOf();
  const kept = useKept();
  const { saveDraft } = useLawActions();
  const checks = kept.checks;
  // Counted by each step's chapter code: a tick belongs to its step wherever the step sits in the list.
  const done = COPIED_STEPS.filter(([, , code]) => checks[code] === true).length;
  const total = COPIED_STEPS.length;
  const tick = (code: string): void => saveDraft('checks', { ...checks, [code]: checks[code] !== true });
  return (
    <>
      <p className="fl-intro"><W s="fashion-law.protect.copied">Work through these in order. Tick each step as you finish it.</W></p>
      <DraftConflict kind="checks" />
      <div className="fl-pbar" data-testid="fl-copied-progress" data-done={done}>
        <div><i style={{ width: `${(done / total) * 100}%` }} /></div>
        <span>{done} <W s="fashion-law.protect.copied">of</W> {total} <W s="fashion-law.protect.copied">steps</W></span>
      </div>
      <ol className="fl-tl fl-chk">
        {COPIED_STEPS.map(([step, what, code]) => {
          const on = checks[code] === true;
          return (
            <li key={code} className={on ? 'fl-dn' : ''} data-testid="fl-copied-step" data-chapter={code} data-done={on}>
              <label className="fl-cbx">
                <input type="checkbox" id={`fl-c-${code}`} checked={on} onChange={() => tick(code)}
                  aria-label={`${step} ${word('fashion-law.protect.copied', 'done')}`} />
                <i />
              </label>
              <div>
                <b>{step}</b>
                <p>{what}</p>
                <ChapterLink code={code} title={chapters.title(code)} onOpen={chapters.open} />
              </div>
            </li>
          );
        })}
      </ol>
      <Notice />
    </>
  );
}

/** His "Draft a notice": the letter's details, typed into the kept letter as they are typed, and its export. */
function Notice(): React.ReactElement {
  const word = useWordOf();
  const kept = useKept();
  const { saveDraft } = useLawActions();
  const letter = kept.letter;
  const edit = (patch: Partial<Letter>): void => saveDraft('letter', { ...letter, ...patch });
  return (
    <div className="fl-panel" data-testid="fl-notice">
      <h3><W s="fashion-law.protect.notice">Draft a notice</W></h3>
      <p className="fl-hint"><W s="fashion-law.protect.notice">Fill in the details and export a draft to review with your lawyer.</W></p>
      <DraftConflict kind="letter" />
      <div className="fl-f2">
        <label><W s="fashion-law.protect.notice">Your name or company</W>
          <input id="fl-n-me" value={letter.me} maxLength={LAW_TEXT_MAX.letter.me} onChange={(e) => edit({ me: e.target.value })} /></label>
        <label><W s="fashion-law.protect.notice">Copier name or company</W>
          <input id="fl-n-th" value={letter.them} maxLength={LAW_TEXT_MAX.letter.them} onChange={(e) => edit({ them: e.target.value })} /></label>
      </div>
      <div className="fl-f2">
        <label><W s="fashion-law.protect.notice">Your product</W>
          <input id="fl-n-pr" value={letter.product} maxLength={LAW_TEXT_MAX.letter.product} placeholder={word('fashion-law.protect.notice', 'e.g. Marigold block-print kurta')}
            onChange={(e) => edit({ product: e.target.value })} /></label>
        <label><W s="fashion-law.protect.notice">Link to the copied product</W>
          <input id="fl-n-ur" value={letter.url} maxLength={LAW_TEXT_MAX.letter.url} placeholder="https://" onChange={(e) => edit({ url: e.target.value })} /></label>
      </div>
      <div className="fl-f2">
        <label><W s="fashion-law.protect.notice">The right you rely on</W>
          <select id="fl-n-rt" value={letter.right} onChange={(e) => { const v = e.target.value; if (isLetterRight(v)) edit({ right: v }); }}>
            {LETTER_RIGHT_NAMES.map(([id, name]) => <option key={id} value={id}>{word('fashion-law.protect.notice', name)}</option>)}
          </select></label>
        <label><W s="fashion-law.protect.notice">Registration number</W> <small><W s="fashion-law.protect.notice">if any</W></small>
          <input id="fl-n-rg" value={letter.regno} maxLength={LAW_TEXT_MAX.letter.regno} onChange={(e) => edit({ regno: e.target.value })} /></label>
      </div>
      <div className="fl-f2">
        <label><W s="fashion-law.protect.notice">You created it on</W>
          <input type="date" id="fl-n-cr" value={letter.created} onChange={(e) => edit({ created: e.target.value })} /></label>
        <label><W s="fashion-law.protect.notice">First sold or shown</W>
          <input type="date" id="fl-n-fs" value={letter.first} onChange={(e) => edit({ first: e.target.value })} /></label>
      </div>
      {/* Blank reads as his ten days, in the letter and here. */}
      <label><W s="fashion-law.protect.notice">Days to respond</W>
        <input id="fl-n-dy" inputMode="numeric" value={letter.days} maxLength={LAW_TEXT_MAX.letter.days} placeholder="10" onChange={(e) => edit({ days: e.target.value })} /></label>
      <ExportButtons doc={() => letterDoc(letter)} testId="fl-notice-export" />
    </div>
  );
}
