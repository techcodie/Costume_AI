'use client';

/**
 * A HEAD'S ACTION SLOT — preview36 puts a screen's one action in its head
 * (`.u-head`'s button: Billing's "＋ New purchase bill", "＋ New sales bill" …),
 * while the app keeps that action's state with the form it opens, further down
 * the page. This lets the form's own toggle render up in the head without
 * moving the form's state: `HeadSlot` marks the place, `InHeadSlot` portals its
 * children into it.
 *
 * Where no slot is on the page (the same form rendered on another screen), the
 * children render where they are, as before — the old behaviour is the default.
 * Nothing renders until mounted, so the toggle never flashes in the wrong place.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export function HeadSlot({ id }: { id: string }): React.ReactElement {
  return <div id={id} className="pvo-slot" />;
}

export function InHeadSlot({ id, children }: { id: string; children: React.ReactNode }): React.ReactElement | null {
  const [target, setTarget] = useState<HTMLElement | null | undefined>(undefined);
  useEffect(() => { setTarget(document.getElementById(id)); }, [id]);
  if (target === undefined) return null;
  return target === null ? <>{children}</> : createPortal(children, target);
}
