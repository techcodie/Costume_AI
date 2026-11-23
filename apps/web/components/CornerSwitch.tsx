/**
 * THE WORKSPACE CORNER BUTTON (preview22 CSS 5269) — the ochre pill at the
 * right end of the breadcrumb row inside the Students workspace: "Designer
 * Workspace", to Designer House. Below 767px only its icon shows; its
 * accessible name stays whole.
 *
 * NOT ON DESIGNER PAGES (navigation as preview36, 23 November 2026). preview36
 * removed the floating Students button ("it lives in the designer's sidebar",
 * design 16765) and then the Students item from the designer's list too —
 * "Students Workspace only for student login" (16774–16777). A student signs
 * in to the workspace, and its pages are in a student's own sidebar (Learn,
 * Library, My work), so PageShell draws this only inside the workspace. The
 * `designer` value still renders the Students pill, so a caller's type is
 * unchanged.
 *
 * NOT FIXED. preview22 fixed it over the Menu bar's right end, where Prompt
 * 2b also puts Search and Help; fixed, it covered them and the banner line,
 * and the bar could not keep to one row at 1440px. It sits at the right end
 * of the breadcrumb row instead, one line lower, and covers nothing.
 *
 * White on #9c6c1f is 4.59:1; the design's lighter ochre fails AA with white.
 */
import Link from 'next/link';

import { NavIcon } from './NavIcon';

export function CornerSwitch({ workspace }: { workspace: 'designer' | 'students' }): React.ReactElement {
  const toStudents = workspace === 'designer';
  const label = toStudents ? 'Students Workspace' : 'Designer Workspace';
  return (
    <Link
      /* Designer House, the designer's home: Production Home (/dashboard) is its tab, and nobody's landing. */
      href={toStudents ? '/students' : '/designer'}
      className="corner-switch"
      data-testid={toStudents ? 'workspace-switch-students' : 'workspace-switch-designer'}
      aria-label={label}
    >
      <NavIcon name={toStudents ? 'students' : 'designer'} />
      <span className="corner-switch__label">{label}</span>
    </Link>
  );
}
