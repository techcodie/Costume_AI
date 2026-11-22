'use client';

/**
 * THE ANNOUNCEMENT — Update 5, Prompt 16b. One banner for everyone, under the
 * Menu bar, set by the platform team at /admin/announcements, shown while
 * today (India's calendar) is inside its dates. Each person can dismiss it;
 * a new announcement shows again.
 */
import { useEffect, useState } from 'react';

interface Announcement { id: string; text: string; level: 'info' | 'warning'; dismissed: boolean }

export function AnnouncementBanner(): React.ReactElement | null {
  const [a, setA] = useState<Announcement | null>(null);
  useEffect(() => {
    let live = true;
    void fetch('/api/announcement', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { announcement?: Announcement | null } | null) => { if (live) setA(body?.announcement ?? null); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  if (a === null || a.dismissed) return null;
  return (
    <div className={`ops__announce ops__announce--${a.level}`} role={a.level === 'warning' ? 'alert' : 'status'} data-testid="announcement" data-announcement={a.id}>
      <span>{a.text}</span>
      <button type="button" className="button button--ghost button--sm" data-testid="announcement-dismiss" onClick={() => {
        setA({ ...a, dismissed: true });
        void fetch('/api/announcement/dismiss', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: a.id }) }).catch(() => {});
      }}>Dismiss</button>
    </div>
  );
}
