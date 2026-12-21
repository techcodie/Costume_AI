'use client';

/**
 * What opens from the teacher's bar on HOVER: his dropdown (`render()` for the "mix" design he chose) and his Register
 * panel (`REG()`), with the small parts the frame draws itself (the arrow, the close button). Markup and classes are
 * his, with the sv- prefix (scripts/studio-css.mts); every destination and figure is the app's own.
 *
 * They come with the frame, because a dropdown opens 70 ms after the pointer arrives and must not wait for code. What
 * opens only on a click is in StudioPanels.tsx, fetched after the page has loaded.
 */
import Link from 'next/link';

import type { NavCounts } from '../../lib/nav';
import { StudioSwitcher } from '../students/StudioSwitcher';
import { STUDIO_ENTRY_IDS, STUDIO_ORDER, STUDIO_ROLES, SV_COLOUR, type StudioMenu } from '../../lib/studio';
import { StudioIcon } from './StudioIcon';

const letter = (x: number): string => String.fromCharCode(65 + x);
const two = (n: number): string => String(n).padStart(2, '0');
/** An item's identity in its test id: its own name, never its place in the list. */
const slug = (label: string): string => label.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function Arr({ s = 12 }: { s?: number }): React.ReactElement {
  return <span className="sv-arr"><StudioIcon n="arrow" s={s} sw={2} /></span>;
}

export function CloseX({ onClose, label = 'Close' }: { onClose: () => void; label?: string }): React.ReactElement {
  return <button type="button" className="sv-x" data-close="" aria-label={label} onClick={onClose}><StudioIcon n="close" s={14} /></button>;
}

/** His "mix" dropdown: the coloured intro block on the left, the numbered sub-menus on the right. */
export function MixPanel({ menu, no, counts, pageCounts, onClose, onPick }: {
  menu: StudioMenu;
  /** Its number in the bar as sir's CMS arranges it (lib/site-menus.ts); his numbering when not given. */
  no?: number;
  counts: NavCounts | null;
  /** Figures a page passes for its own menu entries (the Library's folders), by entry key. */
  pageCounts: Readonly<Record<string, number | null>>;
  onClose: () => void;
  onPick: () => void;
}): React.ReactElement {
  const idx = no ?? (STUDIO_ORDER as readonly string[]).indexOf(menu.k) + 1;
  const L = menu.items;
  return (
    <>
      <div className="sv-mxl" style={{ '--sv-c': menu.c } as React.CSSProperties}>
        <span className="sv-mno">{two(idx)}</span>
        <h4>{menu.n}</h4>
        <p>{menu.cap}</p>
        <span className="sv-mcnt">{L.length} sections</span>
        <Link href={menu.home} className="sv-cta sv-l" data-pick={`${menu.k}|${menu.n} all`} onClick={onPick} data-testid={menu.openId ?? `menu-${menu.k}-open`}>
          Open the page <StudioIcon n="arrowr" s={13} sw={2} />
        </Link>
        <CloseX onClose={onClose} />
      </div>
      <div className="sv-mxg">
        {L.map((i, x) => {
          const passed = pageCounts[i.key];
          const real = typeof passed === 'number' ? passed : i.count === undefined || counts === null ? undefined : counts[i.count];
          return [
            <Link key={`${i.label}-a`} href={i.href} className="sv-mxi sv-a" style={{ '--sv-c': menu.c } as React.CSSProperties}
              data-pick={`${menu.k}|${i.label}`} onClick={onPick} data-testid={STUDIO_ENTRY_IDS[i.key] ?? `menu-entry-${menu.k}-${slug(i.label)}`} data-key={i.key}>
              <span className="sv-mxn">{idx}{letter(x)}</span>
              <span className="sv-mxic"><StudioIcon n={i.icon} s={18} /></span>
              <span className="sv-mxt"><b>{i.label}</b><small>{i.caption}</small></span>
              <span className="sv-mxc" data-testid={real === undefined ? undefined : `designer-count-${i.key.replace(/^dh-/, '')}`}>{real === undefined ? '—' : real}</span>
            </Link>,
            x % 2 === 1 && x < L.length - 1 ? <i key={`${i.label}-dv`} className="sv-dv" /> : null,
          ];
        })}
      </div>
    </>
  );
}

/** His Register panel: who you are on the left, the nine roles to register as on the right. */
export function RegisterPanel({ me, onClose, onSignOut }: {
  me: { name: string; roleLabel: string } | null;
  onClose: () => void;
  onSignOut: () => void;
}): React.ReactElement {
  return (
    <>
      <div className="sv-mxl" style={{ '--sv-c': SV_COLOUR.ink } as React.CSSProperties}>
        {me === null ? (
          <>
            <span className="sv-rav sv-g"><StudioIcon n="user" s={26} sw={1.8} /></span>
            <h4>Welcome, guest</h4>
            <p>Create a free account to save projects, or log in to pick up where you left off.</p>
            <span className="sv-mcnt">Not signed in</span>
            <span className="sv-rbt">
              <Link href="/sign-up/designer" className="sv-cta sv-l">Sign up</Link>
              <Link href="/sign-in" className="sv-cta sv-ghost sv-l">Login</Link>
            </span>
          </>
        ) : (
          <>
            <span className="sv-rav">{me.name.slice(0, 1)}</span>
            <h4>{me.name}</h4>
            <p>{me.roleLabel}<br />Signed in · workspace active</p>
            <span className="sv-mcnt">Your account</span>
            <button type="button" className="sv-cta" data-signout="" onClick={onSignOut}>Sign out <StudioIcon n="arrowr" s={13} sw={2} /></button>
            {/* 0191 · every studio they belong to, when there is more than one (components/students/StudioSwitcher.tsx). */}
            <StudioSwitcher />
          </>
        )}
        <CloseX onClose={onClose} />
      </div>
      <div className="sv-mxg">
        <div className="sv-rlab">Register as…</div>
        {STUDIO_ROLES.map((r, x) => [
          <Link key={r.name} href={`/sign-up/${r.persona}`} className="sv-mxi sv-a" style={{ '--sv-c': r.c } as React.CSSProperties} data-reg={r.name} data-testid="register-role">
            <span className="sv-mxn">{two(x + 1)}</span>
            <span className="sv-mxic"><StudioIcon n={r.icon} s={18} /></span>
            <span className="sv-mxt"><b>{r.name}</b><small>{r.text}</small></span>
            <span className="sv-mxc"><StudioIcon n="arrowr" s={12} sw={2} /></span>
          </Link>,
          x % 2 === 1 && x < STUDIO_ROLES.length - 1 ? <i key={`${r.name}-dv`} className="sv-dv" /> : null,
        ])}
      </div>
    </>
  );
}
