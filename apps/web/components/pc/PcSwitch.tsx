'use client';

/**
 * Make a production the one you are in, then open a page of it. The teacher's
 * Characters list shows every production's characters, and every character
 * route answers for the session's production, so a card of another
 * production switches first — in one click, and saying so if it is refused.
 */
import { useState } from 'react';

export async function switchTo(projectId: string): Promise<boolean> {
  const r = await fetch('/api/projects/switch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId }) }).catch(() => null);
  return r !== null && r.ok;
}

export function SwitchAndOpen({ projectId, href, label }: { projectId: string; href: string; label: string }): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button type="button" className="pc-pri" disabled={busy} data-testid="pc-switch-open" onClick={() => {
        setBusy(true); setFailed(false);
        void switchTo(projectId).then((ok) => { if (ok) window.location.assign(href); else { setBusy(false); setFailed(true); } });
      }}>{busy ? 'Opening…' : label}</button>
      {failed ? <p role="alert" className="pc-mut" style={{ fontSize: 12.5 }}>That production could not be opened. You may not be on its team.</p> : null}
    </>
  );
}

/** A character card's link: a plain link in the production you are in; for another production's, switch, then go. */
export function CardLink({ href, projectId, currentProjectId, className, children, testid, character }: {
  href: string; projectId: string; currentProjectId: string; className: string; children: React.ReactNode; testid: string; character: string;
}): React.ReactElement {
  const [busy, setBusy] = useState(false);
  return (
    <a href={href} className={className} data-testid={testid} data-character={character} data-elsewhere={projectId === currentProjectId ? undefined : 'true'}
      aria-busy={busy || undefined}
      onClick={(e) => {
        if (projectId === currentProjectId || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        setBusy(true);
        void switchTo(projectId).then(() => { window.location.assign(href); });
      }}>{children}</a>
  );
}
