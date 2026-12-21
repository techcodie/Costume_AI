'use client';

/**
 * THE COSTUME DESIGN PROPOSAL (preview36 layer 20 `pwProposal`; a tab of the
 * production's profile since layer 23, and printable).
 *
 * What it says about the production — its house, cast, scenes, budget,
 * tailors, mood board images and palette — arrives from the server, read
 * fresh each time (lib/proposal.ts). What the designer adds — a note to the
 * house, the sections switched off, the references picked, the timeline and
 * whether it was sent — is saved for the team with the production's records
 * (Update 5, Prompt 3), and so is the Team section's team.
 *
 * ── SENDING ──
 *
 * "Send to <house>" mails the house's contact (Update 5, Prompt 7: the house
 * profile's email) with a link to the printed proposal, Reply-To you. The tab
 * says where that mail is, and the proposal reads Sent only once the mail's
 * own row does — the server decides it, never this screen.
 *
 * ── POWERPOINT (Update 5, Prompt 13d) ──
 *
 * "PowerPoint" downloads the proposal as a deck: a title slide and one slide
 * per section switched on, in the page's words (lib/proposal-deck.ts).
 *
 * ── IDENTITY ──
 *
 * A picked reference is its image's id; a timeline step has an id minted when
 * it is made, and its fields are keyed on it, never on what is typed in them.
 * A reference whose image has left its board is said, not dropped.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import {
  EMPTY_PROPOSAL, PROJECT_COLLECTIONS, PROPOSAL_SECTIONS, USUAL_PHASES, dayLabel, feeWithGst,
  type ProjectDetails, type ProposalDoc, type ProposalSection, type TeamMember, type TimelineStep,
} from '../lib/project-preview';
import { newId } from '../lib/new-id';
import { downloadDeck } from '../lib/pptx';
import { amounts } from '../lib/amounts';
import type { Part, ProposalData, ProposalFigures } from '../lib/proposal';
import { proposalDeck } from '../lib/proposal-deck';
import type { ReadState } from '../lib/read-state';
import { useRecord } from '../lib/use-record';
import { LookSketch } from './LookSketch';
import { MailState } from './MailState';
import { RecordNote } from './RecordNote';
import { ServerImage } from './ServerMedia';
import { hrefFor } from '../lib/entities';
import { ProposalPages } from './proposal/ProposalPages';
import { printCounted } from '../lib/proposal-print';

/* ── dates: read on the client after it mounts, so the server's clock and
      time zone never disagree with the reader's ── */

function useToday(): string {
  const [today, setToday] = useState('');
  useEffect(() => { setToday(new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })); }, []);
  return today;
}

function isoToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ── the parts of the production, read or not ── */

function PartView<T>({ part, children }: { part: Part<T>; children: (value: T) => React.ReactNode }): React.ReactElement {
  if (part.state === 'unread') {
    return <p className="prop__note" role="alert" data-testid="proposal-unread">This could not be read. Nothing here is guessed; reload to try again.</p>;
  }
  if (part.state === 'none') return <p className="prop__note" data-testid="proposal-none">{part.why}</p>;
  return <>{children(part.value)}</>;
}

function Section({ k, title, children }: { k: ProposalSection; title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <section className="prop__sec" aria-label={title} data-testid={`proposal-section-${k}`}>
      <h3 className="prop__kicker">{title}</h3>
      {children}
    </section>
  );
}

function KeptWaiting({ state }: { state: ReadState }): React.ReactElement | null {
  if (state === 'loading') return <p className="prop__note" aria-live="polite">Reading the proposal…</p>;
  if (state === 'unavailable') return <p className="prop__note" role="alert" data-testid="preview-refused">The proposal could not be read — refresh to try again.</p>;
  return null;
}

/**
 * Sir's 7 December Send proposal keeps an edited document beside the record
 * (0182, written only by PATCH …/proposal). When there is one, it is what is
 * printed and sent; this tab says so and links to it.
 */
interface EditedDocument { body: string[]; savedAt: string | null; watermark: string | null }
function editedOf(doc: ProposalDoc): EditedDocument | null {
  const d = doc as ProposalDoc & { body?: unknown; bodySavedAt?: unknown; watermark?: unknown };
  if (!Array.isArray(d.body) || !d.body.every((x): x is string => typeof x === 'string')) return null;
  return {
    body: d.body,
    savedAt: typeof d.bodySavedAt === 'string' ? d.bodySavedAt : null,
    watermark: typeof d.watermark === 'string' ? d.watermark : null,
  };
}

/** The proposal's own record, and the team and details it shows. */
function useKept(projectId: string): {
  doc: ProposalDoc;
  docState: ReadState;
  save: (next: ProposalDoc) => Promise<boolean>;
  team: TeamMember[];
  teamState: ReadState;
  details: ProjectDetails;
  reload: () => Promise<void>;
  sending: { mailId: string; state: string } | null;
  /** The house's decision on a sent proposal, as the server keeps it (Prompt 8's portal); null while it has made none. */
  decided: 'accepted' | 'declined' | null;
} {
  const proposal = useRecord<ProposalDoc | null>(projectId, PROJECT_COLLECTIONS.proposal, null);
  const team = useRecord<TeamMember[]>(projectId, PROJECT_COLLECTIONS.team, []);
  const details = useRecord<ProjectDetails>(projectId, PROJECT_COLLECTIONS.details, {});
  const status = (proposal.value as (ProposalDoc & { status?: string }) | null)?.status;
  return {
    doc: proposal.value ?? EMPTY_PROPOSAL,
    docState: proposal.state,
    save: proposal.save,
    reload: proposal.reload,
    sending: (proposal.value as (ProposalDoc & { sending?: { mailId: string; state: string } | null }) | null)?.sending ?? null,
    decided: status === 'accepted' || status === 'declined' ? status : null,
    team: team.value,
    teamState: team.state,
    details: details.value,
  };
}

type Kept = ReturnType<typeof useKept>;

/* ── the tab ─────────────────────────────────────────────────────────────── */

export function ProposalBuilder({ data }: { data: ProposalData }): React.ReactElement {
  const kept = useKept(data.project.id);
  const { doc, docState } = kept;
  const [sending, setSending] = useState(false);
  const [sendProblem, setSendProblem] = useState<string | null>(null);
  const [mailId, setMailId] = useState<string | null>(null);
  const [deckProblem, setDeckProblem] = useState<string | null>(null);
  const ready = docState === 'ready';
  const shownMail = mailId ?? kept.sending?.mailId ?? null;
  const send = async (): Promise<void> => {
    setSendProblem(null);
    const r = await fetch(`/api/project-records/${encodeURIComponent(data.project.id)}/proposal/send`, { method: 'POST' }).catch(() => null);
    const a = r === null ? { error: 'The studio could not be reached. Nothing was sent.' } : await r.json().catch(() => ({})) as { mailId?: string; error?: string };
    if (r === null || !r.ok || typeof (a as { mailId?: string }).mailId !== 'string') { setSendProblem((a as { error?: string }).error ?? 'It was not sent.'); return; }
    setMailId((a as { mailId: string }).mailId);
  };
  const change = (next: Partial<ProposalDoc>): void => { void kept.save({ ...doc, ...next }); };
  const isOn = (k: ProposalSection): boolean => !doc.off.includes(k);
  const houseName = data.house.state === 'ok' ? data.house.value.name : null;
  const printHref = hrefFor('production', data.project.id, { view: 'proposal/print' });

  return (
    <div className="prop" data-testid="proposal">
      <div className="prj__row-head">
        <RecordNote state={docState} what="The proposal" />
      </div>
      {ready ? (() => {
        const edited = editedOf(doc);
        const editor = `/designer/proposal?project=${encodeURIComponent(data.project.id)}&tab=prep`;
        return (
          <p className="prop__note" data-testid="proposal-editor-link" data-edited={edited !== null}>
            {edited === null
              ? <>Lay it out page by page, from a template, in <Link href={editor}>Send proposal</Link>.</>
              : <>The printed and sent proposal is the document edited in <Link href={editor}>Send proposal</Link>{edited.savedAt === null ? '' : `, saved ${new Date(edited.savedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`}. What is below is the production&rsquo;s records it was filled from.</>}
          </p>
        );
      })() : null}
      <div className="prop__bar">
        <div className="prop__chips" role="group" aria-label="Sections in the proposal">
          {PROPOSAL_SECTIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              className={`prop__chip${isOn(s.key) ? ' is-on' : ''}`}
              aria-pressed={isOn(s.key)}
              disabled={!ready}
              onClick={() => change({ off: isOn(s.key) ? [...doc.off, s.key] : doc.off.filter((x) => x !== s.key) })}
              data-testid={`proposal-toggle-${s.key}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="prop__acts">
          {ready ? (
            /* The house accepts or declines in its portal (Appendix J, J.2); its decision reads here, from the server. */
            <span className={`prop__status${doc.sentOn === '' ? '' : ' is-sent'}`} data-testid="proposal-status" data-status={kept.decided ?? (doc.sentOn === '' ? 'draft' : 'sent')}>
              {kept.decided === 'accepted' ? `Accepted by ${houseName ?? 'the production house'}`
                : kept.decided === 'declined' ? `Declined by ${houseName ?? 'the production house'}`
                  : doc.sentOn === '' ? 'Draft' : `Sent ${dayLabel(doc.sentOn)}`}
            </span>
          ) : null}
          <Link className="button button--ghost button--sm" href={printHref} data-testid="proposal-print">Print or save as PDF</Link>
          <button
            type="button"
            className="button button--ghost button--sm"
            disabled={!ready}
            onClick={() => {
              setDeckProblem(null);
              const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
              downloadDeck(proposalDeck({ data, doc, team: kept.teamState === 'ready' ? kept.team : null, details: kept.details, today }))
                .catch(() => setDeckProblem('The PowerPoint could not be built. Try again.'));
            }}
            data-testid="proposal-ppt"
          >
            PowerPoint
          </button>
          <button type="button" className="button button--primary button--sm" onClick={() => setSending(true)} disabled={!ready} data-testid="proposal-send">
            {houseName === null ? 'Send' : `Send to ${houseName}`}
          </button>
        </div>
      </div>

      {deckProblem === null ? null : <p className="prj__note" role="alert" data-testid="proposal-ppt-problem">{deckProblem}</p>}
      {sending ? (
        <section className="prop__send" aria-label="Sending the proposal" data-testid="proposal-send-panel">
          {houseName === null ? (
            <p>
              This production has no production house to send it to.{' '}
              <Link href={hrefFor('production', data.project.id, { view: 'edit' })}>Choose one in Edit project details</Link>.
            </p>
          ) : doc.sentOn !== '' ? (
            <p data-testid="proposal-sent-note">Sent to {houseName} {dayLabel(doc.sentOn)}.</p>
          ) : shownMail !== null ? (
            <p data-testid="proposal-sending">
              To {houseName}&rsquo;s contact, with a link to the printed proposal: <MailState mailId={shownMail} sentLabel="Sent" onSent={() => { void kept.reload(); }} />
            </p>
          ) : (
            <p>This mails {houseName}&rsquo;s contact (the email on the house&rsquo;s profile) a link to the printed proposal, with replies to you.</p>
          )}
          {sendProblem === null ? null : <p className="prj__note" role="alert" data-testid="proposal-send-problem">{sendProblem}</p>}
          <div className="prop__send-acts">
            <Link className="button button--ghost button--sm" href={printHref}>Print or save as PDF</Link>
            {houseName !== null && doc.sentOn === '' && shownMail === null ? (
              <button type="button" className="button button--primary button--sm" onClick={() => { void send(); }} data-testid="proposal-send-now">
                Send to {houseName}
              </button>
            ) : null}
            <button type="button" className="button button--ghost button--sm" onClick={() => setSending(false)}>Close</button>
          </div>
        </section>
      ) : null}

      <ProposalDocument data={data} kept={kept} edit={ready ? change : null} />
    </div>
  );
}

/* ── the printed sheet ───────────────────────────────────────────────────── */

export function ProposalSheet({ data }: { data: ProposalData }): React.ReactElement {
  const kept = useKept(data.project.id);
  useEffect(() => { document.title = `${data.project.title} — costume design proposal`; }, [data.project.title]);
  const ours = data.scenes.state === 'ok' && data.scenes.value.scenes.some((s) => s.ours) && !kept.doc.off.includes('scenes');
  const edited = kept.docState === 'ready' ? editedOf(kept.doc) : null;
  if (edited !== null) {
    const images = data.images.state === 'ok' ? data.images.value.map((i) => ({ id: i.id, url: i.url, label: i.note ?? i.board })) : [];
    return (
      <main className="print-sheet pvw__sheet prop__sheet" data-testid="proposal-sheet" data-edited="true">
        <div className="pvw__sheet-bar no-print">
          <button type="button" className="button button--primary" onClick={() => printCounted(data.project.id)} data-testid="proposal-sheet-print">Print or save as PDF</button>
          <a className="button button--ghost" href={`/designer/proposal?project=${encodeURIComponent(data.project.id)}&tab=prep`}>Back to the proposal</a>
        </div>
        <ProposalPages pages={edited.body} images={images} watermark={edited.watermark} />
        <p className="pvw__sheet-foot">
          The proposal as edited in Send proposal{edited.savedAt === null ? '' : ` and saved ${new Date(edited.savedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`}.
          {' '}Figures in it were filled from the production&rsquo;s records when they were put in; later changes to those records do not change it.
        </p>
      </main>
    );
  }
  return (
    <main className="print-sheet pvw__sheet prop__sheet" data-testid="proposal-sheet">
      <div className="pvw__sheet-bar no-print">
        <button type="button" className="button button--primary" onClick={() => printCounted(data.project.id)} data-testid="proposal-sheet-print">Print or save as PDF</button>
        <a className="button button--ghost" href={hrefFor('production', data.project.id, { view: 'proposal' })}>Back to the proposal</a>
      </div>
      <ProposalDocument data={data} kept={kept} edit={null} />
      <p className="pvw__sheet-foot">
        The note, the team and the timeline were kept in the designer&rsquo;s browser; everything else is the
        production&rsquo;s records as they stood when this was printed.
        {ours ? ' A scene number with # is our own count: the script prints no number for it.' : ''}
      </p>
    </main>
  );
}

/* ── the document, shared ────────────────────────────────────────────────── */

function ProposalDocument({ data, kept, edit }: {
  data: ProposalData;
  kept: Kept;
  /** Null on the printed sheet, and while what is kept is still being read. */
  edit: ((next: Partial<ProposalDoc>) => void) | null;
}): React.ReactElement {
  const { doc } = kept;
  const today = useToday();
  const isOn = (k: ProposalSection): boolean => !doc.off.includes(k);
  const p = data.project;
  const houseName = data.house.state === 'ok' ? data.house.value.name : null;
  const anyOn = PROPOSAL_SECTIONS.some((s) => isOn(s.key));

  /* Until the kept choices are read, the sections switched off are not known:
     drawing every section meanwhile would show, for a moment, ones the designer
     removed. If the browser refuses, every section is drawn and the note says why. */
  if (kept.docState === 'loading') return <KeptWaiting state="loading" />;
  if (!anyOn) return <p className="prop__note" data-testid="proposal-empty">Switch on at least one section above.</p>;

  return (
    /* data-printed-document: this is the paper, drawn as it prints. Its cover names the production, as a proposal's
       cover must, even though the page's head line names it too (tests/page-tops-read.ts leaves the paper out). */
    <article className="prop__doc" data-testid="proposal-document" data-printed-document="">
      {isOn('cover') ? (
        <>
          <section className="prop__cover" aria-label="Cover" data-testid="proposal-section-cover">
            {p.coverUrl === null ? null : <img className="prop__cover-art" src={p.coverUrl} alt="" />}
            <span className="prop__kicker">Costume design proposal</span>
            <h2 className="prop__title">{p.title}</h2>
            <p className="prop__sub">{[p.typeLabel, p.genre.join(', ')].filter((x): x is string => x !== null && x !== '').join(' · ')}</p>
            <dl className="prop__cover-meta">
              <div><dt>For</dt><dd>{houseName ?? (data.house.state === 'unread' ? 'Not read' : 'No production house set')}</dd></div>
              <div><dt>Prepared by</dt><dd>{data.preparedBy ?? 'Not read'}</dd></div>
              {p.director === null || p.director === '' ? null : <div><dt>Director</dt><dd>{p.director}</dd></div>}
              <div><dt>Date</dt><dd>{today}</dd></div>
            </dl>
          </section>
          <section className="prop__sec" aria-label="Note to the production house">
            {edit !== null ? (
              <textarea
                className="phx__input prop__intro-input"
                aria-label="Note to the production house"
                placeholder="A few lines to the production house: how you mean to dress this production."
                value={doc.intro}
                onChange={(e) => edit({ intro: e.target.value })}
                data-testid="proposal-intro"
              />
            ) : doc.intro.trim() === '' ? null : <p className="prop__intro" data-testid="proposal-intro-text">{doc.intro}</p>}
          </section>
        </>
      ) : null}

      {isOn('house') ? (
        <Section k="house" title="Production house">
          <PartView part={data.house}>
            {(h) => <p className="prop__house"><b>{h.name}</b><small>{h.place}</small></p>}
          </PartView>
        </Section>
      ) : null}

      {isOn('characters') ? (
        <Section k="characters" title="Characters">
          <PartView part={data.cast}>
            {(cast) => (
              <ul className="prop__grid">
                {cast.map((c) => {
                  const f = data.figures.state === 'ok' ? data.figures.value.characters[c.id] : undefined;
                  return (
                    <li key={c.id} className="prop__card" data-testid="proposal-character" data-character={c.id}>
                      {/* preview36's character card art: the first look — its picture where one was added, the sketch otherwise (D43). */}
                      {f?.firstLook == null ? null : f.firstLook.pictureFileId !== null
                        ? <ServerImage fileId={f.firstLook.pictureFileId} alt={`${f.firstLook.name}, ${c.name}`} className="prop__look-pic" />
                        : <LookSketch name={f.firstLook.name} sketch={f.firstLook.sketch} size="sm" />}
                      <b>{c.name}</b>
                      <small>{c.actor ?? 'Cast to be confirmed'}</small>
                      <span className="prop__meta" data-testid="proposal-character-counts">
                        {c.scenes} scene{c.scenes === 1 ? '' : 's'} · {f?.looks ?? c.costumes} look{(f?.looks ?? c.costumes) === 1 ? '' : 's'}
                        {f === undefined ? '' : ` · ${f.garments} garment${f.garments === 1 ? '' : 's'}`}
                      </span>
                      {/* 13e: the budget plan's lines tagged to this character, each currency its own amount. */}
                      <span className="prop__cost" data-testid="proposal-character-cost">
                        {data.figures.state === 'unread' ? 'Its garments and cost could not be read'
                          : f === undefined ? 'Its garments and cost are not known yet'
                            : f.cost.length === 0 ? `No budget lines tagged to ${c.name}` : `Budget plan: ${amounts(f.cost)}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </PartView>
          <FiguresExtras figures={data.figures} />
        </Section>
      ) : null}

      {isOn('team') ? (
        <Section k="team" title="Team">
          <KeptWaiting state={kept.teamState} />
          {kept.teamState !== 'ready' ? null : kept.team.length === 0 ? (
            <p className="prop__note" data-testid="proposal-no-team">
              No team yet.{edit === null ? null : <> <Link href={hrefFor('production', p.id, { view: 'edit', query: { tab: 'team' } })}>Add the team</Link>.</>}
            </p>
          ) : (
            <ul className="prop__grid prop__grid--people">
              {kept.team.map((m) => (
                <li key={m.id} className="prop__person" data-testid="proposal-member" data-member={m.id}>
                  <b>{m.name || 'Unnamed'}</b>
                  <small>{[m.role, m.department].filter((x) => x !== '').join(' · ') || 'No designation'}</small>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}

      {isOn('refs') ? (
        <Section k="refs" title="Design references">
          <References data={data} doc={doc} edit={edit} />
        </Section>
      ) : null}

      {isOn('tailors') ? (
        <Section k="tailors" title="Tailors">
          <PartView part={data.tailors}>
            {(tailors) => (
              <ul className="prop__grid prop__grid--people">
                {tailors.map((t) => (
                  <li key={t.id} className="prop__person" data-testid="proposal-tailor" data-vendor={t.id}>
                    <b>{t.name}</b>
                    <small>{t.requests} request{t.requests === 1 ? '' : 's'} for this production</small>
                  </li>
                ))}
              </ul>
            )}
          </PartView>
        </Section>
      ) : null}

      {isOn('scenes') ? (
        <Section k="scenes" title="Scenes & script">
          <PartView part={data.scenes}>
            {({ scriptName, scenes }) => {
              const figures = data.figures.state === 'ok' ? data.figures.value : null;
              const names = new Map(data.cast.state === 'ok' ? data.cast.value.map((c) => [c.id, c.name]) : []);
              const known = new Set(scenes.map((s) => s.key));
              /* Looks made for a scene this script no longer has: said, not dropped. */
              const elsewhere = figures === null ? 0 : Object.entries(figures.scenes).filter(([key]) => !known.has(key)).reduce((n, [, v]) => n + v.looks.length, 0);
              return (
                <>
                  <p className="prop__meta">
                    {scenes.length} scene{scenes.length === 1 ? '' : 's'} in {scriptName}, as the parser found them
                    {data.cast.state === 'ok' ? ` · ${data.cast.value.length} character${data.cast.value.length === 1 ? '' : 's'}` : ''}
                  </p>
                  {figures === null ? (
                    <p className="prop__note" role={data.figures.state === 'unread' ? 'alert' : undefined} data-testid="proposal-figures-unread">
                      The looks and garments could not be read. Nothing here is guessed.
                    </p>
                  ) : (
                    <dl className="prop__kpis" data-testid="proposal-scene-kpis">
                      <div><dt>Scenes</dt><dd>{scenes.length}</dd></div>
                      <div><dt>Characters</dt><dd>{data.cast.state === 'ok' ? data.cast.value.length : 'Not read'}</dd></div>
                      <div><dt>Looks</dt><dd data-testid="proposal-kpi-looks">{figures.looks}</dd></div>
                      <div><dt>Garments</dt><dd data-testid="proposal-kpi-garments">{figures.garments}</dd></div>
                      <div><dt>To review</dt><dd data-testid="proposal-kpi-review">{figures.toReview.length}</dd></div>
                    </dl>
                  )}
                  <ol className="prop__scenes">
                    {scenes.map((s) => {
                      const here = figures?.scenes[s.key];
                      return (
                        <li key={s.key} data-testid="proposal-scene" data-scene={s.key}>
                          <span className={`prop__scene-n${s.ours ? ' prj__ours' : ''}`}>
                            {s.label}{s.ours ? <span className="visually-hidden"> (our count; the script prints no number)</span> : null}
                          </span>
                          <b>{s.slug}</b>
                          {s.speaking.length === 0 ? null : <small>Speaking: {s.speaking.join(', ')}</small>}
                          {figures === null ? null : (
                            <small data-testid="proposal-scene-looks" data-looks={here?.looks.length ?? 0}>
                              {here === undefined || here.looks.length === 0 ? 'No look made for this scene yet'
                                : `Looks: ${here.looks.map((l) => `${l.name} (${names.get(l.characterId) ?? 'a character'})`).join(', ')} · ${here.garments} garment${here.garments === 1 ? '' : 's'}`}
                            </small>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  {elsewhere === 0 ? null : (
                    <p className="prop__note" data-testid="proposal-looks-elsewhere">
                      {elsewhere === 1 ? 'One look names a scene' : `${elsewhere} looks name scenes`} this script no longer has.
                    </p>
                  )}
                </>
              );
            }}
          </PartView>
        </Section>
      ) : null}

      {isOn('budget') ? (
        <Section k="budget" title="Budget">
          <PartView part={data.budget}>
            {(b) => (
              <>
                <dl className="prop__figures" data-testid="proposal-budget">
                  <div><dt>Allocated</dt><dd>{b.allocated ?? 'Not set'}</dd></div>
                  <div><dt>Planned</dt><dd>{b.planned}</dd></div>
                  <div><dt>Projected</dt><dd>{b.projected ?? 'Cannot project yet'}</dd></div>
                  <div><dt>Invoiced so far</dt><dd>{b.invoiced}</dd></div>
                </dl>
                <ul className="prop__lines">
                  {b.byCategory.map((c) => <li key={c.label}><span>{c.label}</span><b>{c.amount}</b></li>)}
                </ul>
                <p className="prop__meta">From the costume budget plan: {b.costumes} costume{b.costumes === 1 ? '' : 's'} in it.</p>
              </>
            )}
          </PartView>
          <Fee details={kept.details} />
        </Section>
      ) : null}

      {isOn('timeline') ? (
        <Section k="timeline" title="Timeline">
          <Timeline doc={doc} edit={edit} />
        </Section>
      ) : null}
    </article>
  );
}

/**
 * Under the characters (13e): budget lines whose costume change carries a cue
 * no character on the roster has — counted and shown, never dropped — and the
 * looks still to review, by their newest round.
 */
function FiguresExtras({ figures }: { figures: Part<ProposalFigures> }): React.ReactElement | null {
  if (figures.state !== 'ok') return null;
  const f = figures.value;
  return (
    <>
      {f.unmatchedCost.length === 0 ? null : (
        <p className="prop__note" data-testid="proposal-cost-unmatched">
          Budget lines on costume changes no character on the roster carries:{' '}
          {f.unmatchedCost.map((u) => `${u.character} — ${amounts(u.cost)}`).join('; ')}.
        </p>
      )}
      <div className="prop__review" data-testid="proposal-to-review" data-count={f.toReview.length}>
        <h4 className="prop__kicker">To review</h4>
        {f.looks === 0 ? <p className="prop__note">No looks yet.</p>
          : f.toReview.length === 0 ? <p className="prop__note">Every look is approved.</p> : (
            <ul className="prop__lines">
              {f.toReview.map((r) => (
                <li key={r.costumeId} data-testid="proposal-review-look" data-costume={r.costumeId}>
                  <span>{r.name}{r.characterName === null ? '' : ` — ${r.characterName}`}</span>
                  <b>{r.status === 'changes' ? 'Changes requested' : 'Waiting for notes'}</b>
                </li>
              ))}
            </ul>
          )}
      </div>
    </>
  );
}

function Fee({ details }: { details: ProjectDetails }): React.ReactElement | null {
  const fee = feeWithGst(details.designerFee, details.designerFeeExclGst, details.gstPercent);
  if (fee === null) return null;
  return (
    <p className="prop__fee" data-testid="proposal-fee">
      Designer&rsquo;s fee: {fee.gst === null ? fee.fee : `${fee.fee} + ${fee.gst} = ${fee.total ?? ''}`}
    </p>
  );
}

function References({ data, doc, edit }: {
  data: ProposalData;
  doc: ProposalDoc;
  edit: ((next: Partial<ProposalDoc>) => void) | null;
}): React.ReactElement {
  const images = data.images.state === 'ok' ? data.images.value : [];
  const byId = new Map(images.map((i) => [i.id, i]));
  const picked = new Set(doc.refs);
  const missing = data.images.state === 'unread' ? 0 : doc.refs.filter((id) => !byId.has(id)).length;
  const toggle = (id: string): void => {
    if (edit === null) return;
    edit({ refs: picked.has(id) ? doc.refs.filter((x) => x !== id) : [...doc.refs, id] });
  };
  return (
    <>
      <PartView part={data.palette}>
        {(colours) => (
          <ul className="prop__palette" aria-label="The production’s palette">
            {colours.map((c) => (
              <li key={c.word}>
                {c.hex === null ? null : <i className="prop__swatch" style={{ background: c.hex }} aria-hidden="true" />}
                {c.word}
              </li>
            ))}
          </ul>
        )}
      </PartView>

      {doc.refs.length === 0 ? (
        <p className="prop__note">{edit === null ? 'No references picked.' : 'No references picked yet: choose them from your mood boards below.'}</p>
      ) : (
        <ul className="prop__refs">
          {doc.refs.map((id) => {
            const img = byId.get(id);
            return img === undefined ? null : (
              <li key={id} className="prop__ref" data-testid="proposal-ref" data-image={id}>
                <img src={img.url} alt={img.note ?? `From ${img.board}`} />
                <small>{img.note ?? img.board}</small>
              </li>
            );
          })}
        </ul>
      )}
      {missing === 0 ? null : (
        <p className="prop__note" data-testid="proposal-ref-missing">
          {missing} picked reference{missing === 1 ? ' is' : 's are'} no longer on {missing === 1 ? 'its board' : 'their boards'}.
        </p>
      )}
      {data.images.state === 'unread' && doc.refs.length > 0 ? (
        <p className="prop__note" role="alert" data-testid="proposal-unread">The mood board images could not be read, so the references cannot be shown.</p>
      ) : null}

      {edit === null ? null : (
        <div className="prop__pick">
          <span className="prop__meta">Add from this production&rsquo;s mood boards:</span>
          <PartView part={data.images}>
            {(all) => (
              <ul className="prop__pick-list">
                {all.map((img) => (
                  <li key={img.id}>
                    <button
                      type="button"
                      className={`prop__pick-item${picked.has(img.id) ? ' is-on' : ''}`}
                      aria-pressed={picked.has(img.id)}
                      onClick={() => toggle(img.id)}
                      data-testid="proposal-ref-pick"
                      data-image={img.id}
                      title={img.note ?? img.board}
                    >
                      <img src={img.url} alt="" />
                      <small>{img.note ?? img.board}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </PartView>
        </div>
      )}
    </>
  );
}

function Timeline({ doc, edit }: { doc: ProposalDoc; edit: ((next: Partial<ProposalDoc>) => void) | null }): React.ReactElement {
  const steps = doc.timeline;
  const set = (id: string, patch: Partial<TimelineStep>): void => {
    edit?.({ timeline: steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  };
  if (edit === null) {
    return steps.length === 0 ? <p className="prop__note">No timeline yet.</p> : (
      <ol className="prop__time">
        {steps.map((s) => (
          <li key={s.id} data-testid="proposal-step" data-step={s.id}>
            <b>{s.when === '' ? 'When to be set' : s.when}</b>
            <span>{s.what}</span>
            {s.detail === '' ? null : <small>{s.detail}</small>}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <div className="prop__time-edit">
      {steps.length === 0 ? <p className="prop__note">No timeline yet. Add the steps, or start from the usual phases and set when each happens.</p> : (
        <ol className="prop__time">
          {steps.map((s) => (
            <li key={s.id} data-testid="proposal-step" data-step={s.id}>
              <input className="phx__input" aria-label="When" placeholder="When" value={s.when} onChange={(e) => set(s.id, { when: e.target.value })} data-testid="proposal-step-when" />
              <input className="phx__input" aria-label="What" placeholder="What" value={s.what} onChange={(e) => set(s.id, { what: e.target.value })} data-testid="proposal-step-what" />
              <input className="phx__input" aria-label="Details" placeholder="Details" value={s.detail} onChange={(e) => set(s.id, { detail: e.target.value })} />
              <button type="button" className="button button--ghost button--sm" onClick={() => edit({ timeline: steps.filter((x) => x.id !== s.id) })}>Remove</button>
            </li>
          ))}
        </ol>
      )}
      <div className="prop__time-acts">
        <button type="button" className="button button--ghost button--sm" onClick={() => edit({ timeline: [...steps, { id: newId(), when: '', what: '', detail: '' }] })} data-testid="proposal-add-step">
          + Add a step
        </button>
        {steps.length === 0 ? (
          <button type="button" className="button button--ghost button--sm" onClick={() => edit({ timeline: USUAL_PHASES.map((ph) => ({ id: newId(), when: '', what: ph.what, detail: ph.detail })) })} data-testid="proposal-usual-phases">
            Start from the usual phases
          </button>
        ) : null}
      </div>
    </div>
  );
}
