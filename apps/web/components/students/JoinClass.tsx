/**
 * Join through a class link (0191): one button. On success the session's
 * cookies already name the class's studio (app/api/account), so a full load of
 * the registration shows that studio's teachers to choose from.
 */
'use client';

import { useEffect, useState } from 'react';

export function JoinClass({ token, label }: { token: string; label: string }): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Set once React has taken the page: a click before that does nothing, so the spec waits for it.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const join = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const r = await fetch(`/api/account/student-invites/${encodeURIComponent(token)}/accept`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    }).catch(() => null);
    if (r !== null && r.ok) { window.location.assign('/students/register'); return; }
    const b = r === null ? null : (await r.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    setProblem(b?.error ?? 'You could not join just now. Try again in a moment.');
  };
  return (
    <div className="acct" data-testid="join-class" data-hydrated={hydrated ? 'true' : 'false'}>
      <button type="button" className="button button--primary" disabled={busy} onClick={() => { void join(); }} data-testid="join-submit">{busy ? 'Joining…' : label}</button>
      {problem === null ? null : <p className="field__error" role="alert" data-testid="join-error">{problem}</p>}
    </div>
  );
}
