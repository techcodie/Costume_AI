/**
 * SCENE STUDIO'S TAB ROW — preview36 7052–7061: Characters, Cost Table,
 * Budget Calc, Tailors, Sizes, Moodboard, Shot Flow, Report, in the design's
 * words and order. A proposal for Ritik's review: Scene Studio is his, and
 * decision D6 ("skip for now") was his too.
 *
 * ── LINKS, NOT CLIENT TABS ──
 *
 * The design swaps eight screens inside the studio, each about one scene. The
 * content of every one is already a page of its own, for the production or the
 * script (design/README.md, "Inside Scene Studio — eight tabs"), so each tab
 * opens that page: for this production, and for the script on screen where the
 * page reads `?script=`. None is "current" here — the studio is none of the
 * eight — so none is drawn as current.
 *
 *   Characters   /characters              the production's cast, as cards
 *   Cost Table   /costume                 the costume workspace's costume table
 *   Budget Calc  /budget                  the budget plan (the Budget Calculator)
 *   Tailors      /projects/<id>/tailors   the workshops this production sent work to
 *   Sizes        /measurements            Sizes & Measurements
 *   Moodboard    /moodboards              the production's mood boards
 *   Shot Flow    /scene/flow              every character across every scene
 *   Report       /breakdown/print/scene   the scene costume sheet, to print
 *
 * The design's emoji marks are drawn as text glyphs, never a platform emoji:
 * 📏 and 📌 become the sidebar's own ◹ and ⌘, and its $ the app's ₹.
 *
 * ── A COUNT ONLY WHERE A REAL FIGURE IS CHEAP ──
 *
 * Characters and Sizes carry the production's count of characters: every one
 * but a name only an earlier reading of a script printed — the figure Sizes &
 * Measurements gives, and the bar of figures above gives for one script.
 * Tailors does
 * not — its page counts the workshops this production's requests went to, a
 * figure no cheap read gives — and the design's 3 / 4 / 3 are sample numbers.
 * A count that could not be read is not drawn at all, never drawn as 0.
 */
'use client';

import Link from 'next/link';

import { hrefFor } from '../lib/entities';
import { useShownScript, type ShownScript } from './ScriptCrumb';

export type SectionKey = 'characters' | 'cost' | 'budget' | 'tailors' | 'sizes' | 'moodboard' | 'flow' | 'report';

/** What a link is built from: the production, and the script on screen (null before any). */
export interface SectionWhere {
  projectId: string;
  scriptId: string | null;
}

const withScript = (path: string, scriptId: string | null): string => (
  scriptId === null ? path : `${path}?script=${encodeURIComponent(scriptId)}`
);

const SECTIONS: readonly {
  key: SectionKey;
  label: string;
  mark: string;
  href: (where: SectionWhere) => string;
  /** The figure beside the label, when there is a cheap, honest one. */
  count: 'characters' | null;
}[] = [
  { key: 'characters', label: 'Characters', mark: '♟', href: () => '/characters', count: 'characters' },
  { key: 'cost', label: 'Cost Table', mark: '▦', href: (w) => withScript('/costume', w.scriptId), count: null },
  { key: 'budget', label: 'Budget Calc', mark: '₹', href: (w) => withScript('/budget/plan', w.scriptId), count: null },
  { key: 'tailors', label: 'Tailors', mark: '✂', href: (w) => hrefFor('production', w.projectId, { view: 'tailors' }), count: null },
  { key: 'sizes', label: 'Sizes', mark: '◹', href: () => '/measurements', count: 'characters' },
  { key: 'moodboard', label: 'Moodboard', mark: '⌘', href: () => '/moodboards', count: null },
  { key: 'flow', label: 'Shot Flow', mark: '⎙', href: (w) => withScript('/scene/flow', w.scriptId), count: null },
  { key: 'report', label: 'Report', mark: '▢', href: (w) => withScript('/breakdown/print/scene', w.scriptId), count: null },
];

/** One tab's page, for the right column's quick actions, which open the same ones. */
export function sectionHref(key: SectionKey, where: SectionWhere): string {
  const section = SECTIONS.find((s) => s.key === key);
  if (section === undefined) throw new Error(`impossible: no Scene Studio section called ${key}`);
  return section.href(where);
}

export function SceneStudioSections({ projectId, initial, characters }: {
  projectId: string;
  /** The script the server rendered with; the row then follows the studio's announcements. */
  initial: ShownScript | null;
  /** The production's character count, or null when it could not be read. */
  characters: number | null;
}): React.ReactElement {
  const shown = useShownScript(initial);
  const where: SectionWhere = { projectId, scriptId: shown?.id ?? null };
  return (
    <nav className="sstudio-tabs no-print" aria-label="Scene Studio sections" data-testid="sstudio-tabs" data-script={where.scriptId ?? ''}>
      {SECTIONS.map((s) => (
        <Link key={s.key} className="sstudio-tabs__tab" href={s.href(where)} data-testid="sstudio-tab" data-tab={s.key}>
          <span className="sstudio-tabs__mark" aria-hidden="true">{s.mark}</span>
          <span data-testid="sstudio-tab-label">{s.label}</span>
          {s.count === 'characters' && characters !== null
            ? <span className="sstudio-tabs__count" data-testid="sstudio-tab-count">{characters}</span>
            : null}
        </Link>
      ))}
    </nav>
  );
}
