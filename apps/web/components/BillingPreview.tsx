'use client';

/**
 * BILLING'S PREVIEW PARTS (preview36 layer 26): bills kept from paper, and
 * bank statements, both kept in this browser (`lib/billing-preview.ts`).
 *
 * A PAPER BILL IS NOT A PURCHASE BILL. Purchase bills are what productions
 * record on their budget, and the totals are computed from those. A paper bill
 * is the picture or PDF of one, with what is on it and what it is for, and it
 * never adds itself to a total: its card says to record it on the tagged
 * production's budget, and opens that budget.
 *
 * A bank statement keeps the bank, the account's last four digits (never the
 * full number), the period and the file.
 */
import { useEffect, useRef, useState } from 'react';

import {
  BILL_CATEGORIES, BILLING_COLLECTIONS, PAY_MODES, previewKind, type BankStatement, type KeptFile, type PaperBill,
} from '../lib/billing-preview';
import { deleteFile, newId, orgKey, putFile, readFile } from '../lib/preview-store';
import { rupees } from '../lib/project-preview';
import { usePreviewDoc } from '../lib/use-preview-doc';
import { PreviewNote } from './Preview';
import { SwitchAndOpen } from './ProjectBannerDetails';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
interface Refs { hasScript: boolean; scenes: { key: string; label: string }[]; characters: { id: string; name: string }[] }

/** A file kept in this browser: an image or a PDF shown in place, anything else named. */
export function KeptFileView({ file, title }: { file: KeptFile; title: string }): React.ReactElement {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const kind = previewKind(file.fileType);
  useEffect(() => {
    if (kind === 'none') return undefined;
    let made: string | null = null;
    let live = true;
    void readFile(file.fileId).then((blob) => {
      if (!live) return;
      if (blob === null) { setMissing(true); return; }
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => { live = false; if (made !== null) URL.revokeObjectURL(made); };
  }, [file.fileId, kind]);
  if (kind === 'none') return <p className="bpv__file" data-testid="kept-file-named">{file.fileName}: no preview for this kind of file.</p>;
  if (missing) return <p className="bpv__file" data-testid="kept-file-missing">{file.fileName} is not kept in this browser any more.</p>;
  if (url === null) return <p className="bpv__file" aria-live="polite">Reading the file…</p>;
  return kind === 'image'
    ? <img className="bpv__preview" src={url} alt={title} data-testid="kept-file-image" />
    : <iframe className="bpv__preview bpv__preview--pdf" src={url} title={title} data-testid="kept-file-pdf" />;
}

/** One production's scenes and characters, fetched once per production and kept for the page. */
function useRefs(projectIds: string[]): Map<string, Refs | 'unread'> {
  const [refs, setRefs] = useState<Map<string, Refs | 'unread'>>(new Map());
  /* Which productions have been asked for, so each is fetched once however often the list re-renders. */
  const asked = useRef(new Set<string>());
  const wanted = [...new Set(projectIds.filter((id) => id !== ''))].sort().join(',');
  useEffect(() => {
    for (const id of wanted === '' ? [] : wanted.split(',')) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      void fetch(`/api/project-refs/${id}`).then(async (r) => {
        const body = r.ok ? ((await r.json()) as Refs) : null;
        setRefs((m) => new Map(m).set(id, body ?? 'unread'));
      }, () => { setRefs((m) => new Map(m).set(id, 'unread')); });
    }
  }, [wanted]);
  return refs;
}

const EMPTY_BILL = (): Omit<PaperBill, 'id' | 'addedAt' | keyof KeptFile> => ({
  kind: 'purchase', party: '', reference: '', date: '', amount: '', category: BILL_CATEGORIES[0], payMode: PAY_MODES[0], paidBy: '', note: '',
  projectId: '', sceneKey: '', characterId: '',
});

export function PaperBills({ orgId, productions, current }: {
  orgId: string;
  productions: { id: string; title: string }[];
  /** The production the session is in: its budget opens without switching. */
  current: string;
}): React.ReactElement {
  const { state, value: bills, save } = usePreviewDoc<PaperBill[]>(orgKey(orgId, BILLING_COLLECTIONS.paper), []);
  const [form, setForm] = useState(EMPTY_BILL);
  const [file, setFile] = useState<KeptFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const refs = useRefs([form.projectId, ...bills.map((b) => b.projectId)]);
  const formRefs = form.projectId === '' ? undefined : refs.get(form.projectId);
  const titleOf = (id: string): string => productions.find((p) => p.id === id)?.title ?? 'A production no longer here';
  const ready = state === 'ready';

  return (
    <div className="bpv" data-testid="paper-bills">
      <PreviewNote state={state} what="Paper bills" />
      <p className="know__hint">
        Keep the picture or PDF of a bill with what is on it and what it is for. It does not count toward a total:
        record it on the production&rsquo;s budget, where purchase bills are kept.
      </p>
      <div className="bpv__form" data-testid="paper-form">
        <fieldset className="bpv__kind">
          <legend>This bill was</legend>
          <label><input type="radio" name="paper-kind" checked={form.kind === 'purchase'} onChange={() => setForm({ ...form, kind: 'purchase' })} /> received (a purchase)</label>
          <label><input type="radio" name="paper-kind" checked={form.kind === 'sales'} onChange={() => setForm({ ...form, kind: 'sales' })} data-testid="paper-kind-sales" /> issued (a sale)</label>
        </fieldset>
        <label className="button button--ghost button--sm bpv__pick">
          {file === null ? 'Choose the bill: an image or a PDF' : `Bill: ${file.fileName}`}
          <input
            type="file"
            accept="image/*,application/pdf"
            className="visually-hidden"
            disabled={!ready}
            data-testid="paper-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f === undefined) return;
              if (f.size > MAX_FILE_BYTES) { setProblem('That file is over 20 MB; this browser keeps bills up to 20 MB.'); return; }
              setProblem(null);
              void putFile(f).then((id) => {
                if (id === null) setProblem('This browser could not keep the file.');
                else setFile({ fileId: id, fileName: f.name, fileType: f.type });
              });
            }}
          />
        </label>
        {file === null ? null : <div className="bpv__stage"><KeptFileView file={file} title="The bill being kept" /></div>}
        <div className="bpv__grid">
          <label className="bpv__field"><span>{form.kind === 'sales' ? 'Customer' : 'Vendor'}</span>
            <input className="phx__input" value={form.party} onChange={(e) => setForm({ ...form, party: e.target.value })} data-testid="paper-party" /></label>
          <label className="bpv__field"><span>Bill no. on the document</span>
            <input className="phx__input" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} data-testid="paper-reference" /></label>
          <label className="bpv__field"><span>Date</span>
            <input className="phx__input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} data-testid="paper-date" /></label>
          <label className="bpv__field"><span>Amount (₹)</span>
            <input className="phx__input" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} data-testid="paper-amount" /></label>
          <label className="bpv__field"><span>Category</span>
            <select className="phx__input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} data-testid="paper-category">
              {BILL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select></label>
          <label className="bpv__field"><span>Paid with</span>
            <select className="phx__input" value={form.payMode} onChange={(e) => setForm({ ...form, payMode: e.target.value })} data-testid="paper-pay-mode">
              {PAY_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select></label>
          <label className="bpv__field"><span>Paid by</span>
            <input className="phx__input" value={form.paidBy} onChange={(e) => setForm({ ...form, paidBy: e.target.value })} data-testid="paper-paid-by" /></label>
          <label className="bpv__field bpv__field--wide"><span>Note</span>
            <input className="phx__input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        </div>
        <div className="bpv__grid" role="group" aria-label="Tag it to">
          <label className="bpv__field"><span>Production</span>
            <select className="phx__input" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value, sceneKey: '', characterId: '' })} data-testid="paper-project">
              <option value="">None</option>
              {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select></label>
          <label className="bpv__field"><span>Scene</span>
            <select className="phx__input" value={form.sceneKey} disabled={formRefs === undefined || formRefs === 'unread' || formRefs.scenes.length === 0} onChange={(e) => setForm({ ...form, sceneKey: e.target.value })} data-testid="paper-scene">
              <option value="">{form.projectId === '' ? 'Choose a production first' : formRefs === undefined ? 'Reading…' : formRefs === 'unread' ? 'Could not be read' : formRefs.scenes.length === 0 ? 'No scenes read yet' : 'None'}</option>
              {formRefs === undefined || formRefs === 'unread' ? null : formRefs.scenes.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select></label>
          <label className="bpv__field"><span>Character</span>
            <select className="phx__input" value={form.characterId} disabled={formRefs === undefined || formRefs === 'unread' || formRefs.characters.length === 0} onChange={(e) => setForm({ ...form, characterId: e.target.value })} data-testid="paper-character">
              <option value="">{form.projectId === '' ? 'Choose a production first' : formRefs === undefined ? 'Reading…' : formRefs === 'unread' ? 'Could not be read' : formRefs.characters.length === 0 ? 'No characters yet' : 'None'}</option>
              {formRefs === undefined || formRefs === 'unread' ? null : formRefs.characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
        </div>
        <button
          type="button"
          className="button button--primary button--sm"
          disabled={!ready}
          onClick={() => {
            if (file === null) { setProblem('Choose the bill’s image or PDF.'); return; }
            if (form.party.trim() === '') { setProblem(form.kind === 'sales' ? 'Name the customer.' : 'Name the vendor.'); return; }
            void save([{ ...form, ...file, party: form.party.trim(), id: newId(), addedAt: new Date().toISOString() }, ...bills]);
            setForm(EMPTY_BILL()); setFile(null); setProblem(null);
          }}
          data-testid="paper-save"
        >
          Keep this bill
        </button>
        {problem === null ? null : <p className="prj__note" role="alert" data-testid="paper-problem">{problem}</p>}
      </div>

      {!ready ? null : bills.length === 0 ? <p className="prj__empty" data-testid="paper-empty">No paper bills kept yet.</p> : (
        <ul className="bpv__list">
          {bills.map((b) => {
            const r = b.projectId === '' ? undefined : refs.get(b.projectId);
            const scene = b.sceneKey === '' ? null : r === undefined ? 'Reading…' : r === 'unread' ? 'Scene could not be read'
              : r.scenes.find((s) => s.key === b.sceneKey)?.label ?? 'A scene no longer in the script';
            const character = b.characterId === '' ? null : r === undefined ? 'Reading…' : r === 'unread' ? 'Character could not be read'
              : r.characters.find((c) => c.id === b.characterId)?.name ?? 'A character no longer in the script';
            const amount = rupees(b.amount);
            return (
              <li key={b.id} className="bpv__card" data-testid="paper-bill" data-bill={b.id} data-kind={b.kind}>
                <div className="bpv__thumb"><KeptFileView file={b} title={`Bill from ${b.party}`} /></div>
                <div className="bpv__body">
                  <b>{b.party}</b>
                  <small>
                    {b.kind === 'sales' ? 'Issued' : 'Received'}
                    {b.reference === '' ? '' : ` · No. ${b.reference}`}
                    {b.date === '' ? '' : ` · ${b.date}`}
                  </small>
                  <span className="bpv__amount">{amount ?? 'No amount entered'}</span>
                  <small>{b.category} · {b.payMode}{b.paidBy === '' ? '' : ` · paid by ${b.paidBy}`}</small>
                  {b.projectId === '' ? <small>Not tagged to a production</small> : (
                    <small data-testid="paper-tags">{[titleOf(b.projectId), scene, character].filter((x): x is string => x !== null).join(' · ')}</small>
                  )}
                  {b.note === '' ? null : <small>{b.note}</small>}
                  <div className="know__acts">
                    {b.kind === 'purchase' && b.projectId !== '' && productions.some((p) => p.id === b.projectId) ? (
                      <SwitchAndOpen projectId={b.projectId} current={b.projectId === current} href="/budget" label="Record it on the budget" testid="paper-record" />
                    ) : null}
                    <button type="button" className="button button--ghost button--sm" onClick={() => { void deleteFile(b.fileId); void save(bills.filter((x) => x.id !== b.id)); }} data-testid="paper-remove">
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const EMPTY_STATEMENT = { bank: '', last4: '', from: '', to: '' };

export function BankStatements({ orgId }: { orgId: string }): React.ReactElement {
  const { state, value: statements, save } = usePreviewDoc<BankStatement[]>(orgKey(orgId, BILLING_COLLECTIONS.statements), []);
  const [form, setForm] = useState(EMPTY_STATEMENT);
  const [file, setFile] = useState<KeptFile | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = state === 'ready';
  return (
    <div className="bpv" data-testid="bank-statements">
      <PreviewNote state={state} what="Bank statements" />
      <div className="bpv__form" data-testid="statement-form">
        <div className="bpv__grid">
          <label className="bpv__field"><span>Bank</span>
            <input className="phx__input" placeholder="e.g. a bank's name" value={form.bank} onChange={(e) => setForm({ ...form, bank: e.target.value })} data-testid="statement-bank" /></label>
          <label className="bpv__field"><span>Account, last four digits</span>
            <input className="phx__input" inputMode="numeric" maxLength={4} value={form.last4} onChange={(e) => setForm({ ...form, last4: e.target.value.replace(/\D/g, '').slice(0, 4) })} data-testid="statement-last4" /></label>
          <label className="bpv__field"><span>From</span>
            <input className="phx__input" type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} data-testid="statement-from" /></label>
          <label className="bpv__field"><span>To</span>
            <input className="phx__input" type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} data-testid="statement-to" /></label>
        </div>
        <label className="button button--ghost button--sm bpv__pick">
          {file === null ? 'Choose the statement: a PDF, an image or a CSV' : `Statement: ${file.fileName}`}
          <input
            type="file"
            accept="image/*,application/pdf,.csv,text/csv"
            className="visually-hidden"
            disabled={!ready}
            data-testid="statement-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f === undefined) return;
              if (f.size > MAX_FILE_BYTES) { setProblem('That file is over 20 MB; this browser keeps statements up to 20 MB.'); return; }
              setProblem(null);
              void putFile(f).then((id) => {
                if (id === null) setProblem('This browser could not keep the file.');
                else setFile({ fileId: id, fileName: f.name, fileType: f.type });
              });
            }}
          />
        </label>
        <button
          type="button"
          className="button button--primary button--sm"
          disabled={!ready}
          onClick={() => {
            if (form.bank.trim() === '') { setProblem('Name the bank.'); return; }
            if (form.last4.length !== 4) { setProblem('Give the account’s last four digits.'); return; }
            if (file === null) { setProblem('Choose the statement’s file.'); return; }
            if (form.from !== '' && form.to !== '' && form.to < form.from) { setProblem('The period ends before it starts.'); return; }
            void save([{ ...form, ...file, bank: form.bank.trim(), id: newId(), addedAt: new Date().toISOString() }, ...statements]);
            setForm(EMPTY_STATEMENT); setFile(null); setProblem(null);
          }}
          data-testid="statement-save"
        >
          Keep this statement
        </button>
        {problem === null ? null : <p className="prj__note" role="alert" data-testid="statement-problem">{problem}</p>}
      </div>
      {!ready ? null : statements.length === 0 ? <p className="prj__empty" data-testid="statements-empty">No bank statements kept yet.</p> : (
        <ul className="bpv__list">
          {statements.map((s) => (
            <li key={s.id} className="bpv__card bpv__card--wide" data-testid="statement" data-statement={s.id}>
              <div className="bpv__body">
                <b>{s.bank} · ••••{s.last4}</b>
                <small>{s.from === '' && s.to === '' ? 'No period entered' : `${s.from === '' ? '…' : s.from} to ${s.to === '' ? '…' : s.to}`} · {s.fileName}</small>
                <div className="know__acts">
                  <button type="button" className="button button--ghost button--sm" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)} data-testid="statement-view">
                    {open === s.id ? 'Hide the statement' : 'View the statement'}
                  </button>
                  <button type="button" className="button button--ghost button--sm" onClick={() => { void deleteFile(s.fileId); void save(statements.filter((x) => x.id !== s.id)); }} data-testid="statement-remove">
                    Remove
                  </button>
                </div>
                {open === s.id ? <div className="bpv__stage"><KeptFileView file={s} title={`Statement from ${s.bank}`} /></div> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

