'use client';

/**
 * THE SIDEBAR'S CARE BUTTON AND LINE (preview36 `.sb-care`, `.sb-mail`,
 * `ensure34`) — Update 5, Prompt 12.
 *
 * A round button at the end of the brand row that opens the care strip's
 * popover (`openCare`), and under the brand the line "✉ <Costume designer
 * help>", read from the same platform settings as the popover (`useCare`), so
 * the two cannot disagree. The button is preview36's white circle with its
 * headphone, drawn as the Fluent colour icon (the look as preview36 draws it,
 * 23–24 November 2026); the line's envelope is the design's text glyph.
 *
 * Nothing is drawn where the strip is not (signed out, the Students
 * workspace); a guest has it too, since their token reaches Customer care
 * (preview36 completion). A failed read draws the button, which opens a
 * popover that says so, and no line.
 */
import { openCare } from '../lib/care';
import { useCare } from './CareContext';
import { FluentIcon } from './FluentIcon';

export function SidebarCareButton(): React.ReactElement | null {
  const care = useCare();
  if (care.status === 'off') return null;
  return (
    <button type="button" className="sidebar__care" aria-label="Customer care" title="Customer care" data-testid="sidebar-care" onClick={openCare}>
      <FluentIcon name="headphone" size={16} />
    </button>
  );
}

export function SidebarCareLine(): React.ReactElement | null {
  const care = useCare();
  if (care.status !== 'ready') return null;
  return (
    <p className="sidebar__care-mail" data-testid="sidebar-care-mail">
      <span aria-hidden="true">✉ </span>
      <a href={`mailto:${care.contacts.emailDesigner}`}>{care.contacts.emailDesigner}</a>
    </p>
  );
}
