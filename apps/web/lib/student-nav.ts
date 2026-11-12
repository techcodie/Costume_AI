/**
 * THE STUDENTS WORKSPACE'S NAV INVENTORY — data, no React, for the same reason
 * `lib/nav.ts` is: it is read on the server. PageShell (a server component)
 * names a Students page in its breadcrumb, and a function exported from the
 * 'use client' StudentNav cannot be called from the server — doing so threw on
 * every Students subpage. StudentNav renders this list; nothing else should.
 */

interface NavItem {
  key: string;
  icon: string;
  name: string;
  href?: string;
  /** A live count shown beside the item, from /v1/students/overview. */
  count?: 'assignments' | 'unread';
}

/*
 * The design's groups and order (prototype parity, Prompt 9): Learn, Library,
 * Connect, Study — each design item first, then today's items in the group
 * they fit. Every item is built; none is SOON.
 */
export const STUDENT_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'LEARN',
    items: [
      { key: 'students', icon: '▦', name: 'Start here', href: '/students' },
      { key: 'student-assignments', icon: '▤', name: 'Assignments', href: '/students/assignments', count: 'assignments' },
      // The Students workspace's OWN study boards (0085), not the Designer's production boards.
      { key: 'student-moodboards', icon: '⌘', name: 'Moodboard', href: '/students/moodboards' },
      { key: 'student-scene', icon: '▧', name: 'Script Breakdown', href: '/scene' },
    ],
  },
  {
    label: 'LIBRARY',
    items: [
      { key: 'student-budgeting', icon: '₹', name: 'Budgeting', href: '/students/budgeting' },
      { key: 'student-patterns', icon: '▦', name: 'Patterns', href: '/students/patterns' },
      { key: 'student-prints', icon: '▦', name: 'Prints', href: '/students/prints' },
      { key: 'student-styles', icon: '▦', name: 'Styles', href: '/students/styles' },
      { key: 'student-closet', icon: '▦', name: 'Closet', href: '/students/closet' },
      { key: 'student-library', icon: '▧', name: 'Library', href: '/students/library' },
      { key: 'student-measurements', icon: '📏', name: 'Sizes & Measurements', href: '/measurements/specs' },
    ],
  },
  {
    label: 'CONNECT',
    items: [
      { key: 'student-community', icon: '◎', name: 'Community', href: '/students/community' },
      { key: 'student-chat', icon: '◎', name: 'Chat', href: '/students/chat', count: 'unread' },
      { key: 'student-design-requests', icon: '✎', name: 'Design Requests', href: '/design-requests' },
      { key: 'student-feedback', icon: '💬', name: 'Instructor Feedback', href: '/students/feedback' },
    ],
  },
  {
    label: 'STUDY',
    items: [
      { key: 'student-laws', icon: '§', name: 'Fashion Laws', href: '/students/laws' },
      { key: 'student-glossary', icon: '📖', name: 'Glossary', href: '/students/glossary' },
      { key: 'student-costume', icon: '🧵', name: 'Costume Workspace', href: '/costume' },
      { key: 'student-embroidery', icon: '❋', name: 'Embroidery Studio', href: '/embroidery' },
      { key: 'student-merchandise', icon: '👕', name: 'Movie Merch', href: '/merchandise' },
    ],
  },
];

/** A Students item's name by key, for the page breadcrumb. */
export function studentItemName(key: string): string | undefined {
  return STUDENT_GROUPS.flatMap((g) => g.items).find((i) => i.key === key)?.name;
}
