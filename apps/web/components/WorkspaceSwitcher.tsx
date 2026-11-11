/**
 * Two workspaces, one product. "Students" was one of the six workspace tabs
 * cut from the prototype (see Sidebar.tsx's own header) because it was
 * vapourware — a tab with nothing real behind it. This is the real version:
 * a plain navigation choice between the existing Designer surface and the
 * new Students one, not a second account type or a permissions boundary.
 * There is no `student` role in `memberships.role`
 * (`'owner' | 'admin' | 'designer' | 'viewer'`, packages/db/src/schema.ts) —
 * changing that check constraint is Ritik's call, not this phase's, so
 * "Students" is a presentation a signed-in user switches into, not an
 * authorization tier. Anyone who can reach the Designer workspace can reach
 * this one, and vice versa.
 */
'use client';

import { useRef } from 'react';
import Link from 'next/link';

/**
 * Phase 44: `role="tab"` makes a real promise to assistive tech -- the WAI
 * -ARIA tabs pattern's own left/right arrow key navigation between tabs --
 * that neither link here kept. Confirmed by real keyboard testing before
 * fixing anything: focusing one tab and pressing ArrowRight left focus
 * exactly where it was; only plain Tab moved between them. The fix is
 * "manual activation" (arrow moves FOCUS only; Enter/Space, native link
 * behaviour, still navigates) rather than auto-navigating on arrow press --
 * each option here is a full page navigation, not an in-page panel swap, so
 * moving away from the current page on a bare arrow key would be a worse
 * surprise than the missing navigation is.
 */
const ORDER = ['designer', 'students'] as const;

export function WorkspaceSwitcher({ active }: { active: 'designer' | 'students' }): React.ReactElement {
  const refs = useRef<(HTMLAnchorElement | null)[]>([]);

  const onKeyDown = (event: React.KeyboardEvent, index: number): void => {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % ORDER.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + ORDER.length) % ORDER.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ORDER.length - 1;
    else return;
    event.preventDefault();
    refs.current[next]?.focus();
  };

  /*
   * ONE LINE ON WHAT EACH WORKSPACE IS. "Designer" and "Students" are two
   * words a first-time user has to guess the meaning of, and the guess decides
   * which half of the product they think they are in. Each tab points at its
   * line with aria-describedby, so the explanation is heard as well as seen.
   */
  return (
    <>
    <div className="workspace-switcher" role="tablist" aria-label="Workspace">
      <Link
        ref={(el) => { refs.current[0] = el; }}
        href="/scene"
        role="tab"
        aria-selected={active === 'designer'}
        className={`workspace-switcher__option${active === 'designer' ? ' is-active' : ''}`}
        data-testid="workspace-switch-designer"
        aria-describedby="workspace-about-designer"
        onKeyDown={(e) => onKeyDown(e, 0)}
      >
        Designer
      </Link>
      <Link
        ref={(el) => { refs.current[1] = el; }}
        href="/students"
        role="tab"
        aria-selected={active === 'students'}
        className={`workspace-switcher__option${active === 'students' ? ' is-active' : ''}`}
        data-testid="workspace-switch-students"
        aria-describedby="workspace-about-students"
        onKeyDown={(e) => onKeyDown(e, 1)}
      >
        Students
      </Link>
    </div>
    <dl className="workspace-switcher__about" data-testid="workspace-about">
      <div><dt>Designer</dt><dd id="workspace-about-designer">break down a script and plan a real production</dd></div>
      <div><dt>Students</dt><dd id="workspace-about-students">learn the same workflow with a library and study boards</dd></div>
    </dl>
    </>
  );
}
