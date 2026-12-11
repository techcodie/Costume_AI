'use client';

/**
 * SIR'S 10 DECEMBER "IMPLEMENT AI SERVICES": six dossiers. Add one or more to the project, read how each works,
 * open the live tool where this app has one, then "Request implementation (N)".
 *
 * His words and his six. Changed from his file, and why:
 *   - "Try it live" opens the real page of this app; a dossier with no live tool here shows its walkthrough only;
 *   - the request is a Consult us request (the API keeps the chosen six in its answers), not a local list.
 */
import Link from 'next/link';
import { useState } from 'react';

import { AI_DOSSIERS, choicesOf, type ConsultServiceDef } from '../../lib/consult';
import { Confidential } from './DesignWizard';

export function AiServices({ def, me }: { def: ConsultServiceDef; me: { name: string; email: string } }): React.ReactElement {
  // Only the dossiers the API offers: the stored keys are its list, never a second copy here.
  const offered = new Set(choicesOf(def, 'implement').map((c) => c.key));
  const dossiers = AI_DOSSIERS.filter((d) => offered.has(d.key));
  const [added, setAdded] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [who, setWho] = useState(me);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  const toggle = (key: string): void => setAdded((a) => (a.includes(key) ? a.filter((k) => k !== key) : [...a, key]));
  const shown = dossiers.find((d) => d.key === open);

  const request = async (): Promise<void> => {
    if (added.length === 0) { setProblem('Select at least one service'); return; }
    if (who.name.trim() === '' || who.email.trim() === '') { setProblem('Add your name and an email so we can reply.'); return; }
    setProblem(null);
    setBusy(true);
    const r = await fetch('/api/consult/requests', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ service: def.key, details: { implement: added }, contactName: who.name, contactEmail: who.email, page: '/consult/ai' }),
    }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { id?: string; error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok || body?.id === undefined) { setProblem(body?.error ?? 'The request could not be sent. Nothing was kept — try again.'); return; }
    setSent(body.id);
  };

  return (
    <div className="cu-root cu-svc" data-testid="consult-ai">
      <div className="cu-w cu-f">
        <Link className="cu-back" href="/consult">← Consult us</Link>
        <div className="cu-top"><div><small>Consult us · {def.caption}</small><h1>{def.label}</h1><p>{def.about}</p></div></div>
        <Confidential />

        <div className="cu-st6">
          {dossiers.map((d) => {
            const on = added.includes(d.key);
            return (
              <article key={d.key} className={`cu-dc${on ? ' on' : ''}`} data-testid="consult-dossier" data-service={d.key} data-added={on ? 'true' : 'false'}>
                <header><span>{d.cat}</span><span>{d.no}</span></header>
                <h4>{d.name}</h4>
                <dl>
                  <dt>Does</dt><dd>{d.does}</dd>
                  <dt>Best for</dt><dd>{d.best}</dd>
                  <dt>You get</dt><dd>{d.get}</dd>
                  <dt>Setup</dt><dd>{d.setup}</dd>
                  <dt>Works with</dt><dd>{d.works}</dd>
                </dl>
                <div className="cu-tg">{d.chips.map((c) => <span key={c}>{c}</span>)}</div>
                <footer>
                  <button type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => toggle(d.key)} data-testid="consult-dossier-add">
                    {on ? 'Added' : 'Add to project'}
                  </button>
                  <button type="button" aria-expanded={open === d.key} onClick={() => setOpen(open === d.key ? null : d.key)} data-testid="consult-dossier-how">How it works</button>
                  {d.live === null ? null : <Link href={d.live} data-testid="consult-dossier-live">Try it live</Link>}
                </footer>
              </article>
            );
          })}
        </div>

        {shown === undefined ? null : (
          <section className="cu-sc cu-dd" data-testid="consult-dossier-steps" data-service={shown.key}>
            <header><i>{shown.no.slice(-1)}</i><div><h3>{shown.name}: how it works</h3>
              <p>{shown.live === null ? 'Walkthrough. This one is set up for your project after the call; there is no live page for it in the app yet.' : 'Four steps. Try it live to see the page in the app.'}</p></div></header>
            <ol>{shown.steps.map(([b, s], i) => <li key={b}><b>{i + 1}. {b}</b><small>{s}</small></li>)}</ol>
          </section>
        )}

        <div className="cu-req" data-testid="consult-ai-request">
          <div className="cu-g2" style={{ flex: '1 1 320px' }}>
            <label><small>Reply to: name</small><input value={who.name} onChange={(e) => setWho((x) => ({ ...x, name: e.target.value }))} autoComplete="name" data-testid="consult-ai-name" /></label>
            <label><small>Reply to: email</small><input type="email" value={who.email} onChange={(e) => setWho((x) => ({ ...x, email: e.target.value }))} autoComplete="email" data-testid="consult-ai-email" /></label>
          </div>
          <button type="button" className="cu-pri" disabled={busy || sent !== null || added.length === 0} onClick={() => { void request(); }} data-testid="consult-ai-send">
            {added.length === 0 ? 'Select at least one service' : `Request implementation (${added.length})`}
          </button>
        </div>
        {problem === null ? null : <p className="cu-er" role="alert" data-testid="consult-ai-problem">{problem}</p>}
        {sent === null ? null : (
          <div className="cu-ok" role="status" data-testid="consult-ai-sent" data-request={sent}>
            <i aria-hidden="true">✓</i>
            <div><b>Implementation request sent</b><p>The admin team reads it and replies to {who.email.trim()}. You can follow it under <Link href="/consult">Consult us</Link>.</p></div>
          </div>
        )}
      </div>
    </div>
  );
}
