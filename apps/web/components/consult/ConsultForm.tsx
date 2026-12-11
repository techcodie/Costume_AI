'use client';

/**
 * A CONSULT US REQUEST, in the teacher's 2 December look (his file draws no
 * form for it; this is the pc- design until he sends one).
 *
 * The questions are the service's own, from the API; nothing is checked here
 * that the API does not check again — this only says early what the API would
 * say. Sent: the request is kept under the studio, the team is emailed, and a
 * copy goes to the address given (its sending is shown live).
 */
import Link from 'next/link';
import { useState } from 'react';

import type { ConsultQuestion, ConsultServiceDef } from '../../lib/consult';
import { MailState } from '../MailState';

type Answer = string | string[];

function Question({ q, value, onChange }: { q: ConsultQuestion; value: Answer | undefined; onChange: (v: Answer) => void }): React.ReactElement {
  const id = `consult-q-${q.key}`;
  if (q.kind === 'choices') {
    const chosen = Array.isArray(value) ? value : [];
    return (
      <div className="pc-fld" role="group" aria-labelledby={`${id}-label`}>
        <label id={`${id}-label`}>{q.label}{q.required ? '' : ' (optional)'}</label>
        <div className="pc-pills" style={{ flexWrap: 'wrap', gap: 6 }}>
          {(q.choices ?? []).map((c) => {
            const on = chosen.includes(c.key);
            return (
              <button key={c.key} type="button" className={`pc-pill${on ? ' pc-on' : ''}`} aria-pressed={on} data-testid="consult-choice" data-choice={c.key}
                onClick={() => onChange(on ? chosen.filter((k) => k !== c.key) : [...chosen, c.key])}>{c.label}</button>
            );
          })}
        </div>
      </div>
    );
  }
  if (q.kind === 'choice') {
    return (
      <div className="pc-fld">
        <label htmlFor={id}>{q.label}{q.required ? '' : ' (optional)'}</label>
        <select id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} data-testid={id}>
          <option value="">{q.required ? 'Choose…' : 'Not said'}</option>
          {(q.choices ?? []).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
      </div>
    );
  }
  // 0190 · his character rows are drawn by the design wizard only; this form has no table to ask them with.
  if (q.kind === 'rows') return <></>;
  return (
    <div className="pc-fld">
      <label htmlFor={id}>{q.label}{q.required ? '' : ' (optional)'}</label>
      <input id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)}
        type={q.kind === 'whole' ? 'number' : q.kind === 'day' ? 'date' : 'text'}
        {...(q.kind === 'whole' ? { min: q.min, max: q.max, step: 1, inputMode: 'numeric' as const } : {})}
        placeholder={q.hint ?? ''} data-testid={id} />
    </div>
  );
}

export function ConsultForm({ def, label, caption, kinds, me }: {
  def: ConsultServiceDef; label: string; caption: string;
  kinds: { key: string; label: string }[];
  me: { name: string; email: string };
}): React.ReactElement {
  const [f, setF] = useState({ productionName: '', contentType: '', startOn: '', budget: '', message: '', contactName: me.name, contactEmail: me.email, contactPhone: '', updatesVia: 'Email' });
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ id: string; confirmationMailId: string } | null>(null);
  const set = (k: keyof typeof f, v: string): void => setF((x) => ({ ...x, [k]: v }));

  if (sent !== null) {
    return (
      <div className="pc-root pc-own" data-testid="consult-sent" data-request={sent.id}>
        <div className="pc-wrap">
          <div className="pc-card">
            <div className="pc-lab">{label}</div>
            <h2 style={{ fontSize: 30, margin: '6px 0' }}>Sent to the team</h2>
            <p>The team reads every request and replies to <b>{f.contactEmail.trim()}</b>. A copy of what you sent is on its way there: <MailState mailId={sent.confirmationMailId} /></p>
            <div className="pc-row" style={{ marginTop: 12 }}>
              <Link className="pc-btn pc-a" href="/consult" data-testid="consult-back">See your requests</Link>
              <button type="button" className="pc-ghost pc-btn" onClick={() => { setSent(null); setAnswers({}); setF((x) => ({ ...x, message: '' })); }}>Send another</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (f.message.trim() === '') { setProblem('Write what you would like the team to know.'); return; }
    for (const q of def.questions) {
      const v = answers[q.key];
      const blank = v === undefined || (typeof v === 'string' ? v.trim() === '' : v.length === 0);
      if (q.required && blank) { setProblem(`Answer “${q.label}”.`); return; }
    }
    if (f.contactName.trim() === '' || f.contactEmail.trim() === '') { setProblem('Give the name and email to reply to.'); return; }
    setProblem(null);
    setBusy(true);
    const details: Record<string, unknown> = {};
    for (const q of def.questions) {
      const v = answers[q.key];
      if (v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0)) continue;
      details[q.key] = q.kind === 'whole' && typeof v === 'string' ? Number(v) : v;
    }
    const body = {
      service: def.key, message: f.message, details, contactName: f.contactName, contactEmail: f.contactEmail,
      contactPhone: f.contactPhone === '' ? null : f.contactPhone, page: `/consult/${def.key}`, updatesVia: f.updatesVia,
      ...(def.asks.production ? { productionName: f.productionName } : {}),
      ...(def.asks.contentType ? { contentType: f.contentType } : {}),
      ...(def.asks.startOn ? { startOn: f.startOn } : {}),
      ...(def.asks.budget ? { budget: f.budget } : {}),
    };
    const r = await fetch('/api/consult/requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const answer = r === null ? null : await r.json().catch(() => null) as { id?: string; confirmationMailId?: string; error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok || answer?.id === undefined || answer.confirmationMailId === undefined) {
      setProblem(answer?.error ?? 'The request could not be sent. Nothing was kept — try again.');
      return;
    }
    setSent({ id: answer.id, confirmationMailId: answer.confirmationMailId });
  };

  return (
    <div className="pc-root pc-own" data-testid="consult-form-page" data-service={def.key}>
      <div className="pc-wrap">
        <div className="pc-row" style={{ marginBottom: 12 }}>
          <Link className="pc-btn pc-a" href="/consult" data-testid="consult-all">← Consult us</Link>
        </div>
        <div className="pc-card">
          <span className="pc-tg pc-pu">{caption}</span>
          <h1 style={{ fontSize: 36, margin: '8px 0 4px' }}>{label}</h1>
          <p className="pc-mut" style={{ margin: '0 0 16px' }}>{def.about}</p>
          <form noValidate onSubmit={(e) => { void submit(e); }} data-testid="consult-form">
            {def.asks.production || def.asks.contentType ? (
              <div className="pc-f2">
                {def.asks.production ? (
                  <div className="pc-fld"><label htmlFor="consult-production">Production (optional)</label>
                    <input id="consult-production" value={f.productionName} onChange={(e) => set('productionName', e.target.value)} placeholder="e.g. The Long Winter" data-testid="consult-production" /></div>
                ) : null}
                {def.asks.contentType ? (
                  <div className="pc-fld"><label htmlFor="consult-kind">Kind of work (optional)</label>
                    <select id="consult-kind" value={f.contentType} onChange={(e) => set('contentType', e.target.value)} data-testid="consult-kind">
                      <option value="">—</option>
                      {kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                    </select></div>
                ) : null}
              </div>
            ) : null}
            {def.asks.startOn || def.asks.budget ? (
              <div className="pc-f2">
                {def.asks.startOn ? (
                  <div className="pc-fld"><label htmlFor="consult-start">Starts (optional)</label>
                    <input id="consult-start" type="date" value={f.startOn} onChange={(e) => set('startOn', e.target.value)} data-testid="consult-start" /></div>
                ) : null}
                {def.asks.budget ? (
                  <div className="pc-fld"><label htmlFor="consult-budget">Rough budget (optional)</label>
                    <input id="consult-budget" value={f.budget} onChange={(e) => set('budget', e.target.value)} placeholder="e.g. ₹25–30 lakh" data-testid="consult-budget" /></div>
                ) : null}
              </div>
            ) : null}
            {def.questions.length === 0 ? null : (
              <div className="pc-f2">
                {def.questions.map((q) => <Question key={q.key} q={q} value={answers[q.key]} onChange={(v) => setAnswers((a) => ({ ...a, [q.key]: v }))} />)}
              </div>
            )}
            <div className="pc-fld"><label htmlFor="consult-message">What should the team know?</label>
              <textarea id="consult-message" rows={5} value={f.message} onChange={(e) => set('message', e.target.value)} data-testid="consult-message" /></div>
            <div className="pc-lab" style={{ margin: '6px 0 8px' }}>Reply to</div>
            <div className="pc-f2">
              <div className="pc-fld"><label htmlFor="consult-name">Name</label>
                <input id="consult-name" value={f.contactName} onChange={(e) => set('contactName', e.target.value)} data-testid="consult-name" /></div>
              <div className="pc-fld"><label htmlFor="consult-email">Email</label>
                <input id="consult-email" type="email" value={f.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} data-testid="consult-email" /></div>
            </div>
            <div className="pc-f2">
              <div className="pc-fld"><label htmlFor="consult-phone">Phone (optional)</label>
                <input id="consult-phone" type="tel" value={f.contactPhone} onChange={(e) => set('contactPhone', e.target.value)} placeholder="+91 …" data-testid="consult-phone" /></div>
              {/* 0168 · sir's "Updates via": how the team tells you each step. WhatsApp and SMS need the phone above. */}
              <div className="pc-fld"><label htmlFor="consult-updates">Send me updates by</label>
                <select id="consult-updates" value={f.updatesVia} onChange={(e) => set('updatesVia', e.target.value)} data-testid="consult-updates">
                  {['Email', 'WhatsApp + Email', 'Email + SMS', 'WhatsApp + Email + SMS'].map((o) => <option key={o} value={o}>{o}</option>)}
                </select></div>
            </div>
            {f.updatesVia === 'Email' ? null : <p className="pc-mut" style={{ fontSize: 12 }} data-testid="consult-updates-note">Email always goes. WhatsApp and SMS start once the team connects them.</p>}
            {problem === null ? null : <p className="pc-mut" role="alert" style={{ color: 'var(--pc-acc2, inherit)' }} data-testid="consult-problem">{problem}</p>}
            <button type="submit" className="pc-pri pc-btn" disabled={busy} data-testid="consult-send">{busy ? 'Sending…' : 'Send to the team'}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
