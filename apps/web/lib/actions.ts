/**
 * VERBS YOU CAN START FROM ⌘K (Update 5, Prompt 15c; D54).
 *
 * Each action declares the roles that may use it — the accounts' personas
 * (lib/roles.ts, Prompt 6) — and is hidden from everyone else: offering a
 * production house "Upload a script" would be a door that refuses them.
 *
 * Most actions open a page; "Measure <character>" and "Open <character>'s
 * body" are made per character, from the characters a search found, so they
 * always name a real character. Book a call and Email our team open the
 * floating helper on that question; Switch theme steps to the next theme.
 */
import { hrefFor } from './entities';
import { THEMES, applyTheme, currentTheme } from './themes';
import type { RoleKey } from './roles';

export type ActionRun = { kind: 'go'; href: string } | { kind: 'helper'; question: string } | { kind: 'theme' };

export interface PaletteAction {
  key: string;
  label: string;
  /** The words a person might type for it, beside its label. */
  words: string;
  roles: readonly RoleKey[];
  run: ActionRun;
}

const EVERYONE: readonly RoleKey[] = ['production', 'designer', 'tailor', 'freelancer', 'cast', 'crew', 'director', 'student'];
const STUDIO: readonly RoleKey[] = ['designer'];

/** The event the floating helper listens for (components/CostumeAiHelper.tsx). */
export const HELPER_ASK_EVENT = 'costumeai:helper-ask';

export const ACTIONS: readonly PaletteAction[] = [
  { key: 'new-production', label: 'New production', words: 'create add project film', roles: STUDIO, run: { kind: 'go', href: '/projects/new' } },
  { key: 'upload-script', label: 'Upload a script', words: 'screenplay parse import', roles: STUDIO, run: { kind: 'go', href: '/scene' } },
  { key: 'tailor-request', label: 'Send a tailor request', words: 'workshop tailor new request', roles: STUDIO, run: { kind: 'go', href: '/tailor-requests?new=1' } },
  { key: 'new-moodboard', label: 'New moodboard', words: 'board references create', roles: STUDIO, run: { kind: 'go', href: '/moodboards' } },
  { key: 'post-lead', label: 'Post a lead', words: 'gig hire freelancer job', roles: ['designer', 'production'], run: { kind: 'go', href: '/gigs?tab=leads&post=1' } },
  { key: 'proposal', label: 'Prepare a proposal', words: 'pitch house quote', roles: STUDIO, run: { kind: 'go', href: '/designer/proposal' } },
  { key: 'book-call', label: 'Book a call', words: 'schedule meeting help', roles: EVERYONE, run: { kind: 'helper', question: 'Schedule a call' } },
  { key: 'email-team', label: 'Email our team', words: 'mail help support', roles: EVERYONE, run: { kind: 'helper', question: 'Email our team' } },
  { key: 'switch-theme', label: 'Switch theme', words: 'colour color dark light look', roles: EVERYONE, run: { kind: 'theme' } },
];

/** The actions one character offers, from a search result naming them. */
export function characterActions(character: { id: string; label: string }): PaletteAction[] {
  return [
    {
      key: `measure:${character.id}`, label: `Measure ${character.label}`, words: 'measurements sizes', roles: STUDIO,
      run: { kind: 'go', href: hrefFor('character', character.id, { view: 'measurements' }) },
    },
    {
      key: `body:${character.id}`, label: `Open ${character.label}’s body`, words: 'body figure fitting', roles: STUDIO,
      // The Body view lives on the character's "Measurements & body" tab (Prompt 14c).
      run: { kind: 'go', href: hrefFor('character', character.id, { view: 'measurements' }) },
    },
  ];
}

/** What this person may start: an action whose roles do not include theirs is not shown at all. */
export function actionsFor(persona: string | null, actions: readonly PaletteAction[] = ACTIONS): PaletteAction[] {
  // A studio member with no persona recorded yet is the designer the studio was made for (Prompt 6's default).
  const role = (persona ?? 'designer') as RoleKey;
  return actions.filter((a) => a.roles.includes(role));
}

/** Step to the next theme in the app’s own list (lib/themes.ts). */
export function nextTheme(): void {
  const at = THEMES.findIndex((t) => t.key === currentTheme());
  const next = THEMES[(at + 1) % THEMES.length];
  if (next !== undefined) applyTheme(next.key);
}
