'use client';

/**
 * The teacher's Scene Studio controls: the production (the one you are in —
 * choosing another switches the session to it, as the production switcher
 * does), Upload script (the studio's own file picker, so an upload goes
 * through exactly the path it always did), and Share.
 */
import { useState } from 'react';

/** Where the studio places its model step: his "✦ Run AI analysis" slot, between Upload and Share. */
export const MODEL_STEP_SLOT = 'ss-model-step';

export function SceneHeroControls({ projects, current }: { projects: { id: string; label: string }[]; current: string }): React.ReactElement {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const say = (m: string): void => { setMsg(m); window.setTimeout(() => setMsg(null), 2600); };
  return (
    <div className="ss-row" style={{ alignItems: 'center' }}>
      {projects.length === 0 ? null : (
        <select className="ss-chip" style={{ border: 0 }} value={current} disabled={busy} aria-label="Production" data-testid="ss-production"
          onChange={(e) => {
            const id = e.target.value;
            setBusy(true);
            void fetch('/api/projects/switch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId: id }) })
              .then((r) => { if (r.ok) window.location.assign('/scene'); else { setBusy(false); say('That production could not be opened.'); } })
              .catch(() => { setBusy(false); say('That production could not be opened.'); });
          }}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      )}
      <button type="button" data-testid="ss-upload" onClick={() => {
        const input = document.querySelector<HTMLInputElement>('[data-testid="file-input"]');
        if (input === null) { say('The script picker is not on this page yet — it appears once the studio has loaded.'); return; }
        input.click();
      }}>Upload script</button>
      {/* HIS "✦ Run AI analysis" SLOT. The studio puts the real model step here once it has a script
          (SceneStudio.tsx, `ModelStep`): what a model writes — moods and costume briefs — named as such, with
          its scope and cost. Empty, it takes no room. */}
      <div id={MODEL_STEP_SLOT} className="sstudio-ms__slot" data-testid="ss-model-slot" />
      <button type="button" data-testid="ss-share" onClick={() => {
        void navigator.clipboard.writeText(window.location.href).then(() => say('Link copied'), () => say('Copy the address from the bar above'));
      }}>Share</button>
      {msg === null ? null : <span role="status" className="ss-mono" style={{ fontSize: 11.5, color: 'var(--ss-mut)' }}>{msg}</span>}
    </div>
  );
}
