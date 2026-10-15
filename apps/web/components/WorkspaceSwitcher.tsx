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

import Link from 'next/link';

export function WorkspaceSwitcher({ active }: { active: 'designer' | 'students' }): React.ReactElement {
  return (
    <div className="workspace-switcher" role="tablist" aria-label="Workspace">
      <Link
        href="/scene"
        role="tab"
        aria-selected={active === 'designer'}
        className={`workspace-switcher__option${active === 'designer' ? ' is-active' : ''}`}
        data-testid="workspace-switch-designer"
      >
        Designer
      </Link>
      <Link
        href="/students"
        role="tab"
        aria-selected={active === 'students'}
        className={`workspace-switcher__option${active === 'students' ? ' is-active' : ''}`}
        data-testid="workspace-switch-students"
      >
        Students
      </Link>
    </div>
  );
}
