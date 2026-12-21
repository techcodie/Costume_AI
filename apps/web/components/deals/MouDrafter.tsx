'use client';

/**
 * SIR'S 7 DECEMBER MOU — "describe the deal in your own words. The studio drafts the MOU clause by clause for you to
 * review" (0187; GET/POST /api/mous).
 *
 * His five steps, on one page: pick the agreement (his three), tell the studio the terms (the parties, the work, the
 * fee, the dates, the delivery and what happens if it slips), the clauses are drafted (his five, in his order), review
 * and edit (one clause at a time; the rest stay in order), and share within the team.
 *
 * WHO DRAFTS: the API, from fixed templates in code, filled with the terms — the same terms give the same words, and
 * a term left out is written "[to be agreed]", counted here so a reviewer sees what is still open. No model writes a
 * clause, and the page says so rather than calling it AI. A clause a person changed is marked Edited; new terms
 * redraft only the clauses nobody edited.
 */
/* Sir's 7 December Leads, Wish list and MOU: his My Library frame, and what his file draws for them. Loaded with these. */
import '../../app/studio-s7-deals.css';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { deal, paiseOf, plural, typedOf } from '../../lib/deals';
import { latestChanged } from '../../lib/latest-changed';
import { StudioIcon } from '../studio/StudioIcon';

type Kind = 'designer_house' | 'tailor_designer' | 'vendor_supply';
type ClauseKey = 'parties' | 'scope' | 'fee' | 'timeline' | 'confidentiality';
interface Terms {
  partyA: string | null; partyB: string | null; production: string | null; work: string | null; deliverables: string | null;
  feeMinor: number | null; currency: string; advancePct: number | null; paymentDays: number | null; startOn: string | null; deliverOn: string | null;
  deliveryPlace: string | null; graceDays: number | null; latePctPerDay: number | null; lateCapPct: number | null; confidentialityYears: number | null;
}
interface Clause { key: ClauseKey; position: number; heading: string; body: string; edited: boolean; editedBy: string | null; editedAt: string | null; gaps: number }
interface Mou {
  id: string; kind: Kind; kindLabel: string; title: string; terms: Terms; clauses: Clause[]; shares: { userId: string; name: string }[];
  author: { id: string; name: string }; mine: boolean; canWrite: boolean; gaps: number; updatedAt: string;
}
interface Summary { id: string; kind: Kind; kindLabel: string; title: string; author: string; mine: boolean; shared: number; updatedAt: string }
interface Home {
  drafts: Summary[]; canWrite: boolean; kinds: { key: Kind; label: string; a: string; b: string }[];
  parties: { studio: string | null; houses: string[]; vendors: { name: string; kind: string }[]; projects: { id: string; title: string }[] };
  team: { id: string; displayName: string; role: string }[];
}

/** The terms form as typed: every field a string, empty for "not given". */
interface Typed {
  title: string; partyA: string; partyB: string; production: string; work: string; deliverables: string; fee: string; advancePct: string;
  paymentDays: string; startOn: string; deliverOn: string; deliveryPlace: string; graceDays: string; latePctPerDay: string; lateCapPct: string;
  confidentialityYears: string;
}
const BLANK: Typed = {
  title: '', partyA: '', partyB: '', production: '', work: '', deliverables: '', fee: '', advancePct: '', paymentDays: '', startOn: '', deliverOn: '',
  deliveryPlace: '', graceDays: '', latePctPerDay: '', lateCapPct: '', confidentialityYears: '',
};
const num = (n: number | null): string => (n === null ? '' : String(n));
const typedOfMou = (m: Mou): Typed => ({
  title: m.title, partyA: m.terms.partyA ?? '', partyB: m.terms.partyB ?? '', production: m.terms.production ?? '', work: m.terms.work ?? '',
  deliverables: m.terms.deliverables ?? '', fee: typedOf(m.terms.feeMinor), advancePct: num(m.terms.advancePct), paymentDays: num(m.terms.paymentDays),
  startOn: m.terms.startOn ?? '', deliverOn: m.terms.deliverOn ?? '', deliveryPlace: m.terms.deliveryPlace ?? '', graceDays: num(m.terms.graceDays),
  latePctPerDay: num(m.terms.latePctPerDay), lateCapPct: num(m.terms.lateCapPct), confidentialityYears: num(m.terms.confidentialityYears),
});

/** The typed form as terms, or what is wrong with it — checked here so nothing half-typed is sent. */
function termsOf(t: Typed): { ok: true; terms: Record<string, unknown> } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const words = (s: string): string | null => (s.trim() === '' ? null : s.trim());
  const whole = (s: string, what: string): number | null => {
    if (s.trim() === '') return null;
    if (!/^\d{1,4}$/.test(s.trim())) { problems.push(`${what}: write a whole number.`); return null; }
    return Number(s.trim());
  };
  const fee = t.fee.trim() === '' ? null : paiseOf(t.fee);
  if (t.fee.trim() !== '' && fee === null) problems.push('The fee: write it in rupees, as digits: 450000 or 4,50,000.');
  let late: number | null = null;
  if (t.latePctPerDay.trim() !== '') {
    if (/^\d{1,2}(?:\.\d{1,2})?$/.test(t.latePctPerDay.trim())) late = Number(t.latePctPerDay.trim());
    else problems.push('The reduction for each late day: write a percentage, as 1 or 0.5.');
  }
  const terms = {
    partyA: words(t.partyA), partyB: words(t.partyB), production: words(t.production), work: words(t.work), deliverables: words(t.deliverables),
    feeMinor: fee, currency: 'INR', advancePct: whole(t.advancePct, 'The advance'), paymentDays: whole(t.paymentDays, 'The days to pay'),
    startOn: words(t.startOn), deliverOn: words(t.deliverOn), deliveryPlace: words(t.deliveryPlace), graceDays: whole(t.graceDays, 'The grace period'),
    latePctPerDay: late, lateCapPct: whole(t.lateCapPct, 'The most a delay can take off'), confidentialityYears: whole(t.confidentialityYears, 'How long it stays confidential'),
  };
  return problems.length > 0 ? { ok: false, problems } : { ok: true, terms };
}

const LAWYER = 'Drafts are for review. Have a lawyer check any agreement before it is signed.';

/** The page's own address for a draft; null is the blank form, asked for, so a reload keeps it blank. */
const addressOf = (id: string | null): string => (id === null ? '/designer/mou?new=1' : `/designer/mou?draft=${encodeURIComponent(id)}`);

export function MouDrafter({ initialDraft, startFresh = false }: { initialDraft: string | null; startFresh?: boolean }): React.ReactElement {
  const [home, setHome] = useState<Home | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(initialDraft);
  const [mou, setMou] = useState<Mou | null>(null);
  const [kind, setKind] = useState<Kind>('designer_house');
  const [typed, setTyped] = useState<Typed>(BLANK);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // A bare /designer/mou reopens the draft changed last, once, when the list first arrives — so the page shows the
  // studio's work rather than an empty form. ?draft= and ?new=1 are both asked-for, so neither is overridden. Decided
  // in the same update that stores the list, so the page is never hydrated with the choice still to come.
  const reopen = useRef(initialDraft === null && !startFresh);
  const loadHome = useCallback(async (): Promise<void> => {
    const r = await deal<Home>('GET', '/api/mous');
    if (!r.ok) { setFailed(r.error); return; }
    if (reopen.current) {
      reopen.current = false;
      const latest = latestChanged(r.value.drafts);
      if (latest !== null) { setOpenId(latest.id); window.history.replaceState(null, '', addressOf(latest.id)); }
    }
    setHome(r.value); setFailed(null);
  }, []);
  useEffect(() => { void loadHome(); }, [loadHome]);

  // The open draft follows ?draft=, so a reload or a shared link (the notification's) opens it.
  useEffect(() => {
    if (openId === null) { setMou(null); return; }
    let live = true;
    void deal<Mou>('GET', `/api/mous/${encodeURIComponent(openId)}`).then((r) => {
      if (!live) return;
      if (r.ok) { setMou(r.value); setKind(r.value.kind); setTyped(typedOfMou(r.value)); setProblems([]); } else { setMou(null); setProblems([r.error]); }
    });
    return () => { live = false; };
  }, [openId]);
  const open = (id: string | null): void => {
    setOpenId(id);
    reopen.current = false;
    window.history.replaceState(null, '', addressOf(id));
  };
  const startNew = (): void => {
    open(null);
    setKind('designer_house');
    setTyped({ ...BLANK, partyA: home?.parties.studio ?? '' });
    setProblems([]);
  };

  /** Picking the agreement fills the studio's own side when it is still empty. */
  const pickKind = (k: Kind): void => {
    setKind(k);
    const studio = home?.parties.studio ?? '';
    if (studio === '') return;
    setTyped((t) => (k === 'designer_house'
      ? { ...t, partyA: t.partyA === '' || t.partyA === studio ? studio : t.partyA, partyB: t.partyB === studio ? '' : t.partyB }
      : { ...t, partyB: t.partyB === '' || t.partyB === studio ? studio : t.partyB, partyA: t.partyA === studio ? '' : t.partyA }));
  };

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const read = termsOf(typed);
    if (!read.ok) { setProblems(read.problems); return; }
    setBusy(true);
    const title = typed.title.trim() === '' ? null : typed.title.trim();
    const r = mou === null
      ? await deal<{ id: string; mou: Mou }>('POST', '/api/mous', { kind, title, terms: read.terms })
      : await deal<Mou>('PATCH', `/api/mous/${encodeURIComponent(mou.id)}`, { title, terms: read.terms });
    setBusy(false);
    if (!r.ok) { setProblems([r.error]); return; }
    setProblems([]);
    const next = 'mou' in r.value ? r.value.mou : r.value;
    setMou(next);
    setTyped(typedOfMou(next));
    if (openId !== next.id) open(next.id);
    await loadHome();
  };

  const remove = async (): Promise<void> => {
    if (mou === null) return;
    const r = await deal<unknown>('DELETE', `/api/mous/${encodeURIComponent(mou.id)}`);
    if (!r.ok) { setProblems([r.error]); return; }
    startNew();
    await loadHome();
  };

  const can = home?.canWrite === true;
  const writing = mou === null ? can : mou.canWrite;
  const roles = home?.kinds.find((k) => k.key === kind);
  const field = (k: keyof Typed) => ({ value: typed[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setTyped({ ...typed, [k]: e.currentTarget.value }) });
  const houses = [...new Set(home?.parties.houses ?? [])];
  const vendors = [...new Set((home?.parties.vendors ?? []).filter((v) => kind !== 'tailor_designer' || v.kind === 'tailor').map((v) => v.name))];

  return (
    <div className="sv-abp sv-sup sv-lbp sv-x2 sv-own s7d-page" data-testid="mou-page" data-hydrated={home === null ? 'false' : 'true'} data-open={openId ?? ''}>
      <div className="sv-sp-head">
        <span className="sv-sp-logo s7d-logo-mou"><StudioIcon n="notepad" s={26} sw={1.6} /></span>
        <h1 className="sv-sp-title">MOU drafter</h1>
        <span className="s7d-sp" />
        {can ? (
          <button type="button" className="sv-x2-b sv-gold" onClick={startNew} data-testid="mou-new"><StudioIcon n="plus" s={13} sw={2.4} /> New MOU</button>
        ) : null}
        <Link className="sv-x sv-sp-x" href="/designer/proposal">✕ Close</Link>
      </div>
      <div className="sv-x2-pg">
        <div className="sv-x2-hd">
          <div>
            {/* The head line above is the page's one h1 and its one name; this block keeps the group and the sentence (named once, the client, 20 December). */}
            <small>Send proposal</small>
            <p>Describe the deal in your own words. The studio drafts the MOU clause by clause for you to review.</p>
          </div>
        </div>
        <p className="sv-x2-mut" data-testid="mou-how">
          The clauses come from the studio’s templates, filled with your terms; no AI writes them. A term you leave out stays {'“[to be agreed]”'}, never a guess.
        </p>

        {failed !== null ? <div className="sv-x2-empty" role="alert" data-testid="mou-failed"><b>The MOU drafts could not be read</b><p>{failed}</p></div> : null}
        {home === null && failed === null ? <p className="sv-x2-mut" aria-busy="true">Reading your drafts…</p> : null}

        {home !== null ? (
          <>
            {home.drafts.length > 0 ? (
              <nav className="s7d-drafts" aria-label="Your MOU drafts" data-testid="mou-drafts">
                {home.drafts.map((d) => (
                  <a key={d.id} href={`/designer/mou?draft=${encodeURIComponent(d.id)}`} aria-current={d.id === openId ? 'page' : undefined} data-testid="mou-draft-link" data-draft={d.id}
                    onClick={(e) => { e.preventDefault(); open(d.id); }}>
                    {d.title}{d.mine ? '' : ` · from ${d.author}`}
                  </a>
                ))}
              </nav>
            ) : null}

            <div className="s7d-mou">
              {writing ? (
                <form className="s7d-terms" onSubmit={(e) => { void submit(e); }} data-testid="mou-terms">
                  <h2>The agreement</h2>
                  <div className="s7d-kinds" role="group" aria-label="The agreement">
                    {home.kinds.map((k) => (
                      <button key={k.key} type="button" aria-pressed={kind === k.key} disabled={mou !== null} onClick={() => pickKind(k.key)} data-testid="mou-kind" data-kind={k.key}>
                        {k.label}
                      </button>
                    ))}
                  </div>
                  <h2 style={{ marginTop: 16 }}>The terms</h2>
                  <label>{cap(roles?.a ?? 'The first party')}<input {...field('partyA')} maxLength={120} list="mou-party-a" data-testid="mou-party-a" /></label>
                  <label>{cap(roles?.b ?? 'The second party')}<input {...field('partyB')} maxLength={120} list="mou-party-b" data-testid="mou-party-b" /></label>
                  <datalist id="mou-party-a">{(kind === 'designer_house' ? [home.parties.studio ?? ''] : vendors).filter((n) => n !== '').map((n) => <option key={n} value={n} />)}</datalist>
                  <datalist id="mou-party-b">{(kind === 'designer_house' ? houses : [home.parties.studio ?? '']).filter((n) => n !== '').map((n) => <option key={n} value={n} />)}</datalist>
                  <label>The production (optional)<input {...field('production')} maxLength={160} list="mou-projects" data-testid="mou-production" /></label>
                  <datalist id="mou-projects">{home.parties.projects.map((p) => <option key={p.id} value={p.title} />)}</datalist>
                  <label>The work, in your own words<textarea {...field('work')} rows={3} maxLength={1500} data-testid="mou-work" /></label>
                  <label>What is delivered<textarea {...field('deliverables')} rows={2} maxLength={1500} data-testid="mou-deliverables" /></label>
                  <div className="s7d-row2">
                    <label>Fee in ₹<input {...field('fee')} inputMode="decimal" placeholder="450000" data-testid="mou-fee" /></label>
                    <label>Advance, %<input {...field('advancePct')} inputMode="numeric" placeholder="30" data-testid="mou-advance" /></label>
                  </div>
                  <label>Balance paid within, days of delivery<input {...field('paymentDays')} inputMode="numeric" data-testid="mou-pay-days" /></label>
                  <div className="s7d-row2">
                    <label>Work starts<input {...field('startOn')} type="date" data-testid="mou-start" /></label>
                    <label>Delivered by<input {...field('deliverOn')} type="date" data-testid="mou-deliver" /></label>
                  </div>
                  <label>Delivered where<input {...field('deliveryPlace')} maxLength={200} data-testid="mou-place" /></label>
                  <h2 style={{ marginTop: 16 }}>If it slips</h2>
                  <div className="s7d-row2">
                    <label>Grace, days<input {...field('graceDays')} inputMode="numeric" data-testid="mou-grace" /></label>
                    <label>Less per late day, %<input {...field('latePctPerDay')} inputMode="decimal" data-testid="mou-late" /></label>
                  </div>
                  <label>At most, % of the fee<input {...field('lateCapPct')} inputMode="numeric" data-testid="mou-cap" /></label>
                  <label>Confidential for, years after the work<input {...field('confidentialityYears')} inputMode="numeric" data-testid="mou-years" /></label>
                  <label>Title (optional)<input {...field('title')} maxLength={160} data-testid="mou-title" /></label>
                  {problems.length > 0 ? (
                    <div className="s7d-problem" role="alert" data-testid="mou-problem">{problems.map((p) => <div key={p}>{p}</div>)}</div>
                  ) : null}
                  <button type="submit" className="sv-x2-b" disabled={busy} data-testid={mou === null ? 'mou-draft' : 'mou-redraft'}>
                    {mou === null ? 'Draft the clauses' : 'Redraft with these terms'}
                  </button>
                  {mou !== null ? <p className="s7d-small" style={{ marginTop: 8 }}>A clause you edited keeps your words.</p> : null}
                </form>
              ) : (
                <div className="s7d-terms">
                  <h2>{mou === null ? 'No draft open' : mou.kindLabel}</h2>
                  <p className="s7d-small">{mou === null ? 'Pick a draft above.' : `Drafted by ${mou.author.name}, shared with you to review. Only ${mou.author.name} changes it.`}</p>
                  {problems.length > 0 && mou === null ? <div className="s7d-problem" role="alert" data-testid="mou-problem">{problems.join(' ')}</div> : null}
                </div>
              )}

              {mou !== null ? <MouDocument mou={mou} team={home.team} onChange={(m) => { setMou(m); void loadHome(); }} onRemove={remove} /> : (
                <div className="s7d-doc" data-testid="mou-doc-empty">
                  <h2>Five clauses</h2>
                  <p className="s7d-small">Parties · Scope of work · Fee and payment · Timeline and delivery · Confidentiality. They appear here once the terms are in.</p>
                </div>
              )}
            </div>
          </>
        ) : null}

        <p className="s7d-lawyer" data-testid="mou-lawyer">{LAWYER}</p>
      </div>
    </div>
  );
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function MouDocument({ mou, team, onChange, onRemove }: {
  mou: Mou; team: Home['team']; onChange: (m: Mou) => void; onRemove: () => Promise<void>;
}): React.ReactElement {
  const [editing, setEditing] = useState<{ key: ClauseKey; text: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [shared, setShared] = useState<string | null>(null);
  useEffect(() => { setEditing(null); setProblem(null); setPicked(new Set()); setShared(null); }, [mou.id]);

  const save = async (): Promise<void> => {
    if (editing === null) return;
    const r = await deal<Mou>('PATCH', `/api/mous/${encodeURIComponent(mou.id)}/clauses/${editing.key}`, { body: editing.text });
    if (!r.ok) { setProblem(r.error); return; }
    setProblem(null); setEditing(null); onChange(r.value);
  };
  const redraft = async (key: ClauseKey): Promise<void> => {
    const r = await deal<Mou>('POST', `/api/mous/${encodeURIComponent(mou.id)}/clauses/${key}/redraft`);
    if (!r.ok) { setProblem(r.error); return; }
    setProblem(null); onChange(r.value);
  };
  const share = async (): Promise<void> => {
    const r = await deal<{ sent: number; already: number; mou: Mou }>('POST', `/api/mous/${encodeURIComponent(mou.id)}/share`, { userIds: [...picked] });
    if (!r.ok) { setProblem(r.error); return; }
    setProblem(null); setPicked(new Set());
    setShared(`Shared with ${plural(r.value.sent, 'person', 'people')}${r.value.already > 0 ? `; ${r.value.already} already had it` : ''}.`);
    onChange(r.value.mou);
  };
  const sharedWith = new Set(mou.shares.map((s) => s.userId));

  return (
    <article className="s7d-doc" data-testid="mou-doc" data-draft={mou.id}>
      <h2>{mou.title}</h2>
      <p className="s7d-small">{mou.kindLabel} · drafted by {mou.author.name}</p>
      <p className={mou.gaps > 0 ? 's7d-small s7d-gaps' : 's7d-small'} data-testid="mou-gaps" data-gaps={mou.gaps}>
        {mou.gaps === 0 ? 'Every term is filled in.' : `${plural(mou.gaps, 'term is', 'terms are')} still to be agreed.`}
      </p>
      {mou.clauses.map((c) => (
        <section key={c.key} className="s7d-clause" data-testid="mou-clause" data-key={c.key} data-edited={c.edited ? 'true' : 'false'}>
          <h3>
            {c.heading}
            {c.edited ? <span className="s7d-edited" data-testid="mou-edited">Edited{c.editedBy === null ? '' : ` by ${c.editedBy}`}</span> : null}
          </h3>
          {editing?.key === c.key ? (
            <>
              <textarea value={editing.text} onChange={(e) => setEditing({ key: c.key, text: e.currentTarget.value })} maxLength={6000}
                aria-label={`${c.heading}, your words`} data-testid="mou-clause-text" />
              <div className="s7d-acts">
                <button type="button" className="sv-x2-b sv-sm" onClick={() => { void save(); }} data-testid="mou-clause-save">Save the clause</button>
                <button type="button" className="sv-x2-b sv-g sv-sm" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              {c.body.split('\n\n').map((para, i) => <p key={`${c.key}-${String(i)}`} data-testid="mou-clause-body">{para}</p>)}
              {mou.canWrite ? (
                <div className="s7d-acts">
                  <button type="button" className="sv-x2-b sv-g sv-sm" onClick={() => setEditing({ key: c.key, text: c.body })} aria-label={`Edit ${c.heading}`} data-testid="mou-edit">Edit</button>
                  {c.edited ? (
                    <button type="button" className="sv-x2-b sv-g sv-sm" onClick={() => { void redraft(c.key); }} aria-label={`Put back the drafted ${c.heading}`}
                      data-testid="mou-clause-redraft">Back to the drafted text</button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </section>
      ))}
      {problem !== null ? <p className="s7d-problem" role="alert" data-testid="mou-doc-problem">{problem}</p> : null}

      <div className="s7d-share" data-testid="mou-share-box">
        <h3 className="s7d-small"><b>Shared within the team</b></h3>
        <p className="s7d-small" data-testid="mou-shared-with">{mou.shares.length === 0 ? 'Not shared yet.' : `With ${mou.shares.map((s) => s.name).join(', ')}.`}</p>
        {mou.canWrite ? (
          <>
            {team.length === 0 ? <p className="s7d-small">Nobody else is on the team yet.</p> : team.filter((p) => !sharedWith.has(p.id)).map((p) => (
              <label key={p.id}>
                <input type="checkbox" checked={picked.has(p.id)} data-testid="mou-share-member" data-user={p.id}
                  onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} />
                {p.displayName}
              </label>
            ))}
            <div className="s7d-acts">
              {team.length > 0 ? (
                <button type="button" className="sv-x2-b sv-sm" disabled={picked.size === 0} onClick={() => { void share(); }} data-testid="mou-share">Share for review</button>
              ) : null}
              <button type="button" className="sv-x2-b sv-g sv-sm" onClick={() => { void onRemove(); }} data-testid="mou-delete">Delete the draft</button>
            </div>
            {shared !== null ? <p className="s7d-ok" role="status" data-testid="mou-shared">{shared}</p> : null}
          </>
        ) : null}
      </div>
    </article>
  );
}
