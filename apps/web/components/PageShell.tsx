/**
 * ONE PAGE SHELL, FOR THE EIGHTEEN ROUTES THAT HAVE CHROME.
 *
 * ── WHAT THIS IS NOT FIXING ──
 *
 * It is not fixing inconsistent padding, because there was none. Measured
 * across `apps/web/app` before this file existed:
 *
 *     18  <div className="shell"
 *     18  <main className="main"
 *     18  <header className="page-head">
 *
 * with one CSS rule behind each (`globals.css:95`, `:96`, `:191`), one
 * responsive override, and no per-page override anywhere. The eighteen pages
 * already agreed exactly.
 *
 * What they did not have is ONE PLACE TO CHANGE. Eighteen copies of the same
 * ten lines means the nineteenth page is written by copying the eighteenth, and
 * a change to the chrome is eighteen edits of which seventeen can be forgotten.
 * That is the whole claim here, and it is smaller than "the pages disagreed".
 *
 * ── WHAT IT OWNS ──
 *
 * The `shell` flex row, the `Sidebar`, the `DevBanner`, the `page-head` region
 * and the `main` content column. A change to the chrome is now one edit.
 *
 * ── WHAT IT DELIBERATELY DOES NOT OWN ──
 *
 *   THE FOUR PRINT SURFACES. `/breakdown/print`,
 *   `/breakdown/print/character`, `/measurements/specs/[id]/print` and the
 *   costume sheet are designed to go on paper. They must never acquire a
 *   sidebar, so they do not use this and must not be moved onto it. They share
 *   `NoSessionPrint` instead, which refuses WITHOUT rendering a password field
 *   — a sheet meant for printing must not put one on paper.
 *
 *   `/`. A six-line redirect to `/scene` with no chrome and no session branch.
 *
 *   THE CRUMB'S CONTENT. It is a prop, not a computed value, because it carries
 *   real per-page state: `NOT SIGNED IN`, `COULD NOT BE READ`, `NO SCRIPT YET`,
 *   a draft count. `/dashboard` and `/summary` each carry a recorded comment
 *   explaining that the crumb must not contradict the panel below it — the
 *   summary crumb once read NO SCRIPT YET directly above "This is a failed
 *   request, not a statement about your scripts". A shell that computed the
 *   crumb would have to know every page's failure modes, and would get that
 *   wrong in exactly the way those comments were written to prevent.
 *
 *   THE SIDEBAR'S `?script=` CARRYING. `Sidebar` builds it from the current URL
 *   on each render, so it follows a draft switch without the nav being told.
 *   Passing `active` through changes nothing about that.
 *
 * ── WHY THIS IS ALLOWED NOW, HAVING BEEN FORBIDDEN ──
 *
 * `apps/web/README.md` says, under "Do NOT extract a shared component library
 * yet": a design system abstracted from a single example encodes that one
 * example's accidents as rules — "copy a pattern into your page and let the
 * real second and third use cases show where the seam is". It rests on the
 * stated condition "One page is built", and asks for the second and third use
 * case before extracting.
 *
 * There are eighteen. The condition is SATISFIED, not overridden, and the seam
 * it asked us to wait for is visible: eighteen identical copies with zero
 * divergence is the clearest possible evidence of where the shared thing is.
 *
 * This is a SHARED SURFACE under CLAUDE.md. Changing what it renders moves
 * eighteen screens at once.
 */
import { DemoBanner } from './DemoBanner';
import { DevBanner } from './DevBanner';
import { Sidebar } from './Sidebar';
import { ThemeSwitch } from './ThemeSwitch';

export function PageShell({ active, title, crumb, children }: {
  /** The nav key this route lights up. Matched by `Sidebar` against its own
   *  inventory in `lib/nav.ts`. */
  active: string;
  /** The `<h1>`. A node, not a string: every page emphasises part of its own
   *  title (`Production <em>Houses</em>`). */
  title: React.ReactNode;
  /** Per-page state, never computed here. See the note above. */
  crumb: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="shell">
      <Sidebar active={active} />
      <main className="main">
        {/* GLOBAL, AND NOT WEAKENED. The shim announces itself on every page
            or it is a lie on the ones it does not. It renders null unless the
            server says the shim is live, so it costs a production build
            nothing. */}
        <DevBanner />
        {/* GLOBAL FOR THE SAME REASON. An org filled by scripts/seed-demo.mts
            says so on every page or it is a lie on the ones it does not. Reads
            orgs.source from the server and renders null for every real org. */}
        <DemoBanner />
        <header className="page-head">
          <h1 className="page-head__title">{title}</h1>
          <div className="page-head__crumb">{crumb}</div>
          {/* GLOBAL, for the same reason the two banners above are: a switch
              that exists on some pages and not others sends somebody hunting
              for it. It is here rather than in `Sidebar` because the print
              routes do not use `PageShell` — and a sheet meant for a tailor's
              hands must not carry a theme toggle. */}
          <ThemeSwitch />
        </header>
        {children}
      </main>
    </div>
  );
}
