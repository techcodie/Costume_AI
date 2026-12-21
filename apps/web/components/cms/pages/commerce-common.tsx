/**
 * What sir's Commerce and Growth pages share (Shop, Marketplace, Orders and
 * payments, Leads, Consult us requests, Proposals): his "Edit page content"
 * bar, rupees as he prints them, and what a page says while it reads or when
 * the server refused it.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';

import type { Load } from '../api';
import { Empty } from '../bits';
import { cx, fmt } from '../format';
import { Icon } from '../icons';

/**
 * His `pgBar(t)`: the button that opens the page editor on the site page this
 * admin page feeds. The editor is the Site group's (`/admin/pages/open`).
 */
export function PageBar({ t }: { t: string }): React.ReactElement {
  return (
    <div className={cx('row')} style={{ marginBottom: 12, gap: 10, flexWrap: 'wrap' }}>
      <Link className={cx('btn vi')} href={`/admin/pages/open?title=${encodeURIComponent(t)}`} style={{ whiteSpace: 'normal' }} data-testid="cms-page-bar">
        <Icon n="pen" s={13} /> Edit &ldquo;{t}&rdquo; page content
      </Link>
      <span className={cx('sub')}>Text and images visitors see on this page.</span>
    </div>
  );
}

/** Paise as rupees, his way (₹1,499), with the paise only when there are some (₹1,499.50) — never rounded away. */
export function rs(minor: number | null | undefined): string {
  const m = Number(minor ?? 0);
  if (m % 100 === 0) return `₹${fmt(m / 100)}`;
  return `₹${(m / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A read that has not come back yet, or came back refused with the server's sentence. */
export function Reading<T>({ load, children }: { load: Load<T>; children: (v: T) => ReactNode }): React.ReactElement {
  if (load.state === 'loading') return <div className={cx('card')} data-card aria-busy="true"><Empty>Reading…</Empty></div>;
  if (load.state === 'refused') return <div className={cx('card')} data-card><p className={cx('note')} role="alert" data-testid="cms-refused">{load.error}</p></div>;
  return <>{children(load.value)}</>;
}

/** A sentence for what a send reached: email queued, and what could not go. */
export function sentWords(s: { queued: number; failed: number }): string {
  const parts = [s.queued > 0 ? `${s.queued} email${s.queued === 1 ? '' : 's'} queued` : 'No email went'];
  if (s.failed > 0) parts.push(`${s.failed} not sent (WhatsApp and SMS are not connected yet, or no address)`);
  return parts.join('; ');
}
