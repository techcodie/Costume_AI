'use client';

/**
 * SIR'S 7 DECEMBER LEADS — "every enquiry and opportunity on one board, from first contact to a signed job" (0185).
 *
 * His drawing: four columns, New · Contacted · Quoted · Won, cards that say "Feature film · <client>" with a value
 * in ₹, and "WON THIS MONTH ₹…". Here every figure is the API's (GET /api/pipeline), summed from the stored rows: a
 * column's total, its count, and the month's. A lead nobody has priced says "No value yet" and is counted, never
 * shown as ₹0.
 *
 * A card moves by its lead's id — dragged onto a column, or with its Back and Next buttons, which a keyboard reaches
 * (drag and drop alone is not something everyone can do). A lead that goes nowhere is marked lost and sits under the
 * board, where it can be reopened. Motion is a lift on transform only, and none under reduced motion.
 */
/* Sir's 7 December Leads, Wish list and MOU: his My Library frame, and what his file draws for them. Loaded with these. */
import '../../app/studio-s7-deals.css';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { LEAD_STAGES, STAGE_LABEL, moneyLine, neighbours, paiseOf, plural, typedOf, type LeadStage, type Money } from '../../lib/deals';
import { people, rupees } from '../../lib/people';
import { StudioIcon } from '../studio/StudioIcon';

export interface Lead {
  id: string; title: string; client: string; valueMinor: number | null; currency: string | null; stage: LeadStage; stageChangedAt: string;
  note: string | null; contactName: string | null; contactPhone: string | null; contactEmail: string | null; createdAt: string; createdBy: string;
}
interface Column { key: LeadStage; label: string; count: number; totals: Money[]; unvalued: number; leads: Lead[] }
interface Board { columns: Column[]; lost: Column; wonThisMonth: { month: string; count: number; totals: Money[]; unvalued: number }; canWrite: boolean }

/** The form's fields as typed. Empty is "not given". */
interface Draft { title: string; client: string; value: string; contactName: string; contactPhone: string; contactEmail: string; note: string }
const EMPTY: Draft = { title: '', client: '', value: '', contactName: '', contactPhone: '', contactEmail: '', note: '' };
const draftOf = (l: Lead): Draft => ({
  title: l.title, client: l.client, value: typedOf(l.valueMinor), contactName: l.contactName ?? '', contactPhone: l.contactPhone ?? '',
  contactEmail: l.contactEmail ?? '', note: l.note ?? '',
});

const dateOf = (iso: string): string => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function LeadsBoard(): React.ReactElement {
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [form, setForm] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [over, setOver] = useState<LeadStage | null>(null);
  const dragging = useRef<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    const r = await people<Board>('GET', '/api/pipeline');
    if (r.ok) { setBoard(r.value); setFailed(null); } else setFailed(r.error);
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** Every write answers with the whole board, re-read by the API. */
  const write = async (method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: Record<string, unknown>): Promise<boolean> => {
    const r = await people<{ board: Board }>(method, path, body);
    if (!r.ok) { setProblem(r.error); return false; }
    setProblem(null);
    setBoard(r.value.board);
    return true;
  };
  const move = async (id: string, stage: LeadStage): Promise<void> => {
    await write('PATCH', `/api/pipeline/leads/${encodeURIComponent(id)}`, { stage });
  };

  const all = board === null ? [] : [...board.columns, board.lost].flatMap((c) => c.leads);
  const canWrite = board?.canWrite === true;
  const month = board?.wonThisMonth;

  return (
    <div className="sv-abp sv-sup sv-lbp sv-x2 sv-own s7d-page" data-testid="leads-page" data-hydrated={board === null ? 'false' : 'true'}>
      <div className="sv-sp-head">
        <span className="sv-sp-logo s7d-logo-leads"><StudioIcon n="tag" s={26} sw={1.6} /></span>
        <h1 className="sv-sp-title">Leads</h1>
        <span className="s7d-sp" />
        {canWrite ? (
          <button type="button" className="sv-x2-b sv-gold" onClick={() => setForm({ id: null, draft: EMPTY })} data-testid="leads-new">
            <StudioIcon n="plus" s={13} sw={2.4} /> New lead
          </button>
        ) : null}
        <Link className="sv-x sv-sp-x" href="/gigs">✕ Close</Link>
      </div>
      <div className="sv-x2-pg">
        <div className="sv-x2-hd">
          <div>
            {/* The head line above is the page's one h1 and its one name; this block keeps the group and the sentence (named once, the client, 20 December). */}
            <small>Freelance gigs</small>
            <p>Every enquiry and opportunity on one board, from first contact to a signed job.</p>
          </div>
          <div className="s7d-won" data-testid="leads-won-month" data-count={month?.count ?? ''}>
            <small>Won this month{month === undefined || month.month === '' ? '' : ` · ${month.month}`}</small>
            <b data-testid="leads-won-total">{month === undefined ? '…' : moneyLine(month.totals) ?? (month.count === 0 ? 'Nothing won yet' : 'No value yet')}</b>
            {month === undefined ? null : (
              <span>{plural(month.count, 'lead', 'leads')}{month.unvalued > 0 && month.totals.length > 0 ? ` · ${month.unvalued} with no value yet` : ''}</span>
            )}
          </div>
        </div>

        {failed !== null ? <div className="sv-x2-empty" role="alert" data-testid="leads-failed"><b>The board could not be read</b><p>{failed}</p></div> : null}
        {problem !== null && form === null ? <p className="s7d-problem" role="alert" data-testid="leads-problem">{problem}</p> : null}
        {board === null && failed === null ? <p className="sv-x2-mut" aria-busy="true">Reading your board…</p> : null}

        {board !== null ? (
          <>
            {all.length === 0 ? (
              <div className="s7d-note" data-testid="leads-empty">
                No leads yet. When a production house asks for a quote, add it as a new lead and move it along as the work progresses.
              </div>
            ) : null}
            <div className="s7d-cols" data-testid="leads-board">
              {board.columns.map((c) => (
                <section
                  key={c.key}
                  className={`s7d-col${over === c.key ? ' s7d-over' : ''}`}
                  data-testid="leads-col"
                  data-stage={c.key}
                  aria-label={`${c.label}: ${plural(c.count, 'lead', 'leads')}`}
                  onDragOver={(e) => { if (canWrite && dragging.current !== null) { e.preventDefault(); setOver(c.key); } }}
                  onDragLeave={() => setOver((o) => (o === c.key ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setOver(null);
                    const id = e.dataTransfer.getData('text/plain') || dragging.current;
                    dragging.current = null;
                    const lead = all.find((l) => l.id === id);
                    if (lead !== undefined && lead.stage !== c.key) void move(lead.id, c.key);
                  }}
                >
                  <header className="s7d-colh">
                    <b>{c.label}</b>
                    <em data-testid="leads-col-count">{c.count}</em>
                    <span className="s7d-colt" data-testid="leads-col-total">{moneyLine(c.totals) ?? (c.count === 0 ? '—' : 'No value yet')}</span>
                    {c.unvalued > 0 && c.totals.length > 0 ? <small data-testid="leads-col-unvalued">+ {c.unvalued} with no value yet</small> : null}
                  </header>
                  {c.leads.map((l) => <LeadCard key={l.id} lead={l} canWrite={canWrite} onMove={move} onEdit={() => setForm({ id: l.id, draft: draftOf(l) })}
                    onDragStart={(id) => { dragging.current = id; }} onDragEnd={() => { dragging.current = null; setOver(null); }} />)}
                </section>
              ))}
            </div>

            {board.lost.count > 0 ? (
              <details className="s7d-lost" data-testid="leads-lost">
                <summary>Lost · <span data-testid="leads-lost-count">{board.lost.count}</span></summary>
                {board.lost.leads.map((l) => (
                  <div key={l.id} className="s7d-lostrow" data-testid="lead-card" data-lead={l.id} data-stage="lost">
                    <span><b>{l.title}</b> · {l.client}</span>
                    <span className="s7d-mono">{l.valueMinor === null ? 'No value yet' : rupees(l.valueMinor, l.currency)}</span>
                    {canWrite ? (
                      <span className="s7d-acts">
                        <button type="button" className="sv-x2-b sv-g sv-sm" onClick={() => { void move(l.id, 'new'); }} data-testid="lead-reopen">Reopen</button>
                        <button type="button" className="sv-x2-b sv-g sv-sm" onClick={() => { void write('DELETE', `/api/pipeline/leads/${encodeURIComponent(l.id)}`); }}
                          data-testid="lead-remove">Remove</button>
                      </span>
                    ) : null}
                  </div>
                ))}
              </details>
            ) : null}
          </>
        ) : null}

        <p className="sv-x2-mut s7d-foot">
          Looking for the shared board where studios post requirements for freelancers? <Link href="/gigs?tab=leads" data-testid="leads-shared-board">Open the shared Leads board →</Link>
        </p>
      </div>

      {form !== null ? (
        <LeadForm
          draft={form.draft}
          editing={form.id !== null}
          onClose={() => setForm(null)}
          onRemove={form.id === null ? null : async () => {
            if (await write('DELETE', `/api/pipeline/leads/${encodeURIComponent(form.id ?? '')}`)) setForm(null);
          }}
          onSave={async (body) => {
            const ok = form.id === null ? await write('POST', '/api/pipeline/leads', body) : await write('PATCH', `/api/pipeline/leads/${encodeURIComponent(form.id)}`, body);
            if (ok) setForm(null);
            return ok;
          }}
          problem={problem}
        />
      ) : null}
    </div>
  );
}

function LeadCard({ lead, canWrite, onMove, onEdit, onDragStart, onDragEnd }: {
  lead: Lead; canWrite: boolean; onMove: (id: string, stage: LeadStage) => Promise<void>; onEdit: () => void;
  onDragStart: (id: string) => void; onDragEnd: () => void;
}): React.ReactElement {
  const { back, next } = neighbours(lead.stage);
  const name = `${lead.title} · ${lead.client}`;
  return (
    <article
      className="s7d-card"
      data-testid="lead-card"
      data-lead={lead.id}
      data-stage={lead.stage}
      draggable={canWrite}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', lead.id); e.dataTransfer.effectAllowed = 'move'; onDragStart(lead.id); }}
      onDragEnd={onDragEnd}
    >
      <div className="s7d-cardt"><b>{lead.title}</b> · <span>{lead.client}</span></div>
      <div className={lead.valueMinor === null ? 's7d-val s7d-none' : 's7d-val'} data-testid="lead-value">
        {lead.valueMinor === null ? 'No value yet' : rupees(lead.valueMinor, lead.currency)}
      </div>
      {lead.contactName !== null || lead.contactPhone !== null || lead.contactEmail !== null ? (
        <div className="s7d-small">{[lead.contactName, lead.contactPhone, lead.contactEmail].filter((x) => x !== null).join(' · ')}</div>
      ) : null}
      {lead.note !== null ? <div className="s7d-small s7d-notetext">{lead.note}</div> : null}
      <div className="s7d-small s7d-since">In {STAGE_LABEL[lead.stage]} since {dateOf(lead.stageChangedAt)}</div>
      {canWrite ? (
        <div className="s7d-acts">
          {back !== null ? (
            <button type="button" className="sv-x2-b sv-g sv-sm" onClick={() => { void onMove(lead.id, back); }} aria-label={`Move ${name} back to ${STAGE_LABEL[back]}`}
              data-testid="lead-back">← {STAGE_LABEL[back]}</button>
          ) : null}
          {next !== null ? (
            <button type="button" className="sv-x2-b sv-sm" onClick={() => { void onMove(lead.id, next); }} aria-label={`Move ${name} to ${STAGE_LABEL[next]}`}
              data-testid="lead-next">{STAGE_LABEL[next]} →</button>
          ) : null}
          <button type="button" className="sv-x2-b sv-g sv-sm" onClick={onEdit} aria-label={`Edit ${name}`} data-testid="lead-edit">Edit</button>
          <button type="button" className="sv-x2-b sv-g sv-sm" onClick={() => { void onMove(lead.id, 'lost'); }} aria-label={`Mark ${name} lost`}
            data-testid="lead-lost">Lost</button>
        </div>
      ) : null}
    </article>
  );
}

function LeadForm({ draft, editing, onClose, onSave, onRemove, problem }: {
  draft: Draft; editing: boolean; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<boolean>;
  onRemove: (() => Promise<void>) | null; problem: string | null;
}): React.ReactElement {
  const [d, setD] = useState<Draft>(draft);
  const [why, setWhy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof Draft) => ({ value: d[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.currentTarget.value }) });
  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const value = d.value.trim() === '' ? null : paiseOf(d.value);
    if (d.value.trim() !== '' && value === null) { setWhy('Write the value in rupees, as digits: 450000 or 4,50,000.'); return; }
    setWhy(null);
    setBusy(true);
    const blank = (s: string): string | null => (s.trim() === '' ? null : s.trim());
    await onSave({
      title: d.title, client: d.client, valueMinor: value, ...(value === null ? {} : { currency: 'INR' }),
      contactName: blank(d.contactName), contactPhone: blank(d.contactPhone), contactEmail: blank(d.contactEmail), note: blank(d.note),
    });
    setBusy(false);
  };
  return (
    <div className="sv-x2-ov" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="sv-x2-md" role="dialog" aria-modal="true" aria-label={editing ? 'Edit the lead' : 'New lead'} onSubmit={(e) => { void submit(e); }} data-testid="lead-form">
        <header>
          <div><h3>{editing ? 'Edit the lead' : 'New lead'}</h3><p>{editing ? 'Change what you know about it.' : 'A production house asks for a quote: put it on the board.'}</p></div>
          <button type="button" onClick={onClose} aria-label="Close"><StudioIcon n="close" s={14} sw={2.2} /></button>
        </header>
        <div className="sv-x2-mb">
          <label>What the work is<input {...field('title')} required maxLength={120} placeholder="Feature film · period costumes" data-testid="lead-form-title" /></label>
          <label>Client<input {...field('client')} required maxLength={120} placeholder="The production house" data-testid="lead-form-client" /></label>
          <label>Value in ₹ (leave empty until there is a figure)<input {...field('value')} inputMode="decimal" placeholder="450000" data-testid="lead-form-value" /></label>
          <label>Contact person<input {...field('contactName')} maxLength={120} data-testid="lead-form-contact" /></label>
          <label>Phone<input {...field('contactPhone')} maxLength={30} inputMode="tel" placeholder="+91 98765 43210" data-testid="lead-form-phone" /></label>
          <label>Email<input {...field('contactEmail')} type="email" maxLength={254} data-testid="lead-form-email" /></label>
          <label>Note<textarea {...field('note')} rows={3} maxLength={2000} data-testid="lead-form-note" /></label>
          {why !== null || problem !== null ? <p className="s7d-problem" role="alert" data-testid="lead-form-problem">{why ?? problem}</p> : null}
        </div>
        <footer>
          {onRemove !== null ? <button type="button" className="sv-x2-b sv-g" onClick={() => { void onRemove(); }} data-testid="lead-form-remove">Remove</button> : null}
          <button type="button" className="sv-x2-b sv-g" onClick={onClose}>Cancel</button>
          <button type="submit" className="sv-x2-b" disabled={busy} data-testid="lead-form-save">{editing ? 'Save' : 'Add to New'}</button>
        </footer>
      </form>
    </div>
  );
}
