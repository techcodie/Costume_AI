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
}

export const STUDENT_GROUPS: { label: string; items: NavItem[] }[] = [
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
  return STUDENT_GROUPS.flatMap((g) => g.items).find((i) => i.key === key)?.name;
}
