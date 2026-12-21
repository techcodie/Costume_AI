'use client';

/**
 * SEND PROPOSAL — sir's 7 December page (`propOpen`, `top`, `viewPrep`,
 * `viewTpl`, `viewSend`, `viewDrf`), on the studio's real proposals.
 *
 *   Prepare a proposal  his editor, on one production's proposal (ProposalEditor)
 *   Templates           his twelve starting structures, each filled from the
 *                       chosen production's records
 *   Send                the existing mail to the production house's contact,
 *                       with a link to the printed proposal and the designer's
 *                       message; nothing is sent anywhere else. The right
 *                       column is the studio's sent proposals
 *   Drafts              the studio's draft proposals
 *
 * Every count is a count of rows (GET /v1/proposals/list). His "downloaded"
 * is each sent proposal's own count of the house pressing "Print or save as
 * PDF" on it (0200). His "to team / to directors / to community" are not
 * drawn: a proposal goes to one production house, not to lists of people. His recipients (directors, team, community, broadcast) were invented
 * names; the one recipient here is the production's house.
 */
/* Sir's 7 December Send proposal: our glue for his frame and his stored pages, loaded wherever these are drawn. */
import '../../app/studio-s7-proposal.css';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { TEMPLATES, fileName, templateOf, type ProposalFacts, type TemplateKey } from '../../lib/proposal-editor';
import { download, wordFile, type PageImage } from '../../lib/proposal-page';
import {
  dayWords, proposalTitle, standingWords, type KeptProposal, type OpenProduction, type ProposalRow, type StudioTab,
} from '../../lib/proposal-studio';
import { hrefFor } from '../../lib/entities';
import { MailState } from '../MailState';
import { NewProjectFirst, ProposalPickerGrid } from '../ProposalPicker';
import { StudioIcon } from '../studio/StudioIcon';
import { Mini } from './ProposalSide';
import { ProposalEditor, type EditorHandle } from './ProposalEditor';

export interface OpenProposal {
  production: OpenProduction;
  facts: ProposalFacts;
  images: PageImage[];
  record: KeptProposal | null;
}

export interface SendProposalProps {
  tab: StudioTab;
  productions: { id: string; title: string; houseName: string | null }[];
  proposals: ProposalRow[] | null;
  open: OpenProposal | null;
  /** Why the production asked for could not be opened, when it could not. */
  openProblem: string | null;
  template: TemplateKey | null;
}

const TABS: readonly { key: StudioTab; label: string }[] = [
  { key: 'prep', label: 'Prepare a proposal' },
  { key: 'tpl', label: 'Templates' },
  { key: 'send', label: 'Send' },
  { key: 'drf', label: 'Drafts' },
];

const address = (q: Record<string, string | null>): string => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== null) u.set(k, v);
  const s = u.toString();
  return `/designer/proposal${s === '' ? '' : `?${s}`}`;
};

export function SendProposal(props: SendProposalProps): React.ReactElement {
  const router = useRouter();
  const editor = useRef<EditorHandle>(null);
  const [tab, setTabState] = useState<StudioTab>(props.tab);
  const [record, setRecord] = useState<KeptProposal | null>(props.open?.record ?? null);
  // A fresh read (after a save, a send, a mail that went) is the newest copy of the proposal.
  const served = props.open?.record ?? null;
  useEffect(() => { setRecord(served); }, [served]);
  const rows = props.proposals;
  const drafts = rows?.filter((r) => r.status === 'draft') ?? [];
  const sent = rows?.filter((r) => r.status !== 'draft') ?? [];
  const accepted = sent.filter((r) => r.status === 'accepted').length;
  const openId = props.open?.production.id ?? null;
  const row = rows?.find((r) => r.projectId === openId) ?? null;

  // On a phone the tab row scrolls sideways, and a page opened on Drafts showed
  // Drafts cut off at the edge. Keep the open tab in sight, sideways only.
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = strip.current;
    const on = box?.querySelector<HTMLElement>('[aria-selected="true"]') ?? null;
    if (box === null || on === null) return;
    const r = box.getBoundingClientRect();
    const b = on.getBoundingClientRect();
    if (b.right > r.right) box.scrollLeft += b.right - r.right + 8;
    else if (b.left < r.left) box.scrollLeft -= r.left - b.left + 8;
  }, [tab]);

  const setTab = (t: StudioTab): void => {
    setTabState(t);
    const u = new URL(window.location.href);
    u.searchParams.set('tab', t);
    window.history.replaceState(null, '', u.toString());
  };
  const openProduction = (id: string, t: StudioTab = tab): void => { router.push(address({ project: id, tab: t })); };
  const chooseTemplate = (key: TemplateKey): void => {
    if (props.open !== null && editor.current !== null) { setTab('prep'); editor.current.applyTemplate(key); return; }
    router.push(address({ tab: 'prep', template: key }));
  };

  return (
    <>
      <div className="sv-sp-head">
        <span className="sv-sp-logo"><StudioIcon n="send" s={26} sw={1.6} /></span>
        <h1 className="sv-sp-title">Send proposal</h1>
        <div className="sv-pr-hd">
          <div className="sv-pr-top">
            <div className="sv-pr-tabs" role="tablist" aria-label="Send proposal" ref={strip}>
              {TABS.map((t) => (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'sv-on' : ''} onClick={() => setTab(t.key)} data-testid={`proposal-tab-${t.key}`}>
                  {t.label}
                  {t.key === 'tpl' ? <em>{TEMPLATES.length}</em>
                    : rows === null ? null
                      : t.key === 'send' ? <em data-testid="proposal-sent-count">{sent.length}</em>
                        : t.key === 'drf' ? <em data-testid="proposal-draft-count">{drafts.length}</em> : null}
                </button>
              ))}
            </div>
            <div className="sv-pr-st">
              {rows === null ? <span>Your proposals could not be read</span> : (
                <>
                  <span title="Draft proposals"><b>{drafts.length}</b> draft{drafts.length === 1 ? '' : 's'} saved</span>
                  <span><b>{sent.length}</b> sent</span>
                  <span><b>{accepted}</b> accepted</span>
                </>
              )}
            </div>
          </div>
        </div>
        <Link className="sv-x sv-sp-x" href="/designer" data-testid="proposal-close">✕ Close</Link>
      </div>

      <div className="sv-pr-m" data-prb>
        <div className="sv-pr-body">
          {props.openProblem === null ? null : <p className="s7p-status s7p-problem" role="alert" data-testid="proposal-open-problem">{props.openProblem}</p>}

          {props.open === null ? (
            tab === 'prep' ? (
              <section className="s7p-pick mpg-prop mpg-prop--page" aria-label="Pick the project" data-testid="proposal-prep-pick">
                <p className="ppk__line">
                  {props.template === null ? '' : `${templateOf(props.template)?.name ?? ''} template: `}
                  Pick the project — the proposal builds itself from its characters, team, references, tailors, scenes and budget.
                </p>
                <ProposalPickerGrid newCard={false} hrefOf={(id) => address({ project: id, tab: 'prep', template: props.template })} />
                <div className="ppk__foot"><NewProjectFirst /></div>
              </section>
            ) : null
          ) : (
            <ProposalEditor
              key={props.open.production.id}
              ref={editor}
              production={props.open.production}
              productions={props.productions}
              facts={props.open.facts}
              images={props.open.images}
              record={record}
              row={row}
              startTemplate={props.template}
              hidden={tab !== 'prep'}
              onRecord={(r) => { setRecord(r); router.refresh(); }}
              onSend={() => setTab('send')}
              onProduction={(id) => openProduction(id, 'prep')}
              printHref={hrefFor('production', props.open.production.id, { view: 'proposal/print' })}
            />
          )}

          {tab === 'tpl' ? <TemplatesView drafts={drafts} unread={rows === null} onTemplate={chooseTemplate} currentKey={record?.templateKey ?? null} /> : null}
          {tab === 'send' ? (
            <SendView
              key={`send-${openId ?? 'none'}`}
              open={props.open}
              record={record}
              productions={props.productions}
              sent={sent}
              unread={rows === null}
              onProduction={(id) => openProduction(id, 'send')}
              save={async () => (editor.current === null ? null : editor.current.dirty() || record?.body == null ? editor.current.save() : record)}
              onSent={() => router.refresh()}
            />
          ) : null}
          {tab === 'drf' ? <DraftsView drafts={drafts} unread={rows === null} onChanged={() => router.refresh()} /> : null}
        </div>
      </div>
    </>
  );
}

/* ── Templates (his `viewTpl`) ─────────────────────────────────────────── */

function TemplatesView({ drafts, unread, onTemplate, currentKey }: {
  drafts: ProposalRow[];
  unread: boolean;
  onTemplate: (k: TemplateKey) => void;
  currentKey: string | null;
}): React.ReactElement {
  return (
    <div className="sv-pr-tp" data-testid="proposal-templates">
      <div className="sv-pr-ban">
        <div>
          <b>{unread ? 'Your drafts could not be read' : `${drafts.length} draft${drafts.length === 1 ? '' : 's'} saved`}</b>
          <small>Your saved proposals live here and in Drafts.</small>
        </div>
        <div className="sv-pr-bcs">
          {drafts.slice(0, 4).map((d) => (
            <Link key={d.projectId} href={address({ project: d.projectId, tab: 'prep' })} className="s7p-chip" data-testid="proposal-draft-chip" data-project={d.projectId}>{proposalTitle(d)}</Link>
          ))}
          {drafts.length > 4 ? <Link href={address({ tab: 'drf' })} className="s7p-chip">+{drafts.length - 4} more</Link> : null}
        </div>
      </div>
      <h3>Templates <small>Click one to open it in the editor, filled from the production&rsquo;s records</small></h3>
      <div className="sv-pr-tg">
        {TEMPLATES.map((t) => (
          <button type="button" className={`sv-pr-tc${currentKey === t.key ? ' sv-on' : ''}`} key={t.key} onClick={() => onTemplate(t.key)} data-testid="proposal-template" data-template={t.key}>
            <span className="sv-pv" style={{ background: t.colour }}>
              <span className="sv-pg"><i className="sv-h" /><i /><i /><i className="sv-s" /><i className="sv-h2" /><i /><i className="sv-s" /></span>
            </span>
            <b>{t.name}</b>
            <small>{t.description}</small>
            <em>{t.kind}</em>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ── Send (his `viewSend`) ─────────────────────────────────────────────── */

function SendView({ open, record, productions, sent, unread, onProduction, save, onSent }: {
  open: OpenProposal | null;
  record: KeptProposal | null;
  productions: { id: string; title: string; houseName: string | null }[];
  sent: ProposalRow[];
  unread: boolean;
  onProduction: (id: string) => void;
  save: () => Promise<KeptProposal | null>;
  onSent: () => void;
}): React.ReactElement {
  const house = open?.production.houseName ?? null;
  const title = open?.production.title ?? '';
  const [message, setMessage] = useState(open === null ? '' : `Hi, sharing our costume proposal for ${title}. Happy to walk you through it on a quick call.`);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [mailId, setMailId] = useState<string | null>(null);
  const shownMail = mailId ?? (record?.status === 'draft' ? record.sending?.mailId ?? null : null);
  const wasSent = record !== null && record.status !== 'draft';
  const waiting = sent.filter((r) => r.status === 'sent').length;
  const opened = sent.filter((r) => r.viewedAt !== null).length;
  const accepted = sent.filter((r) => r.status === 'accepted').length;
  const declined = sent.filter((r) => r.status === 'declined').length;

  const send = async (): Promise<void> => {
    if (open === null) return;
    setBusy(true);
    setProblem(null);
    const saved = await save();
    if (saved === null) { setBusy(false); setProblem('It was not sent: the draft could not be saved first. See the message under the editor.'); return; }
    const r = await fetch(`/api/project-records/${encodeURIComponent(open.production.id)}/proposal/send`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message }),
    }).catch(() => null);
    const a = r === null ? null : await r.json().catch(() => null) as { mailId?: string; error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok || typeof a?.mailId !== 'string') { setProblem(a?.error ?? (r === null ? 'The studio could not be reached. Nothing was sent.' : 'It was not sent.')); return; }
    setMailId(a.mailId);
    onSent();
  };

  return (
    <div className="sv-pr-sd" data-testid="proposal-send-view">
      <div className="sv-pr-sf">
        <div className="sv-pr-fld">
          <label htmlFor="s7p-doc">Proposal</label>
          <select id="s7p-doc" value={open?.production.id ?? ''} onChange={(e) => { if (e.target.value !== '') onProduction(e.target.value); }} data-testid="proposal-send-which">
            {open === null ? <option value="">Pick the production whose proposal you send</option> : null}
            {productions.map((p) => <option key={p.id} value={p.id}>{p.id === open?.production.id ? `Current: ${p.title}` : p.title}</option>)}
          </select>
        </div>
        {open === null ? <p className="sv-cv-n">A proposal goes to its production&rsquo;s house. Pick the production first.</p> : (
          <>
            <div className="sv-pr-fld">
              <label>To <small>its production house, at the email on the house&rsquo;s profile</small></label>
              <div className="sv-pr-chs" data-testid="proposal-send-to">
                {house === null ? (
                  <em>
                    {title} has no production house.{' '}
                    <Link href={hrefFor('production', open.production.id, { view: 'edit' })}>Choose one in Edit project details</Link>.
                  </em>
                ) : <span>{house}</span>}
              </div>
            </div>
            <div className="sv-pr-fld">
              <label htmlFor="s7p-msg">Message</label>
              <textarea id="s7p-msg" rows={3} value={message} maxLength={2000} onChange={(e) => setMessage(e.target.value)} disabled={wasSent || shownMail !== null} data-testid="proposal-send-message" />
            </div>
            <div className="sv-pr-snd">
              <p className="sv-cv-n s7p-how">
                {house === null ? 'Nothing can be sent until the production has a house.'
                  : `${house}'s contact gets this message and a link to the printed proposal, with replies to you. It is the document as last saved. Nothing is sent anywhere else.`}
              </p>
              {wasSent ? (
                <p className="sv-cv-n" data-testid="proposal-was-sent">Sent to {house ?? 'the production house'} {dayWords(record.sentOn === '' ? null : record.sentOn)}.</p>
              ) : shownMail !== null ? (
                <p className="sv-cv-n" data-testid="proposal-send-state">To {house ?? 'the production house'}: <MailState mailId={shownMail} sentLabel="Sent" onSent={onSent} /></p>
              ) : house !== null ? (
                <button type="button" className="sv-go" disabled={busy} onClick={() => { void send(); }} data-testid="proposal-send-go">
                  <StudioIcon n="send" s={15} sw={2} /> {busy ? 'Sending…' : `Send to ${house}`}
                </button>
              ) : null}
            </div>
            {problem === null ? null : <p className="s7p-status s7p-problem" role="alert" data-testid="proposal-send-refused">{problem}</p>}
          </>
        )}
      </div>

      <div className="sv-pr-sh" data-testid="proposal-sent-list">
        <h3>Sent <small>{unread ? 'could not be read' : `${sent.length} proposal${sent.length === 1 ? '' : 's'}`}</small></h3>
        {unread ? null : (
          <>
            <div className="sv-pr-sc">
              <div><b>{waiting}</b><small>waiting</small></div>
              <div><b>{opened}</b><small>opened by the house</small></div>
              <div><b>{accepted}</b><small>accepted</small></div>
              <div><b>{declined}</b><small>declined</small></div>
            </div>
            <div className="sv-pr-sl">
              {sent.length === 0 ? <p className="sv-pr-no">Nothing sent yet.</p> : sent.map((s) => (
                <div key={s.projectId} data-testid="proposal-sent-row" data-project={s.projectId} data-status={s.status}>
                  <span className="sv-ic"><StudioIcon n="send" s={14} sw={2} /></span>
                  <span className="sv-m"><b>{proposalTitle(s)}</b><small>To {s.houseName ?? 'its production house'} · {standingWords(s)}{s.downloads > 0
                    ? <span data-testid="proposal-downloads"> · downloaded {s.downloads === 1 ? 'once' : `${s.downloads} times`}</span> : null}</small></span>
                  <small>{dayWords(s.sentAt)}</small>
                </div>
              ))}
            </div>
            <p className="sv-pr-dn">Each one went to its production house&rsquo;s contact by email, with a link to the printed proposal.</p>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Drafts (his `viewDrf`) ────────────────────────────────────────────── */

function DraftsView({ drafts, unread, onChanged }: { drafts: ProposalRow[]; unread: boolean; onChanged: () => void }): React.ReactElement {
  const [problem, setProblem] = useState<string | null>(null);
  const word = async (d: ProposalRow): Promise<void> => {
    setProblem(null);
    const r = await fetch(`/api/project-records/${encodeURIComponent(d.projectId)}/records/proposal`, { cache: 'no-store' }).catch(() => null);
    const a = r === null || !r.ok ? null : await r.json().catch(() => null) as { proposal?: KeptProposal | null } | null;
    const body = a?.proposal?.body ?? null;
    if (body === null) { setProblem(`${proposalTitle(d)} could not be read, so no Word file was made.`); return; }
    download(`${fileName(proposalTitle(d))}.doc`, wordFile(proposalTitle(d), body, a?.proposal?.watermark ?? null));
  };
  const remove = async (d: ProposalRow): Promise<void> => {
    if (!window.confirm(`Delete the draft proposal for ${d.projectTitle}? Its document, note, timeline and picked references are removed. The production's records are not touched.`)) return;
    setProblem(null);
    const r = await fetch(`/api/project-records/${encodeURIComponent(d.projectId)}/proposal`, { method: 'DELETE' }).catch(() => null);
    if (r === null || !r.ok) {
      const a = r === null ? null : await r.json().catch(() => null) as { error?: string } | null;
      setProblem(a?.error ?? 'The draft could not be deleted.');
      return;
    }
    onChanged();
  };
  return (
    <div className="sv-pr-tp" data-testid="proposal-drafts">
      <div className="sv-pr-ban">
        <div>
          <b>{unread ? 'Your drafts could not be read' : `${drafts.length} draft${drafts.length === 1 ? '' : 's'} saved`}</b>
          <small>Download any draft as PDF or Word, or pick it up where you left off.</small>
        </div>
      </div>
      {problem === null ? null : <p className="s7p-status s7p-problem" role="alert" data-testid="proposal-drafts-problem">{problem}</p>}
      <div className="sv-pr-dg">
        {unread ? null : drafts.length === 0 ? (
          <div className="sv-pr-emp" data-testid="proposal-drafts-empty">No drafts yet. Write something in <b>Prepare a proposal</b> and press Save draft.</div>
        ) : drafts.map((d) => {
          const t = templateOf(d.templateKey);
          const hasDoc = d.pages !== null;
          return (
            <div className="sv-pr-dc" key={d.projectId} data-testid="proposal-draft" data-project={d.projectId}>
              <Link className="sv-pr-dp" href={address({ project: d.projectId, tab: 'prep' })} aria-label={`Edit ${proposalTitle(d)}`}><Mini colour={t?.colour ?? null} /></Link>
              <div className="sv-pr-dm">
                <b title={proposalTitle(d)}>{proposalTitle(d)}</b>
                <small>
                  {t?.name ?? 'From the records'} · {d.pages === null ? 'not edited as pages yet' : `${d.pages} page${d.pages === 1 ? '' : 's'}`}
                  {' '}· saved {dayWords(d.bodySavedAt ?? d.updatedAt)}{d.sending ? ' · being sent' : ''}
                </small>
              </div>
              <div className="sv-pr-da">
                <Link href={address({ project: d.projectId, tab: 'prep' })} className="s7p-da" data-testid="proposal-draft-edit">Edit</Link>
                {hasDoc
                  ? <a href={hrefFor('production', d.projectId, { view: 'proposal/print' })} target="_blank" rel="noopener noreferrer" className="s7p-da">PDF</a>
                  : <button type="button" disabled title="Save its document in the editor first">PDF</button>}
                <button type="button" disabled={!hasDoc} title={hasDoc ? undefined : 'Save its document in the editor first'} onClick={() => { void word(d); }}>Word</button>
                <Link href={address({ project: d.projectId, tab: 'send' })} className="s7p-da">Send</Link>
                <button type="button" className="sv-x" disabled={d.sending} aria-label={`Delete the draft for ${d.projectTitle}`} onClick={() => { void remove(d); }} data-testid="proposal-draft-delete">✕</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
