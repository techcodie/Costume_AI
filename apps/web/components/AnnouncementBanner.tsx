'use client';

/**
 * THE ANNOUNCEMENTS — sir's list (0169; his CMS, Menus and pages →
 * Announcements: "Shown at the top of the Studio to every signed-in user"),
 * under the Menu bar where Update 5, Prompt 16b's one banner was. Each one
 * switched on and inside its dates shows with his kind (Info, New, Promo,
 * Beta); each person can dismiss each one, and it stays dismissed for them.
 */
import { useEffect, useState } from 'react';

interface Announcement { id: string; title: string; text: string; kind: string; dismissed: boolean }

export function AnnouncementBanner(): React.ReactElement | null {
  const [list, setList] = useState<Announcement[]>([]);
  useEffect(() => {
    let live = true;
    void fetch('/api/announcement', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { announcements?: Announcement[] } | null) => { if (live) setList(body?.announcements ?? []); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  const shown = list.filter((a) => !a.dismissed);
  if (shown.length === 0) return null;
  const dismiss = (id: string): void => {
    setList((l) => l.map((a) => (a.id === id ? { ...a, dismissed: true } : a)));
    void fetch('/api/announcement/dismiss', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {});
  };
  return (
    <div className="cms-ann" data-testid="announcements">
      {shown.map((a) => (
        <div key={a.id} className="ops__announce ops__announce--info" role="status" data-testid="announcement" data-announcement={a.id} data-kind={a.kind}>
          <span><span className="cms-ann-k">{a.kind}</span><b>{a.title}</b>{a.text === '' ? null : <> · {a.text}</>}</span>
          <button type="button" className="button button--ghost button--sm" data-testid="announcement-dismiss" onClick={() => dismiss(a.id)}>Dismiss</button>
        </div>
      ))}
    </div>
  );
}
