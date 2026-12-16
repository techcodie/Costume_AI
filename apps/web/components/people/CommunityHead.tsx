'use client';

/**
 * SIR'S 7 DECEMBER COMMUNITY HEADER: his `head()` — the Community page's
 * three tabs (Discussion room, Designer directory, Shared mood boards) and,
 * beside them, "N active now" and "N designers".
 *
 * Both figures are read, never drawn: "active now" is the people of this
 * studio whose session the API saw in the last five minutes; "designers" is
 * the Designer directory's published portfolios, a sample not counted. While
 * they are being read the chips say nothing rather than a number.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { people } from '../../lib/people';
import { StudioIcon } from '../studio/StudioIcon';
import { W } from '../site/Words';
import { toast } from '../Toast';

export interface Presence {
  minutes: number; activeNow: number; userIds: string[]; designers: number;
  /** 0199: who of the studio set Busy or Away, and what this person set. A person marked either is not in userIds. */
  busy: string[]; away: string[]; me: 'available' | 'busy' | 'away';
}

/** A person's own status, set here and read back by every studio page that shows people (0199). */
function MyStatus({ initial }: { initial: Presence['me'] }): React.ReactElement {
  const [value, setValue] = useState<Presence['me']>(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setValue(initial); }, [initial]);
  return (
    <span title="Your status, as the studio sees it" data-testid="s7-my-status-wrap">
      <i className={`sv-d sv-${value === 'available' ? 'active' : value}`} />
      <select aria-label="My status" value={value} disabled={busy} data-testid="s7-my-status"
        style={{ border: 0, background: 'transparent', font: 'inherit', padding: 0 }}
        onChange={(e) => {
          const next = e.target.value as Presence['me'];
          const was = value;
          setValue(next);
          setBusy(true);
          void people<{ presence: string }>('PUT', '/api/people/presence', { presence: next }).then((r) => {
            if (!r.ok) { setValue(was); toast(r.error); } else toast(next === 'available' ? 'You are available' : next === 'busy' ? 'You are marked Busy' : 'You are marked Unavailable');
          }).finally(() => setBusy(false));
        }}>
        <option value="available">Available</option>
        <option value="busy">Busy</option>
        <option value="away">Unavailable</option>
      </select>
    </span>
  );
}

/**
 * Who of this studio is active now, read once and again every minute while the page is open.
 *
 * NOT FOR A GUEST. A guest (cast, crew, a director, a production house) is
 * confined to their production (D32), and the API refuses them this read: it
 * counts the studio's people, which is the studio's business, not theirs. So a
 * guest's page never asks (`enabled` false), and its head shows no count.
 */
export function usePresence(enabled = true): Presence | null {
  const [p, setP] = useState<Presence | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const read = async (): Promise<void> => {
      const r = await people<Presence>('GET', '/api/people/active');
      if (live && r.ok) setP(r.value);
    };
    void read();
    const timer = window.setInterval(() => { void read(); }, 60_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [enabled]);
  return p;
}

export type CommunityView = 'disc' | 'dir' | 'mood';

const TABS: readonly { v: CommunityView; label: string; icon: 'chat' | 'users' | 'image'; href: string }[] = [
  { v: 'disc', label: 'Discussion room', icon: 'chat', href: '/discussion' },
  { v: 'dir', label: 'Designer directory', icon: 'users', href: '/graphic-designers' },
  // No studio shares a mood board with other studios yet, so this opens the studio's own boards (a question for sir).
  { v: 'mood', label: 'Shared mood boards', icon: 'image', href: '/moodboards' },
];

/**
 * The page's head row, as his `sp-head` draws it, with the close link back to My Space. A guest is
 * offered only the Discussion room — the directory and the boards are the studio's — and no counts.
 */
export function CommunityHead({ view, presence, guest = false }: { view: CommunityView; presence: Presence | null; guest?: boolean }): React.ReactElement {
  const router = useRouter();
  const tabs = guest ? TABS.filter((t) => t.v === 'disc') : TABS;
  return (
    <div className="sv-sp-head" data-testid="s7-community-head">
      <span className="sv-sp-logo"><StudioIcon n="users" s={26} sw={1.6} /></span>
      <h1 className="sv-sp-title"><W s="community.head">Community</W></h1>
      <div className="sv-cu-hd">
        <div className="sv-cu-tabs" role="tablist" aria-label="Community">
          {tabs.map((t) => (
            <button key={t.v} type="button" role="tab" aria-selected={view === t.v} className={view === t.v ? 'sv-on' : undefined}
              onClick={() => { if (view !== t.v) router.push(t.href); }} data-testid="s7-community-tab" data-view={t.v}>
              <StudioIcon n={t.icon} s={15} sw={1.8} />{t.label}
            </button>
          ))}
        </div>
        {guest ? null : <div className="sv-cu-on">
          {presence === null ? null : <MyStatus initial={presence.me} />}
          <span title={`Signed in and used the studio in the last ${presence?.minutes ?? 5} minutes, and not marked Busy or Unavailable`} data-testid="s7-active-now">
            <i className="sv-d sv-active" />{presence === null ? 'Active now' : `${presence.activeNow} active now`}
          </span>
          <span title="Published portfolios in the Designer directory" data-testid="s7-designers">
            {presence === null ? 'Designers' : `${presence.designers} designer${presence.designers === 1 ? '' : 's'}`}
          </span>
        </div>}
      </div>
      <Link className="sv-x sv-sp-x sv-a" href="/studio/my-space" data-testid="s7-community-close">✕ Close</Link>
    </div>
  );
}
