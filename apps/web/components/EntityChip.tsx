/**
 * ONE RECORD, AS A CHIP: its icon and its name, linked by identity (Update 5,
 * Prompt 15a; D53).
 *
 * A Next `Link`, so the page it opens is prefetched — a chip on a hub page is
 * the likeliest next click.
 *
 * ── A CHIP NEVER LINKS TO "NOT FOUND" ──
 *
 * Given a name (from a read made for this render — a Connected rail, a search
 * result), the chip links. Given none, it reads the record first: a 404 renders
 * "<Noun> removed", unlinked, and a read that FAILED renders "Could not be
 * read", also unlinked — a failed read is not a removal, and saying a record is
 * gone because the network hiccupped would be a confident falsehood. `removed`
 * says the caller already knows the record is gone (an activity row whose
 * record was deleted keeps its summary and shows this).
 */
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { ENTITY_KINDS, hrefFor, removedLabel, type EntityKey, type HrefOptions } from '../lib/entities';
import { NavIcon } from './NavIcon';

export interface EntityChipProps {
  kind: EntityKey;
  identity: string;
  /** The record's name, from a read made for this render. Absent: the chip reads it. */
  label?: string | undefined;
  /** The identity its route is addressed under, for a kind with a parent. */
  parent?: string | null | undefined;
  /** The caller already read the record and it is gone. */
  removed?: boolean | undefined;
  /** A named page of the record, a query, or a section. */
  link?: Omit<HrefOptions, 'parent'> | undefined;
  testid?: string | undefined;
}

type Read =
  | { state: 'given'; label: string; parent: string | null }
  | { state: 'loading' }
  | { state: 'found'; label: string; parent: string | null }
  | { state: 'removed' }
  | { state: 'unreadable' };

export function EntityChip({ kind, identity, label, parent = null, removed = false, link, testid = 'entity-chip' }: EntityChipProps): React.ReactElement {
  const k = ENTITY_KINDS[kind];
  const [read, setRead] = useState<Read>(() => (removed ? { state: 'removed' }
    : label !== undefined ? { state: 'given', label, parent } : { state: 'loading' }));

  useEffect(() => {
    if (removed || label !== undefined || kind === 'scene') return;
    let live = true;
    fetch(`/api/entities/${encodeURIComponent(kind)}/${encodeURIComponent(identity)}`)
      .then(async (r) => {
        if (!live) return;
        if (r.status === 404) { setRead({ state: 'removed' }); return; }
        if (!r.ok) { setRead({ state: 'unreadable' }); return; }
        const body = await r.json() as { label: string; parent: string | null };
        if (live) setRead({ state: 'found', label: body.label, parent: body.parent });
      })
      .catch(() => { if (live) setRead({ state: 'unreadable' }); });
    return () => { live = false; };
  }, [kind, identity, label, removed]);

  const common = { 'data-kind': kind, 'data-identity': identity, 'data-testid': testid };
  if (read.state === 'removed') {
    return <span className="echip echip--removed" data-state="removed" {...common}><NavIcon name={k.icon} />{removedLabel(kind)}</span>;
  }
  if (read.state === 'unreadable') {
    return <span className="echip echip--unread" data-state="unreadable" role="status" {...common}><NavIcon name={k.icon} />Could not be read</span>;
  }
  if (read.state === 'loading') {
    return <span className="echip echip--loading" data-state="loading" aria-busy="true" {...common}><NavIcon name={k.icon} />{k.noun[0]}…</span>;
  }
  let href: string;
  try {
    href = hrefFor(kind, identity, { ...link, ...(read.parent === null ? {} : { parent: read.parent }) });
  } catch {
    // An identity the registry refuses is never a link (lib/entities.ts).
    return <span className="echip echip--unread" data-state="invalid" {...common}><NavIcon name={k.icon} />{read.label}</span>;
  }
  return (
    // The label ends in "…" where the chip is narrow, and the whole of it shows on hover — the title sits on the
    // element that cuts it, where a pointer over the words finds it. Where nothing can hover, it wraps instead
    // (look.css). The link's name is the whole label either way: the "…" is drawn, not spoken.
    <Link className="echip" href={href} data-state="linked" {...common}>
      <NavIcon name={k.icon} />
      <span className="echip__label" title={read.label}>{read.label}</span>
    </Link>
  );
}
