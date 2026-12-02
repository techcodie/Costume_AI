'use client';

/**
 * The teacher's buttons that do something rather than go somewhere, in his
 * look: "Upload script in Scene Studio →" makes this the production you are
 * in (Scene Studio shows the session's production), then opens Scene Studio.
 */
import { useState } from 'react';

export function OpenSceneStudio({ projectId, current, label = 'Upload script in Scene Studio →' }: {
  projectId: string; current: boolean; label?: string;
}): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (current) return <a className="pc-pri pc-a" href="/scene" style={{ marginTop: 14, width: '100%' }} data-testid="pc-open-scene">{label}</a>;
  const open = async (): Promise<void> => {
    setBusy(true); setFailed(false);
    const r = await fetch('/api/projects/switch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId }) }).catch(() => null);
    if (r !== null && r.ok) { window.location.assign('/scene'); return; }
    setBusy(false); setFailed(true);
  };
  return (
    <>
      <button type="button" className="pc-pri" style={{ marginTop: 14, width: '100%' }} disabled={busy} onClick={() => { void open(); }} data-testid="pc-open-scene">
        {busy ? 'Opening…' : label}
      </button>
      {failed ? <p role="alert" className="pc-mut" style={{ fontSize: 12, marginTop: 6 }}>The production could not be opened. Try again.</p> : null}
    </>
  );
}
