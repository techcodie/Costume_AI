/**
 * SWITCH STUDIO (0191), in the account panel (StudioPanels' RegisterPanel).
 *
 * A sign-in opens on the person's own studio, so a student who joined a class
 * through its link needs a way back to the class after the next sign-in. This
 * lists every studio they belong to — read from the API, never assumed — with
 * the one they are in marked, and renders NOTHING for a person with one studio
 * or when the list cannot be read: a single-item switcher offers nothing, and a
 * failed read is not a list.
 *
 * Choosing a studio asks the API for a session there (the cookies are replaced
 * by the account proxy) and reloads to `/`, which opens that studio's home for
 * the person's role. Rows are keyed and tested by the studio's id, never by
 * name or position: two studios may share a name.
 */
'use client';

import { useEffect, useState } from 'react';

export interface StudioChoice {
  orgId: string;
  name: string;
  role: string;
  current: boolean;
}

/** The words Settings › Team uses for the same roles. */
const ROLE_WORDS: Readonly<Record<string, string>> = { owner: 'Owner', admin: 'Admin', designer: 'Designer', viewer: 'Viewer', guest: 'Guest' };

export function StudioSwitcher(): React.ReactElement | null {
  const [studios, setStudios] = useState<StudioChoice[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const r = await fetch('/api/account/studios', { cache: 'no-store' }).catch(() => null);
      if (r === null || !r.ok) return;
      const body = (await r.json().catch(() => null)) as { studios?: StudioChoice[] } | null;
      if (live && Array.isArray(body?.studios)) setStudios(body.studios);
    })();
    return () => { live = false; };
  }, []);

  const go = async (orgId: string): Promise<void> => {
    setBusy(orgId);
    setNote(null);
    const r = await fetch(`/api/account/studios/${encodeURIComponent(orgId)}/switch`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    }).catch(() => null);
    if (r !== null && r.ok) { window.location.assign('/'); return; }
    const b = r === null ? null : (await r.json().catch(() => null)) as { error?: string } | null;
    setBusy(null);
    setNote(b?.error ?? 'That studio could not be opened just now. Try again in a moment.');
  };

  if (studios === null || studios.length < 2) return null;
  return (
    <div className="streg__switch" data-testid="studio-switcher">
      <b id="studio-switcher-label">Switch studio</b>
      <ul aria-labelledby="studio-switcher-label">
        {studios.map((s) => (
          <li key={s.orgId}>
            <button type="button" data-testid="studio-switch-option" data-studio={s.orgId} disabled={s.current || busy !== null}
              aria-current={s.current ? 'true' : undefined} onClick={() => { void go(s.orgId); }}>
              <span className="streg__switch-name">{s.name}</span>
              <small>{s.current ? 'You are here' : busy === s.orgId ? 'Opening…' : ROLE_WORDS[s.role] ?? s.role}</small>
            </button>
          </li>
        ))}
      </ul>
      {note === null ? null : <p className="streg__switch-note" role="alert" data-testid="studio-switch-error">{note}</p>}
    </div>
  );
}
