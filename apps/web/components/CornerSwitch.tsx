/**
 * THE WORKSPACE CORNER BUTTON (preview22 CSS 5269) — the ochre pill at the top
 * right of every page: "Students Workspace" on Designer pages, "Designer
 * Workspace" inside the Students workspace. Below 767px only its icon shows;
 * its accessible name stays whole.
 *
 * preview25 removed it for designers, because its students sign in on their
 * own. Ours do not — there is one sign-in and one org — so the way between
 * the two workspaces stays (Update 3, amendment d to Prompt 2b).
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
      href={toStudents ? '/students' : '/dashboard'}
      className="corner-switch"
      data-testid={toStudents ? 'workspace-switch-students' : 'workspace-switch-designer'}
      aria-label={label}
    >
      <NavIcon name={toStudents ? 'students' : 'designer'} />
      <span className="corner-switch__label">{label}</span>
    </Link>
  );
}
