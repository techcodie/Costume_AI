/**
 * The Students workspace's own navigation — deliberately NOT the Designer
 * `Sidebar` with new labels. Grouped Learn / Library / Connect / Study
 * rather than Designer's Workspace / Production / Inspiration, because a
 * costume-design student is asking different questions of the same
 * product ("where do I learn", "where are my references") than a working
 * designer is ("where do I cost this", "where do I send this to a
 * tailor").
 *
 * Every BUILT item here points at a REAL, EXISTING route — this file adds
 * no new pages of its own except `/students` itself. Where no real,
 * honest destination exists yet (an assignment/course system, a blank
 * -scene or idea-pool creator), the item is SOON/disabled, the exact same
 * convention `Sidebar.tsx` already established: reduced opacity,
 * `cursor: not-allowed`, a mono SOON tag, `aria-disabled`, no `href`. A
 * student seeing the shape of what is coming is not the same thing as a
 * student being told something exists that does not.
 */
'use client';

import Link from 'next/link';

import { NavIcon } from './NavIcon';
import { NavFrame, SearchButton } from './Sidebar';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

interface NavItem {
  key: string;
  icon: string;
  name: string;
  href?: string;
}

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'LEARN',
    items: [
      // `/students` itself. It highlighted nothing — every route lights up
      // exactly one item, including the workspace's own front page.
      { key: 'students', icon: '▦', name: 'Start here', href: '/students' },
      { key: 'student-assignments', icon: '▤', name: 'Assignments' },
      {
        key: 'student-scene', icon: '▧', name: 'Script Breakdown', href: '/scene',
      },
    ],
  },
  {
    label: 'LIBRARY',
    items: [
      // The real entry point (Phase 43): categorised reference images, cast
      // & costumes, design requests and merch collections, all read from the
      // SAME calls the pages below already make — see its own header.
      { key: 'student-library', icon: '▧', name: 'Library', href: '/students/library' },
      // The Students workspace's OWN boards (0085): study boards about a
      // question, with a brief, keywords, a palette and sources — not the
      // Designer's production boards at /moodboards, which a student reached
      // through this item until study boards existed.
      { key: 'student-moodboards', icon: '⌘', name: 'Moodboards', href: '/students/moodboards' },
      { key: 'student-measurements', icon: '📏', name: 'Sizes & Measurements', href: '/measurements/specs' },
    ],
  },
  {
    label: 'STUDY',
    items: [
      { key: 'student-costume', icon: '🧵', name: 'Costume Workspace', href: '/costume' },
      { key: 'student-embroidery', icon: '❋', name: 'Embroidery Studio', href: '/embroidery' },
      { key: 'student-merchandise', icon: '👕', name: 'Movie Merch', href: '/merchandise' },
      // Repository-backed reference content (Phase 43), not an invented
      // tutorial — see its own header for exactly where the words come from.
      { key: 'student-glossary', icon: '📖', name: 'Glossary', href: '/students/glossary' },
    ],
  },
  {
    label: 'CONNECT',
    items: [
      { key: 'student-design-requests', icon: '✎', name: 'Design Requests', href: '/design-requests' },
      { key: 'student-feedback', icon: '💬', name: 'Instructor Feedback' },
    ],
  },
];

/** A Students item's name by key, for the page breadcrumb. */
export function studentItemName(key: string): string | undefined {
  return GROUPS.flatMap((g) => g.items).find((i) => i.key === key)?.name;
}

export function StudentNav({ active }: { active: string }): React.ReactElement {
  return (
    <NavFrame label="Students workspace sections">
      <div className="nav__head">
        <div className="nav__wordmark">Costume<span>AI</span></div>
        <div className="nav__rule-row">
          <span className="nav__dash" />
          <span className="nav__version">ATELIER · STUDENTS</span>
        </div>
        <WorkspaceSwitcher active="students" />
        <SearchButton />
      </div>

      {/* Phase 46: see Sidebar.tsx's identical comment -- the same
          unlabeled-nav-nested-in-a-labeled-aside gap, confirmed by the
          same real accessibility-tree snapshot. */}
      <nav className="nav__groups" aria-label="Students sections">
        {GROUPS.map((group) => (
          <div key={group.label} className="nav__group">
            <div className="nav__group-label">
              <span>{group.label}</span>
              <span className="nav__group-rule" />
            </div>
            {group.items.map((item) => {
              const built = item.href !== undefined;
              if (!built) {
                return (
                  <div
                    key={item.key}
                    className="nav__item is-disabled"
                    aria-disabled="true"
                    data-testid={`student-nav-${item.key}`}
                    data-built="false"
                    data-tip={`${item.name} — not built yet`}
                  >
                    <span className="nav__icon" aria-hidden="true"><NavIcon name={item.key} /></span>
                    <span>{item.name}</span>
                    <span className="nav__soon">SOON</span>
                  </div>
                );
              }
              return (
                <Link
                  key={item.key}
                  href={item.href as string}
                  className={`nav__item${active === item.key ? ' is-active' : ''}`}
                  data-testid={`student-nav-${item.key}`}
                  data-built="true"
                  data-tip={item.name}
                  aria-current={active === item.key ? 'page' : undefined}
                >
                  <span className="nav__icon" aria-hidden="true"><NavIcon name={item.key} /></span>
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        ))}

        <div className="nav__status">
          <div className="nav__status-head">
            <span className="nav__status-dot" />
            <span>STUDENTS WORKSPACE</span>
          </div>
          <div className="nav__status-body">
            <b>New.</b> The navigation above reuses the same real tools the Designer
            workspace already has — nothing here is a separate copy. Assignments,
            courses and instructor feedback are not built yet; the items above say so
            rather than showing invented ones.
          </div>
        </div>
      </nav>
    </NavFrame>
  );
}
