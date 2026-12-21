'use client';

/**
 * HIS RIGHT-HAND PANEL (sir's 7 December Send proposal, `sideHTML`): Compliance
 * overview · Contract checklist · Template library, and the tools his toolbar
 * groups open into it (`viewRead`, `viewFind`, `viewCmpd`, `viewLit`,
 * `viewBoth`, `viewPriv`, `viewAppr`, `viewForm`, `viewWm`, `viewAcc`).
 *
 * Every figure here is counted from the document's own headings and words
 * (lib/proposal-editor.ts `analyze`), or read from the proposal's record:
 * nothing is estimated. His Approvals named invented people who "signed off";
 * here the steps are the proposal's real ones — saved, sent, opened by the
 * house, decided by the house. His Access offered per-person rights the
 * studio does not have; here it says who can open the proposal, and that
 * per-person rights are not built.
 */
/* Sir's 7 December Send proposal: our glue for his frame and his stored pages, loaded wherever these are drawn. */
import '../../app/studio-s7-proposal.css';

import { useState } from 'react';

import {
  CLAUSES, GROUPS, SIGNING, TEMPLATES, WATERMARKS, compareLines, findIn, formBlocks, level, privateFinds, readContract,
  type Analysis, type Block, type ClauseState, type TemplateKey,
} from '../../lib/proposal-editor';
import { dayWords } from '../../lib/proposal-studio';
import type { StudioIconName } from '../../lib/studio-icons';
import { StudioIcon } from '../studio/StudioIcon';

export type SideTab = 'cmp' | 'ck' | 'tpl';
export type SideView = 'cmp' | 'find' | 'read' | 'cmpd' | 'lit' | 'both' | 'priv' | 'appr' | 'form' | 'wm' | 'acc';

/** His `TOOLS`, in his three groups: key, name, icon, colour class and line. */
export const TOOL_GROUPS: readonly { name: string; short: string; icon: StudioIconName; tone: string; tools: readonly { v: SideView; name: string; icon: StudioIconName; tone: string; line: string }[] }[] = [
  { name: 'Search & analysis', short: 'Search & analysis', icon: 'search', tone: 'sv-t1', tools: [
    { v: 'find', name: 'Clause finder', icon: 'search', tone: 'sv-t1', line: 'Find any clause, like finding a loose thread' },
    { v: 'read', name: 'Read the contract', icon: 'book', tone: 'sv-t2', line: 'Plain-English summary of parties, money and dates' },
    { v: 'cmpd', name: 'Compare drafts', icon: 'layers', tone: 'sv-t3', line: 'See what changed since the template or last draft' },
  ] },
  { name: 'Compliance & contracts', short: 'Compliance', icon: 'check', tone: 'sv-t4', tools: [
    { v: 'cmp', name: 'Compliance', icon: 'check', tone: 'sv-t4', line: 'Is every important clause stitched in?' },
    { v: 'lit', name: 'Litigation & catch points', icon: 'alert', tone: 'sv-t5', line: 'Where a dispute could start' },
    { v: 'both', name: 'Both-ends safeguards', icon: 'users', tone: 'sv-t6', line: 'What protects the designer and the producer' },
    { v: 'priv', name: 'Private data', icon: 'eye', tone: 'sv-t7', line: 'Measurements, phone numbers and IDs' },
  ] },
  { name: 'Documents & access', short: 'Docs & access', icon: 'bookmark', tone: 'sv-t8', tools: [
    { v: 'appr', name: 'Approvals', icon: 'bookmark', tone: 'sv-t8', line: 'Where the proposal stands with the house' },
    { v: 'form', name: 'Forms', icon: 'notepad', tone: 'sv-t9', line: 'Fitting, rental and sign-off blocks' },
    { v: 'wm', name: 'Watermark', icon: 'tag', tone: 'sv-t10', line: 'Draft or confidential mark' },
    { v: 'acc', name: 'Access', icon: 'user', tone: 'sv-t11', line: 'Who can open this proposal' },
  ] },
];

/** His `ring(score, size)`: the score in a circle, coloured by his three levels. */
export function Ring({ score, size }: { score: number; size: number }): React.ReactElement {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const col = score >= 80 ? '#0f8f57' : score >= 50 ? '#d98a00' : '#d6336c';
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eee9dc" strokeWidth={6} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${((c * score) / 100).toFixed(1)} ${c.toFixed(1)}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="53%" textAnchor="middle" dominantBaseline="middle" fontSize={size / 3.2} fontWeight={700} fill="#1a1a1a" fontFamily="inherit">{score}</text>
    </svg>
  );
}

const TAG: Record<ClauseState['state'], React.ReactElement> = {
  ok: <em className="sv-ok">Clear</em>,
  weak: <em className="sv-wk">Tighten</em>,
  miss: <em className="sv-ms">Missing</em>,
};

export interface SideProps {
  tab: SideTab;
  view: SideView;
  onTab: (t: SideTab) => void;
  onView: (v: SideView) => void;
  analysis: Analysis;
  blocks: Block[];
  /** The lines of what this version is compared with, and its name. */
  baseline: { blocks: Block[]; label: string };
  locked: boolean;
  signing: string[];
  onSigning: (key: string) => void;
  onAdd: (ids: string[]) => void;
  onGo: (page: number, blank?: boolean) => void;
  onMask: () => void;
  onInsert: (html: string, name: string) => void;
  watermark: string | null;
  onWatermark: (w: string | null) => void;
  templateKey: TemplateKey | null;
  onTemplate: (k: TemplateKey) => void;
  facts: { title: string; studio: string | null; house: string | null };
  standing: { status: string; sending: boolean; savedAt: string | null; sentAt: string | null; viewedAt: string | null; decidedAt: string | null };
}

export function ProposalSide(props: SideProps): React.ReactElement {
  const { tab, analysis: a, signing } = props;
  const clausesReady = a.items.filter((i) => i.state !== 'miss').length;
  const ready = clausesReady + SIGNING.filter((s) => signing.includes(s.key)).length;
  const total = CLAUSES.length + SIGNING.length;
  const lv = level(a.score);
  return (
    <aside className="sv-pr-side" data-side aria-label="Contract tools" data-testid="proposal-side">
      <div className="sv-sd-t" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'cmp'} className={tab === 'cmp' ? 'sv-on' : ''} onClick={() => { props.onTab('cmp'); props.onView('cmp'); }} data-testid="proposal-side-cmp">
          Compliance overview<em className={`sv-${lv.tone}`} data-testid="proposal-score-tab">{a.score}</em>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'ck'} className={tab === 'ck' ? 'sv-on' : ''} onClick={() => props.onTab('ck')} data-testid="proposal-side-ck">
          Contract checklist<em data-testid="proposal-checklist-count">{ready}/{total}</em>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'tpl'} className={tab === 'tpl' ? 'sv-on' : ''} onClick={() => props.onTab('tpl')} data-testid="proposal-side-tpl">
          Template library<em>{TEMPLATES.length}</em>
        </button>
      </div>
      <div className="sv-sd-b">
        {tab === 'ck' ? <Checklist {...props} ready={ready} total={total} />
          : tab === 'tpl' ? <TemplateList {...props} />
            : <ViewBody {...props} />}
      </div>
    </aside>
  );
}

function Back({ title, onView }: { title: string; onView: (v: SideView) => void }): React.ReactElement {
  return <div className="sv-cv-h"><button type="button" onClick={() => onView('cmp')}>‹ Overview</button><b>{title}</b></div>;
}

function ViewBody(props: SideProps): React.ReactElement {
  switch (props.view) {
    case 'find': return <Finder {...props} />;
    case 'read': return <ReadIt {...props} />;
    case 'cmpd': return <Compare {...props} />;
    case 'lit': return <CatchPoints {...props} />;
    case 'both': return <BothEnds {...props} />;
    case 'priv': return <PrivateData {...props} />;
    case 'appr': return <Approvals {...props} />;
    case 'form': return <Forms {...props} />;
    case 'wm': return <Watermark {...props} />;
    case 'acc': return <Access {...props} />;
    default: return <Overview {...props} />;
  }
}

/** His `viewOverview`. */
function Overview({ analysis: a, locked, onAdd, onGo, onView }: SideProps): React.ReactElement {
  const lv = level(a.score);
  const missing = a.items.filter((i) => i.state === 'miss').map((i) => i.clause.id);
  return (
    <div data-testid="proposal-overview" data-score={a.score}>
      <div className="sv-cv-sc">
        <div className="sv-rg"><Ring score={a.score} size={92} /></div>
        <div>
          <b className={`sv-${lv.tone}`} data-testid="proposal-level">{lv.words}</b>
          <small data-testid="proposal-counts">{a.ok} clear · {a.weak} to tighten · {a.miss} missing of {CLAUSES.length} clauses</small>
        </div>
      </div>
      <div className="sv-cv-bt">
        <button type="button" className="sv-p" disabled={locked || missing.length === 0} onClick={() => onAdd(missing)} data-testid="proposal-add-all">
          <StudioIcon n="plus" s={13} sw={2} /> Add all missing clauses
        </button>
        <button type="button" onClick={() => onView('lit')}>View catch points</button>
      </div>
      {GROUPS.map((g) => (
        <div className="sv-cv-g" key={g}>
          <h5>{g}</h5>
          {a.items.filter((i) => i.clause.group === g).map((i) => (
            <div className={`sv-cv-r sv-${i.state}`} key={i.clause.id} data-testid="proposal-clause" data-clause={i.clause.id} data-state={i.state}>
              <button type="button" className="sv-n" onClick={() => onGo(i.page)} title={i.page >= 0 ? `Go to page ${i.page + 1}` : 'Not in the document yet'}>
                <i />{i.clause.label}
              </button>
              {TAG[i.state]}
              {i.state === 'miss' ? (
                <button type="button" className="sv-ad" disabled={locked} onClick={() => onAdd([i.clause.id])} data-testid="proposal-clause-add" aria-label={`Add ${i.clause.label}`}>Add</button>
              ) : i.state === 'weak' ? (
                <button type="button" className="sv-ad" onClick={() => onGo(i.page, true)} aria-label={`Tighten ${i.clause.label}: go to its blank`}>Tighten</button>
              ) : null}
            </div>
          ))}
        </div>
      ))}
      <p className="sv-cv-n">
        Both sides covered: designer <b data-testid="proposal-designer-share">{a.designer}%</b> · producer <b>{a.producer}%</b>.
        {' '}Missing clauses are added to the end of the proposal as starting text, and can be edited. This checks headings; it is not legal advice.
      </p>
    </div>
  );
}

/** His `viewChk`: the clauses tick themselves from the headings; the six "Before you sign" are ticked by hand and kept. */
function Checklist({ analysis: a, signing, onSigning, ready, total }: SideProps & { ready: number; total: number }): React.ReactElement {
  return (
    <div data-testid="proposal-checklist">
      <div className="sv-cv-sc sv-sm">
        <div className="sv-rg"><Ring score={Math.round((ready / total) * 100)} size={64} /></div>
        <div><b>{ready} of {total} ready</b><small>Clauses tick themselves from your headings. Tick the rest yourself.</small></div>
      </div>
      <h5 className="sv-cv-hd">Important clauses</h5>
      {a.items.map((i) => {
        const on = i.state !== 'miss';
        return (
          <label className={`sv-ck${on ? ' sv-on' : ''}`} key={i.clause.id}>
            <input type="checkbox" checked={on} disabled readOnly aria-describedby={`ck-${i.clause.id}`} />
            <span><b>{i.clause.label}</b><small id={`ck-${i.clause.id}`}>{i.state === 'ok' ? 'Found in the proposal' : i.state === 'weak' ? 'Found, with a blank to fill' : 'Not in the proposal yet'}</small></span>
          </label>
        );
      })}
      <h5 className="sv-cv-hd">Before you sign</h5>
      {SIGNING.map((s) => {
        const on = signing.includes(s.key);
        return (
          <label className={`sv-ck${on ? ' sv-on' : ''}`} key={s.key}>
            <input type="checkbox" checked={on} onChange={() => onSigning(s.key)} data-testid="proposal-signing" data-check={s.key} />
            <span><b>{s.label}</b></span>
          </label>
        );
      })}
    </div>
  );
}

/** His `viewTplSide`. */
function TemplateList({ templateKey, onTemplate, locked }: SideProps): React.ReactElement {
  const [q, setQ] = useState('');
  const shown = TEMPLATES.filter((t) => q.trim() === '' || `${t.name} ${t.kind}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <label className="sv-pr-ls"><StudioIcon n="search" s={14} sw={2} /><input placeholder="Find a template" aria-label="Find a template" value={q} onChange={(e) => setQ(e.target.value)} data-testid="proposal-template-find" /></label>
      <div className="sv-pr-ll">
        {shown.length === 0 ? <p className="sv-pr-no">No template found.</p> : shown.map((t) => (
          <button type="button" key={t.key} className={templateKey === t.key ? 'sv-on' : ''} disabled={locked} onClick={() => onTemplate(t.key)} data-testid="proposal-template-side" data-template={t.key}>
            <Mini colour={t.colour} />
            <span><b>{t.name}</b><small>{t.description}</small></span>
          </button>
        ))}
      </div>
    </>
  );
}

/** His `mini`: a template's small page, in the template's colour (none for a proposal that began from no template). */
export function Mini({ colour }: { colour: string | null }): React.ReactElement {
  return <span className="sv-pr-mini" style={colour === null ? undefined : { background: colour }} aria-hidden="true"><i /><i /><i className="sv-s" /><i /><i className="sv-s" /></span>;
}

/** His `viewFind`. */
function Finder({ blocks, onGo, onView }: SideProps): React.ReactElement {
  const [q, setQ] = useState('');
  const found = findIn(blocks, q);
  return (
    <div data-testid="proposal-finder">
      <Back title="Clause finder" onView={onView} />
      <label className="sv-cv-s"><StudioIcon n="search" s={14} sw={2} /><input placeholder="Find a clause or word" aria-label="Find a clause or word" value={q} onChange={(e) => setQ(e.target.value)} data-testid="proposal-find" /></label>
      <div className="sv-cv-ch">
        {['payment', 'cancel', 'ownership', 'damage', 'credit', 'liability', 'revision'].map((w) => <button type="button" key={w} onClick={() => setQ(w)}>{w}</button>)}
      </div>
      {q.trim() === '' ? <p className="sv-cv-n">Type a word or tap a chip to see where it appears and on which page.</p>
        : found.length === 0 ? <p className="sv-cv-n">No match. If it should be there, it is probably a missing clause.</p> : (
          <>
            <p className="sv-cv-n" data-testid="proposal-find-count">{found.length} match{found.length === 1 ? '' : 'es'}</p>
            {found.map((b, k) => (
              <button type="button" className="sv-fr" key={`${b.page}-${k}`} onClick={() => onGo(b.page)}>
                <small>Page {b.page + 1}</small><span>{b.text.length > 150 ? `${b.text.slice(0, 150)}…` : b.text}</span>
              </button>
            ))}
          </>
        )}
    </div>
  );
}

/** His `viewRead`: only what the document itself says. */
function ReadIt({ blocks, analysis, facts, onView }: SideProps): React.ReactElement {
  const r = readContract(blocks);
  const row = (k: string, v: string | null): React.ReactElement => (
    <div className="sv-rd"><small>{k}</small><b>{v === null || v === '' ? <em className="sv-ms">Not stated</em> : v}</b></div>
  );
  return (
    <div data-testid="proposal-read">
      <Back title="Read the contract" onView={onView} />
      <p className="sv-cv-p">
        {facts.title}: {facts.studio ?? 'Your studio'} proposes to supply costumes for {facts.house ?? 'the production house'}
        {r.value === null ? '' : <> for <b>{r.value}</b></>}{r.advance === null ? '' : `, with a ${r.advance} advance`}{r.valid === null ? '' : `. The offer is valid for ${r.valid}`}.
      </p>
      {row('Parties', `${facts.studio ?? 'Your studio'} and ${facts.house ?? 'no production house set'}`)}
      {row('Project', facts.title)}
      {row('Contract value', r.value)}
      {row('Advance', r.advance)}
      {row('Offer valid', r.valid)}
      <div className="sv-rd"><small>Deliverables</small>{r.deliverables.length > 0 ? <ul>{r.deliverables.map((x, k) => <li key={`${k}-${x}`}>{x}</li>)}</ul> : <b><em className="sv-ms">Not stated</em></b>}</div>
      <div className="sv-rd"><small>Key dates</small>{r.dates.length > 0 ? <ul>{r.dates.map((x, k) => <li key={`${k}-${x}`}>{x}</li>)}</ul> : <b><em className="sv-ms">Not stated</em></b>}</div>
      <p className="sv-cv-n">Read from the words on the pages. {analysis.miss} important clause{analysis.miss === 1 ? ' is' : 's are'} still missing. See <button type="button" className="sv-lk" onClick={() => onView('lit')}>catch points</button>.</p>
    </div>
  );
}

/** His `viewCmpd`. */
function Compare({ blocks, baseline, onView }: SideProps): React.ReactElement {
  const { added, removed } = compareLines(blocks.map((b) => b.text), baseline.blocks.map((b) => b.text));
  return (
    <div data-testid="proposal-compare">
      <Back title="Compare drafts" onView={onView} />
      <p className="sv-cv-p">Comparing this version with <b>{baseline.label}</b>.</p>
      <div className="sv-cv-2">
        <div className="sv-ad"><b>{added.length}</b><small>added lines</small></div>
        <div className="sv-rm"><b>{removed.length}</b><small>removed lines</small></div>
      </div>
      {added.slice(0, 8).map((x, k) => <div className="sv-df sv-a" key={`a${k}-${x}`}><i>+</i>{x.slice(0, 140)}</div>)}
      {removed.slice(0, 8).map((x, k) => <div className="sv-df sv-r" key={`r${k}-${x}`}><i>−</i>{x.slice(0, 140)}</div>)}
      {added.length + removed.length === 0 ? <p className="sv-cv-n">No changes yet. Edit the proposal or add clauses to see them here.</p> : null}
    </div>
  );
}

const SEV = ['', 'Low', 'Medium', 'High'] as const;

/** His `viewLit`. */
function CatchPoints({ analysis: a, locked, onAdd, onGo, onView }: SideProps): React.ReactElement {
  const open = a.items.filter((i) => i.state !== 'ok').sort((x, y) => y.clause.sev - x.clause.sev);
  return (
    <div data-testid="proposal-catch-points">
      <Back title="Litigation & catch points" onView={onView} />
      <p className="sv-cv-p">Where a dispute could start, and the stitch that prevents it.</p>
      {open.length === 0 ? <p className="sv-cv-n">No open gaps. Every important clause has a heading.</p> : open.map((i) => (
        <div className={`sv-lt sv-s${i.clause.sev}`} key={i.clause.id}>
          <div><span className="sv-sv">{SEV[i.clause.sev]}</span><b>{i.clause.label}</b>{i.state === 'weak' ? <em className="sv-wk">Blank to fill</em> : <em className="sv-ms">Missing</em>}</div>
          <p>{i.clause.risk}</p>
          {i.state === 'weak'
            ? <button type="button" onClick={() => onGo(i.page, true)}><StudioIcon n="arrowr" s={12} sw={2} /> Go to the blank</button>
            : <button type="button" disabled={locked} onClick={() => onAdd([i.clause.id])}><StudioIcon n="plus" s={12} sw={2} /> Add clause</button>}
        </div>
      ))}
      <h5 className="sv-cv-hd">Catch points in the wording</h5>
      {a.vague.length === 0 ? <p className="sv-cv-n">No vague phrases like “as required”, “ASAP” or “etc.” found.</p> : a.vague.map((v) => (
        <div className="sv-lt sv-s2" key={v.why}><div><b>“{v.word}” ×{v.n}</b></div><p>{v.why}</p></div>
      ))}
    </div>
  );
}

/** His `viewBoth`, with plain ratios (lib/proposal-editor.ts). */
function BothEnds({ analysis: a, locked, onAdd, onView }: SideProps): React.ReactElement {
  return (
    <div data-testid="proposal-both-ends">
      <Back title="Both-ends safeguards" onView={onView} />
      <div className="sv-cv-bars">
        <div><small>Designer protected</small><i><u style={{ width: `${a.designer}%` }} /></i><b>{a.designer}%</b></div>
        <div><small>Producer protected</small><i><u className="sv-c" style={{ width: `${a.producer}%` }} /></i><b>{a.producer}%</b></div>
      </div>
      <p className="sv-cv-n">Of the clauses that protect each side, the share with a heading in the proposal.</p>
      {a.items.map((i) => (
        <div className={`sv-bt sv-${i.state}`} key={i.clause.id}>
          <h6>{i.clause.label}{i.state === 'miss' ? <button type="button" disabled={locked} onClick={() => onAdd([i.clause.id])}>Add</button> : null}</h6>
          <div className="sv-bc">
            <div><small>Designer</small>{i.state === 'miss' ? <span className="sv-np">Not protected yet</span> : i.clause.designer}</div>
            <div><small>Producer</small>{i.state === 'miss' ? <span className="sv-np">Not protected yet</span> : i.clause.producer}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** His `viewPriv`. */
function PrivateData({ blocks, locked, onMask, onView }: SideProps): React.ReactElement {
  const found = privateFinds(blocks.map((b) => b.text).join(' '));
  return (
    <div data-testid="proposal-private">
      <Back title="Private data" onView={onView} />
      <p className="sv-cv-p">Looks for phone numbers, emails, Aadhaar, PAN and actor measurements. They should not travel inside a proposal.</p>
      {found.length === 0 ? <div className="sv-cv-ok">Nothing sensitive found in this proposal.</div> : (
        <>
          {found.map((f) => <div className="sv-pv" key={f.label}><b>{f.label} ×{f.n}</b><span>{f.first.slice(0, 4)}••••</span></div>)}
          <button type="button" className="sv-cv-go" disabled={locked} onClick={onMask} data-testid="proposal-mask">Mask everything found</button>
        </>
      )}
    </div>
  );
}

/** His `viewAppr`, as the proposal's real steps. */
function Approvals({ standing: s, facts, onView }: SideProps): React.ReactElement {
  const house = facts.house ?? 'The production house';
  const sent = s.status !== 'draft';
  const decided = s.status === 'accepted' || s.status === 'declined';
  const steps: { key: string; title: string; who: string; done: boolean }[] = [
    { key: 'saved', title: 'Drafted', who: s.savedAt === null ? 'Not saved yet' : `Saved ${dayWords(s.savedAt)}`, done: s.savedAt !== null },
    { key: 'sent', title: `Sent to ${house}`, who: sent ? `Sent ${dayWords(s.sentAt)}` : s.sending ? 'Its mail is on its way' : 'Send it from the Send tab', done: sent },
    { key: 'opened', title: `Opened by ${house}`, who: s.viewedAt === null ? 'Not opened in its portal yet' : `Opened ${dayWords(s.viewedAt)}`, done: s.viewedAt !== null },
    { key: 'decided', title: `${house}'s decision`, who: decided ? `${s.status === 'accepted' ? 'Accepted' : 'Declined'} ${dayWords(s.decidedAt)}` : 'The house accepts or declines in its portal', done: decided },
  ];
  const next = steps.findIndex((x) => !x.done);
  return (
    <div data-testid="proposal-approvals">
      <Back title="Approvals" onView={onView} />
      <p className="sv-cv-p">{next < 0 ? 'Every step is done.' : `Next: ${steps[next]?.title ?? ''}.`}</p>
      <div className="sv-ap">
        {steps.map((x, k) => (
          <div className={x.done ? 'sv-d' : k === next ? 'sv-n' : ''} key={x.key} data-testid="proposal-step-state" data-step={x.key} data-done={x.done}>
            <i>{x.done ? '✓' : k + 1}</i><span><b>{x.title}</b><small>{x.who}</small></span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** His `viewForm`. */
function Forms({ facts, locked, onInsert, onView }: SideProps): React.ReactElement {
  return (
    <div data-testid="proposal-forms">
      <Back title="Forms" onView={onView} />
      <p className="sv-cv-p">Insert a ready-made block at the end of the proposal.</p>
      {formBlocks({ studio: facts.studio, house: facts.house }).map((f) => (
        <button type="button" className="sv-fm" key={f.name} disabled={locked} onClick={() => onInsert(f.html, f.name)}><b>{f.name}</b><small>Insert block</small></button>
      ))}
    </div>
  );
}

/** His `viewWm`. */
function Watermark({ watermark, locked, onWatermark, onView }: SideProps): React.ReactElement {
  return (
    <div data-testid="proposal-watermark">
      <Back title="Watermark" onView={onView} />
      <p className="sv-cv-p">Shown on every page, printed with it, and in the Word download. Saved with the draft.</p>
      <div className="sv-wm">
        {WATERMARKS.map((w) => (
          <button type="button" key={w.label} className={watermark === w.value ? 'sv-on' : ''} aria-pressed={watermark === w.value} disabled={locked} onClick={() => onWatermark(w.value)} data-testid="proposal-wm" data-wm={w.value ?? 'none'}>{w.label}</button>
        ))}
      </div>
    </div>
  );
}

/** His `viewAcc`, as it is: no per-person rights exist yet. */
function Access({ facts, onView }: SideProps): React.ReactElement {
  return (
    <div data-testid="proposal-access">
      <Back title="Access" onView={onView} />
      <div className="sv-ac"><i>{(facts.studio ?? 'S').slice(0, 2).toUpperCase()}</i><span><b>Everyone in {facts.studio ?? 'your studio'}</b><small>Can open and edit this proposal</small></span></div>
      <div className="sv-ac"><i>{(facts.house ?? 'PH').slice(0, 2).toUpperCase()}</i><span><b>{facts.house ?? 'The production house'}</b><small>Opens it from the link in the mail once it is sent, and decides in its portal</small></span></div>
      <p className="sv-cv-n">Choosing what each person can do (edit, comment, view) is not built yet.</p>
    </div>
  );
}
