'use client';

/**
 * His Saved tab (#saved, his `savedV`): what this person keeps, in four panels.
 *
 *   Saved answers    each answer whole, as the thread drew it (AnswerText), saying who wrote it — the library's own
 *                    text, or the model by name (answeredBy) — its sources, Export and Remove; and Export all.
 *   Design dossier   how ready the dossier is, the checks still open, and the way back to File a design.
 *   Sent for review  each request: the matter, to whom, when, where it stands, the note, and the reviewer's reply
 *                    once there is one. A lawyer's copy was downloaded for the person to send, and says so.
 *   Matters          the dossier's own matter (once named) and every matter put aside; Ask about it opens the Law
 *                    library on that matter (goTo('lib', a 'matter' hand-off), his `matter2`).
 *
 * Every row is found by its id: an answer's, a review's, a matter's. Nothing here is counted or dated that the API
 * did not send.
 */
import { useMemo, useState } from 'react';

import type { Matter, Review, SavedAnswer } from '../../lib/fashion-law/contract';
import { answerDoc, answeredBy, checks, formatDate, nameOnly, readinessPercent, savedDoc, sourceLookup, todayIso } from '../../lib/fashion-law/docs';
import { W, useWordOf } from '../site/Words';
import { AnswerText } from './AnswerText';
import { ChapterButtons } from './ChapterButtons';
import { ExportButtons } from './ExportButtons';
import { useLawShell } from './FashionLawApp';
import { LawIcon } from './LawIcon';
import { useKept, useLawActions, useLibrary } from './LawProvider';
import { LawTabSection } from './LawTabSection';

export function SavedTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="saved" testId="fl-tab-saved" active={active} needs="both" heading={
      <section className="fl-hero fl-sm">
        <p className="fl-eb"><W s="fashion-law.saved">[Saved]</W></p>
        <h1><W s="fashion-law.saved">Your answers and matters.</W></h1>
      </section>
    }>
      <Answers />
      <DossierStatus />
      <Reviews />
      <Matters />
    </LawTabSection>
  );
}

/** A timestamp the API sent, as the day it fell on for this person, in his date style. */
const dayOf = (iso: string): string => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? '' : formatDate(todayIso(at));
};

function Answers(): React.ReactElement {
  const kept = useKept();
  const library = useLibrary();
  const lookup = useMemo(() => sourceLookup(library.index), [library.index]);
  const answers = kept.answers;
  return (
    <section className="fl-panel" data-testid="fl-saved-answers">
      <div className="fl-sh3">
        <h3><W s="fashion-law.saved.answers">Saved answers</W></h3>
        {answers.length > 0 ? <ExportButtons all doc={() => savedDoc(answers, lookup)} testId="fl-saved-export-all" /> : null}
      </div>
      {answers.length > 0 ? answers.map((a) => <SavedItem key={a.id} answer={a} />) : (
        <p className="fl-hint"><W s="fashion-law.saved.answers">Nothing saved yet. Ask a question in the Law library and choose Save answer.</W></p>
      )}
    </section>
  );
}

function SavedItem({ answer }: { answer: SavedAnswer }): React.ReactElement {
  const word = useWordOf();
  const library = useLibrary();
  const shell = useLawShell();
  const { removeAnswer } = useLawActions();
  const [busy, setBusy] = useState(false);
  const lookup = useMemo(() => sourceLookup(library.index), [library.index]);
  const remove = async (): Promise<void> => {
    setBusy(true);
    const r = await removeAnswer(answer.id);
    // Gone, the row unmounts with its state; kept, the button is pressable again and the refusal is said.
    if (r.ok) shell.toast(word('fashion-law.saved.answers', 'Removed from saved'));
    else { setBusy(false); shell.toast(r.error); }
  };
  return (
    <article className="fl-sv" data-testid="fl-saved-answer" data-answer={answer.id}>
      <b>{answer.question}</b>
      {/* Who wrote it, in the words its exported file uses: the library's own text, or the model by its name. */}
      <p className="fl-am" data-testid="fl-saved-by" data-written-by={answer.writtenBy}>
        {answeredBy(answer)}{answer.matter === '' ? '' : ` · ${answer.matter}`} · {formatDate(answer.askedOn)}
      </p>
      <div className="fl-ab">
        <AnswerText text={answer.answer} />
      </div>
      <ChapterButtons codes={answer.chapters} title={(c) => library.chapter(c)?.title ?? null} onOpen={(c) => shell.openChapter(c)} />
      <div className="fl-acts">
        <ExportButtons doc={() => answerDoc(answer, lookup)} />
        <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-saved-remove" disabled={busy} onClick={() => { void remove(); }}>
          <LawIcon n="trash" s={14} /><W s="fashion-law.saved.answers">Remove</W>
        </button>
      </div>
    </article>
  );
}

/** His Design dossier panel: the dossier's name and how ready it is, and now the checks still open. */
function DossierStatus(): React.ReactElement {
  const kept = useKept();
  const shell = useLawShell();
  const d = kept.dossier;
  // His "started" is a titled design; a named matter, his first step, counts too.
  const name = d.title.trim() !== '' ? d.title.trim() : d.matter.name.trim();
  const open = checks(d).filter((c) => !c.done);
  return (
    <section className="fl-panel" data-testid="fl-saved-dossier">
      <h3><W s="fashion-law.saved.dossier">Design dossier</W></h3>
      {name === '' ? <p className="fl-hint"><W s="fashion-law.saved.dossier">No design started yet.</W></p> : (
        <>
          <p className="fl-hint" data-testid="fl-saved-readiness" data-percent={readinessPercent(d)}>
            {name} · {readinessPercent(d)}% <W s="fashion-law.saved.dossier">ready</W>
          </p>
          {open.length === 0 ? null : (
            <ul className="fl-chk2" data-testid="fl-saved-open-checks">
              {open.map((c) => <li key={c.id} data-check={c.id}><LawIcon n="warn" s={15} w={2.2} /><span>{c.label}</span></li>)}
            </ul>
          )}
        </>
      )}
      <div className="fl-acts">
        <button data-w-view type="button" className="fl-btn" data-testid="fl-saved-open-file" onClick={() => shell.goTo('file')}>
          <W s="fashion-law.saved.dossier">Open File a design</W>
        </button>
      </div>
    </section>
  );
}

function Reviews(): React.ReactElement {
  const kept = useKept();
  return (
    <section className="fl-panel" data-testid="fl-saved-reviews">
      <h3><W s="fashion-law.saved.reviews">Sent for review</W></h3>
      {kept.reviews.length > 0 ? kept.reviews.map((r) => <ReviewRow key={r.id} review={r} />) : (
        <p className="fl-hint"><W s="fashion-law.saved.reviews">Nothing sent yet. Finish your dossier in File a design and choose Send for review.</W></p>
      )}
    </section>
  );
}

/** Where a request stands, in plain words. */
const STATUS_WORDS = {
  sentStyleit: 'Sent to the Styleit team',
  sentAdmin: 'Sent to the Admin',
  in_review: 'Being reviewed',
  reviewed: 'Reviewed',
  downloaded: 'Packet downloaded — send it to your lawyer',
} as const;

/** Who a request went to, said before where it stands once it is with them. */
const TO_WORDS = { styleit: 'To the Styleit team', admin: 'To the Admin', lawyer: 'To a lawyer' } as const;

function ReviewRow({ review: r }: { review: Review }): React.ReactElement {
  const status = r.status === 'sent' ? (r.recipient === 'admin' ? STATUS_WORDS.sentAdmin : STATUS_WORDS.sentStyleit) : STATUS_WORDS[r.status];
  // "Sent to …" and the lawyer's packet already say who it went to.
  const to = r.status === 'in_review' || r.status === 'reviewed' ? TO_WORDS[r.recipient] : null;
  return (
    <div className="fl-mi" data-testid="fl-review" data-review={r.id} data-status={r.status} data-recipient={r.recipient}>
      <div>
        <b>{r.matterName}</b>{r.title === '' ? null : <> · {r.title}</>}
        <small data-testid="fl-review-status">
          {to === null ? null : <><W s="fashion-law.saved.reviews">{to}</W> · </>}
          {dayOf(r.sentAt)} · <W s="fashion-law.saved.reviews">{status}</W>
        </small>
        {r.note === '' ? null : <small data-testid="fl-review-note">{r.note}</small>}
        {r.status === 'reviewed' && r.reply !== null ? (
          <div className="fl-term" data-testid="fl-review-reply">
            <b><W s="fashion-law.saved.reviews">Reply</W>{r.repliedAt === null ? '' : ` · ${dayOf(r.repliedAt)}`}</b>
            <p>{r.reply}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** His allMatters: the dossier's own matter first, once it has a name, then every one put aside. */
function Matters(): React.ReactElement {
  const kept = useKept();
  const current = kept.dossier.matter;
  const all: readonly Matter[] = [...(current.name.trim() === '' ? [] : [current]), ...kept.matters.filter((m) => m.id !== current.id)];
  return (
    <section className="fl-panel" data-testid="fl-saved-matters">
      <h3><W s="fashion-law.saved.matters">Matters</W></h3>
      {all.length > 0 ? all.map((m) => <MatterRow key={m.id} matter={m} />) : (
        <p className="fl-hint"><W s="fashion-law.saved.matters">No saved matters yet.</W></p>
      )}
    </section>
  );
}

function MatterRow({ matter: m }: { matter: Matter }): React.ReactElement {
  const shell = useLawShell();
  const { flushDrafts } = useLawActions();
  const files = m.files.length;
  const namedOnly = m.files.filter(nameOnly).length;
  // The Law library asks about the matter as the API keeps it: what is still waiting to be saved goes first.
  const ask = async (): Promise<void> => {
    await flushDrafts();
    shell.goTo('lib', { to: 'lib', kind: 'matter', matterId: m.id });
  };
  return (
    <div className="fl-mi" data-testid="fl-matter" data-matter={m.id}>
      <div>
        <b>{m.name.trim() === '' ? <W s="fashion-law.saved.matters">Untitled matter</W> : m.name}</b>
        <small>
          {m.date === '' ? <W s="fashion-law.saved.matters">No date</W> : formatDate(m.date)}
          {m.event === '' ? null : <> {m.event}</>}
          {files === 0 ? null : <> · {files} {files === 1 ? <W s="fashion-law.saved.matters">file</W> : <W s="fashion-law.saved.matters">files</W>}</>}
          {namedOnly === 0 ? null : <> ({namedOnly} <W s="fashion-law.saved.matters">listed by name only, not uploaded</W>)</>}
        </small>
      </div>
      <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-matter-ask" onClick={() => { void ask(); }}>
        <W s="fashion-law.saved.matters">Ask about it</W>
      </button>
    </div>
  );
}
