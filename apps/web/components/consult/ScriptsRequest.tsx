'use client';

/**
 * SIR'S 10 DECEMBER "PREPARE MULTIPLE SCRIPTS": name it, then six stages — Premise, Characters, World and look,
 * Scene beats, Tone and notes — each with the questions it asks, and "Ask us to create scripts for your ideation".
 *
 * His words and order. Changed from his file, and why:
 *   - the request is kept by the API (a Consult us request for scripts); the stages are its answers;
 *   - "Save draft" keeps the draft on this device only, and says so;
 *   - "Dictate" appears only where the browser can listen (his uses the browser's speech recognition too);
 *   - his eight-page demo report is not copied: it is a sample of script material, and none is kept in the app.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { RESEARCH_STEPS, SCRIPT_STAGES, choicesOf, type ConsultServiceDef, type ScriptStageKey } from '../../lib/consult';
import { Confidential } from './DesignWizard';

const DRAFT_KEY = 'costumeai.consult.scripts.draft';
/** His "ready": a name of two characters, a stage of fifteen. */
const ready = (k: ScriptStageKey, v: string): boolean => v.trim().length >= (k === 'name' ? 2 : 15);

interface Listener {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; start: () => void; stop: () => void;
}
type ListenerClass = new () => Listener;

export function ScriptsRequest({ def, me }: { def: ConsultServiceDef; me: { name: string; email: string } }): React.ReactElement {
  const [text, setText] = useState<Record<ScriptStageKey, string>>({ name: '', idea: '', chars: '', world: '', beats: '', tone: '' });
  const [at, setAt] = useState<ScriptStageKey>('name');
  const [ideas, setIdeas] = useState('20');
  const [genreMix, setGenreMix] = useState('Mixed genres');
  const [deliverAs, setDeliverAs] = useState('Documents');
  const [who, setWho] = useState(me);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [canListen, setCanListen] = useState(false);
  const [listening, setListening] = useState(false);
  const listener = useRef<Listener | null>(null);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: ListenerClass; webkitSpeechRecognition?: ListenerClass };
    setCanListen((w.SpeechRecognition ?? w.webkitSpeechRecognition) !== undefined);
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw !== null) {
        const d = JSON.parse(raw) as Partial<Record<ScriptStageKey, unknown>>;
        setText((t) => {
          const next = { ...t };
          for (const s of SCRIPT_STAGES) { const v = d[s.key]; if (typeof v === 'string') next[s.key] = v; }
          return next;
        });
      }
    } catch { /* an unreadable draft is no draft */ }
    return () => listener.current?.stop();
  }, []);

  const stage = SCRIPT_STAGES.find((s) => s.key === at) ?? SCRIPT_STAGES[0];
  const done = SCRIPT_STAGES.filter((s) => ready(s.key, text[s.key]));
  const next = SCRIPT_STAGES.find((s) => !ready(s.key, text[s.key]));

  const dictate = (): void => {
    if (listening) { listener.current?.stop(); return; }
    const w = window as unknown as { SpeechRecognition?: ListenerClass; webkitSpeechRecognition?: ListenerClass };
    const Make = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (Make === undefined) return;
    const rec = new Make();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.continuous = true;
    const key = at;
    rec.onresult = (e) => {
      let heard = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) heard += e.results[i]?.[0]?.transcript ?? '';
      if (heard.trim() !== '') setText((t) => ({ ...t, [key]: `${t[key]}${t[key] === '' ? '' : ' '}${heard.trim()}` }));
    };
    rec.onend = () => setListening(false);
    listener.current = rec;
    rec.start();
    setListening(true);
  };

  const save = (): void => {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(text));
    setSaid('Draft saved on this device.');
  };

  const send = async (): Promise<void> => {
    if (!ready('name', text.name)) { setAt('name'); setProblem('Name your script first'); return; }
    if (who.name.trim() === '' || who.email.trim() === '') { setProblem('Add your name and an email so we can reply.'); return; }
    setProblem(null);
    setBusy(true);
    const details: Record<string, unknown> = {
      ...(text.chars.trim() === '' ? {} : { characterNotes: text.chars }), ...(text.world.trim() === '' ? {} : { world: text.world }),
      ...(text.beats.trim() === '' ? {} : { beats: text.beats }), ...(text.tone.trim() === '' ? {} : { tone: text.tone }),
      ideas, genreMix, deliverAs,
    };
    const r = await fetch('/api/consult/requests', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ service: def.key, productionName: text.name, message: text.idea, details, contactName: who.name, contactEmail: who.email, page: '/consult/scripts' }),
    }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { id?: string; error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok || body?.id === undefined) { setProblem(body?.error ?? 'The request could not be sent. Nothing was kept — try again.'); return; }
    window.localStorage.removeItem(DRAFT_KEY);
    setSent(body.id);
  };

  return (
    <div className="cu-root cu-svc" data-testid="consult-scripts">
      <div className="cu-w cu-f">
        <Link className="cu-back" href="/consult">← Consult us</Link>
        <div className="cu-top"><div><small>Consult us · Scene and script breakdowns</small><h1>{def.label}</h1><p>{def.about}</p></div></div>

        <section className="cu-sc">
          <header><i>?</i><div><h3>How scene research works</h3><p>What we do with each scene of your script.</p></div></header>
          <div className="cu-steps">{RESEARCH_STEPS.map(([b, s]) => <div key={b}><b>{b}</b><small>{s}</small></div>)}</div>
        </section>
        <Confidential />

        <div className="cu-stg" data-testid="consult-stages">
          {SCRIPT_STAGES.map((s, i) => (
            <div key={s.key} className={`${ready(s.key, text[s.key]) ? 'ok' : ''}${s.key === at ? ' sel' : ''}`}>
              <button type="button" aria-pressed={s.key === at} data-testid="consult-stage" data-stage={s.key}
                data-ready={ready(s.key, text[s.key]) ? 'true' : 'false'} onClick={() => setAt(s.key)}>
                <span>{ready(s.key, text[s.key]) ? '✓' : i + 1}</span><b>{s.name}</b>
              </button>
            </div>
          ))}
        </div>
        <div className="cu-bar" data-testid="consult-stages-ready">
          <span>{done.length} of {SCRIPT_STAGES.length} stages ready{next === undefined ? '' : ` · Next: ${next.name}`}</span>
          <span className="cu-s" style={{ margin: 0 }}>Tap any step to preview its questions.</span>
        </div>

        <section className="cu-sc" data-testid="consult-stage-fill" data-stage={stage?.key}>
          <header><i>{SCRIPT_STAGES.findIndex((s) => s.key === at) + 1}</i><div><h3>{stage?.name}</h3><p>Fill this stage</p></div></header>
          <div className="cu-prev"><ul>{(stage?.asks ?? []).map((q) => <li key={q}>{q}</li>)}</ul></div>
          {at === 'name' ? (
            <label><span>Working title</span><input value={text.name} onChange={(e) => setText((t) => ({ ...t, name: e.target.value }))} data-testid="consult-scripts-name" /></label>
          ) : (
            <label><span>{stage?.name}</span>
              <textarea rows={5} value={text[at]} onChange={(e) => setText((t) => ({ ...t, [at]: e.target.value }))} data-testid="consult-scripts-text" /></label>
          )}
          {canListen && at !== 'name' ? (
            <button type="button" className={`cu-mic${listening ? ' on' : ''}`} aria-pressed={listening} onClick={dictate}>{listening ? 'Stop dictating' : 'Dictate'}</button>
          ) : null}
        </section>

        <section className="cu-sc" data-testid="consult-scripts-ideas">
          <header><i>+</i><div><h3>Ask us to create scripts for your ideation</h3><p>We prepare a batch of script ideas from your inputs and document them for you.</p></div></header>
          <div className="cu-ch" role="group" aria-label="Script ideas">
            {choicesOf(def, 'ideas').map((c) => (
              <button key={c.key} type="button" className={ideas === c.key ? 'on' : ''} aria-pressed={ideas === c.key} data-testid="consult-scripts-count"
                onClick={() => setIdeas(c.key)}>{c.label} script ideas</button>
            ))}
          </div>
          <div className="cu-g2">
            <label><span>Genre mix</span>
              <select value={genreMix} onChange={(e) => setGenreMix(e.target.value)}>
                {choicesOf(def, 'genreMix').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select></label>
            <div><span className="cu-lb">Deliver as</span>
              <div className="cu-ch" role="group" aria-label="Deliver as">
                {choicesOf(def, 'deliverAs').map((c) => (
                  <button key={c.key} type="button" className={deliverAs === c.key ? 'on' : ''} aria-pressed={deliverAs === c.key} onClick={() => setDeliverAs(c.key)}>{c.label}</button>
                ))}
              </div></div>
          </div>
          <div className="cu-g2">
            <label><span>Reply to: name</span><input value={who.name} onChange={(e) => setWho((x) => ({ ...x, name: e.target.value }))} autoComplete="name" data-testid="consult-scripts-reply-name" /></label>
            <label><span>Reply to: email</span><input type="email" value={who.email} onChange={(e) => setWho((x) => ({ ...x, email: e.target.value }))} autoComplete="email" data-testid="consult-scripts-reply-email" /></label>
          </div>
          <div className="cu-act">
            <button type="button" className="cu-pri" disabled={busy || sent !== null} onClick={() => { void send(); }} data-testid="consult-scripts-send">Send script request</button>
            <button type="button" className="cu-sec2" onClick={save} data-testid="consult-scripts-save">Save draft</button>
          </div>
          {problem === null ? null : <p className="cu-er" role="alert" data-testid="consult-scripts-problem">{problem}</p>}
          {said === null ? null : <p className="cu-s" role="status">{said}</p>}
          {sent === null ? null : (
            <div className="cu-ok" role="status" data-testid="consult-scripts-sent" data-request={sent}>
              <i aria-hidden="true">✓</i>
              <div><b>Script request sent</b><p>The admin team reads it and replies to {who.email.trim()}. You can follow it under <Link href="/consult">Consult us</Link>.</p></div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
