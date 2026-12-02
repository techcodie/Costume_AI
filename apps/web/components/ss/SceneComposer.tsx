'use client';

/**
 * THE TEACHER'S "ASK ABOUT THIS SCRIPT" BOX (his `hdr()`), without a model
 * pretending to read the script.
 *
 * The breakdown is the parser's. So his four prompts open the views that
 * already answer them — the contact sheet, the costume flow (changes and
 * continuity), the budget — and a typed question is routed by what it names:
 * a character of this script opens their scenes; a change, continuity or
 * budget opens that view; anything else is a research question, sent to
 * Costume AI Research, which says it is research. "＋" attaches a script
 * through the studio's own picker. His chips are this production's facts.
 */
import { useState } from 'react';

const HINTS: readonly { label: string; href: string | null }[] = [
  { label: 'Break down the script', href: null },
  { label: 'Flag costume changes', href: '/scene/flow' },
  { label: 'Budget by character', href: '/budget' },
  { label: 'Check continuity', href: '/scene/flow' },
];

function pickFile(): boolean {
  const input = document.querySelector<HTMLInputElement>('[data-testid="file-input"]');
  if (input === null) return false;
  input.click();
  return true;
}

/** Where a typed question goes: a character's scenes, a view it names, or research. */
export function routeQuestion(q: string, names: readonly string[]): string {
  const t = q.toUpperCase();
  const named = [...names].sort((a, b) => b.length - a.length).find((n) => n.length > 1 && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t));
  if (/\bCHANGE|\bCONTINUITY|\bFLOW\b/.test(t)) return named === undefined ? '/scene/flow' : `/scene/character?character=${encodeURIComponent(named)}`;
  if (/\bBUDGET|\bCOST|\bSPEND|\bPRICE/.test(t)) return '/budget';
  if (named !== undefined) return `/scene?character=${encodeURIComponent(named)}`;
  if (/\bBREAK ?DOWN|\bSCENES?\b/.test(t)) return '/scene';
  return `/research?q=${encodeURIComponent(q.trim())}`;
}

export function SceneComposer({ names, chips, hasScript }: {
  names: string[]; chips: { label: string; value: string }[]; hasScript: boolean;
}): React.ReactElement {
  const [q, setQ] = useState('');
  const [tp, setTp] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = (href: string): void => { window.location.assign(href); };
  const send = (): void => {
    if (q.trim() === '') { if (!hasScript && !pickFile()) setMsg('Attach a script first.'); return; }
    go(routeQuestion(q, names));
  };
  return (
    <div className="ss-cmp" data-testid="ss-composer">
      <div className="ss-bx">
        <textarea rows={1} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Ask about this script"
          placeholder="Ask about this script, or attach one. For example: break it down and flag every costume change for Alexei"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} data-testid="ss-ask" />
        <div className="ss-bb">
          <button type="button" className="ss-ic" title="Attach a script" aria-label="Attach a script" onClick={() => { if (!pickFile()) setMsg('The script picker appears once the studio has loaded.'); }} data-testid="ss-attach">＋</button>
          {chips.map((c) => <span key={c.label} className="ss-tgc">{c.label} <b>{c.value}</b></span>)}
          {names.length === 0 ? null : (
            <button type="button" className={`ss-tgc${tp ? ' ss-on' : ''}`} aria-expanded={tp} onClick={() => setTp(!tp)} data-testid="ss-characters-chip">
              Characters <b>{names.length} in the script ▾</b>
            </button>
          )}
          <span className="ss-sp" />
          <button type="button" className="ss-send" title="Ask" aria-label="Ask" onClick={send} data-testid="ss-send">↑</button>
        </div>
        {tp ? (
          <div className="ss-tpk">
            {names.map((n) => <a key={n} className="ss-pill ss-a" href={`/scene?character=${encodeURIComponent(n)}`} data-testid="ss-character">{n}</a>)}
          </div>
        ) : null}
      </div>
      {msg === null ? null : <p role="status" className="ss-mono" style={{ fontSize: 12, color: 'var(--ss-mut)', textAlign: 'center' }}>{msg}</p>}
      <div className="ss-hints">
        {HINTS.map((h) => (
          <button key={h.label} type="button" data-testid="ss-hint" onClick={() => {
            if (h.href !== null) { go(h.href); return; }
            if (hasScript) { document.querySelector('[data-testid="scene-card"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
            if (!pickFile()) setMsg('Attach a script first.');
          }}>{h.label}</button>
        ))}
      </div>
    </div>
  );
}
