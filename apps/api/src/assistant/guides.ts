/**
 * THE APP'S OWN HELP AS LIBRARY NOTES — sir's "app guide" items. Each page of the help (help/guides.generated.ts
 * PAGES) that has a guide becomes one note: its name the title, its purpose, about and steps the text, one sentence
 * to a line. A page the help lists with no guide written for it has nothing to say and gives no note; a guide with
 * no page in the list has no address to place it under, and gives none either.
 *
 * Imported by `POST /v1/admin/cms/assistant/import-guides`; app.cms_assistant_guides_import finds each again by
 * `source`, so importing twice adds nothing.
 */
import { GUIDES, PAGES } from '../help/guides.generated.js';
import { split } from './engine.js';

export interface GuideNote { source: string; title: string; text: string; href: string; passages: string[] }

/** A sentence that ends as one: a full stop added when the guide's line has no mark of its own. */
function sentence(s: string): string {
  const t = s.trim();
  return /[.!?]["'”’)]*$/.test(t) ? t : `${t}.`;
}

export function guideNotes(): GuideNote[] {
  const notes: GuideNote[] = [];
  for (const page of PAGES) {
    const guide = GUIDES[page.key];
    if (guide === undefined) continue;
    const text = [guide.purpose, guide.about, ...guide.steps].map((s) => s.trim()).filter((s) => s !== '').map(sentence).join('\n');
    notes.push({ source: `guide:${page.key}`, title: page.name, text, href: page.href, passages: split(text) });
  }
  return notes;
}
