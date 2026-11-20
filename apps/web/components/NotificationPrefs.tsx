'use client';

/** Which notifications are also emailed to you, kind by kind (Update 5, Prompt 7). The bell always has them. */
import { useEffect, useState } from 'react';

interface Kind { kind: string; what: string; email: boolean }

export function NotificationPrefs(): React.ReactElement {
  const [kinds, setKinds] = useState<Kind[] | null | 'unread'>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void fetch('/api/notifications/prefs', { cache: 'no-store' }).then(async (r) => setKinds(r.ok ? ((await r.json()) as { kinds: Kind[] }).kinds : 'unread'), () => setKinds('unread'));
  }, []);
  if (kinds === null) return <p className="know__hint">Reading…</p>;
  if (kinds === 'unread') return <p className="prj__note" role="alert">Your settings could not be read. Refresh to try again.</p>;
  return (
    <div className="acct acct--wide" data-testid="notification-prefs">
      <p className="know__hint">Every notification is on your bell. Choose which are also emailed to you.</p>
      <ul className="acct__sessions">
        {kinds.map((k) => (
          <li key={k.kind} data-testid="notification-pref" data-kind={k.kind}>
            <label><input type="checkbox" checked={k.email} data-testid="notification-pref-email" onChange={(e) => {
              const email = e.target.checked;
              setKinds(kinds.map((x) => (x.kind === k.kind ? { ...x, email } : x)));
              void fetch('/api/notifications/prefs', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: k.kind, email }) })
                .then((r) => { if (!r.ok) { setProblem('Not saved; try again.'); setKinds(kinds); } else setProblem(null); });
            }} /> Email me: {k.what}</label>
          </li>
        ))}
      </ul>
      {problem === null ? null : <p className="prj__note" role="alert">{problem}</p>}
    </div>
  );
}
