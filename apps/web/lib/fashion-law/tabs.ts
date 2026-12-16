/**
 * The Fashion Law Library's five tabs and their addresses (sir, 16 December 2026: his `TABS` and `HASH`).
 *
 * A tab is a place a link can name: /fashion-law#glossary opens the Glossary, and the browser's back button
 * returns to the tab before. The address is his, word for word; an address he does not use opens nothing new.
 */
import { LAW_TABS } from './design-data';

export type LawTab = 'lib' | 'file' | 'protect' | 'gloss' | 'saved';

/** His `HASH`: each tab's address after the `#`. */
export const LAW_TAB_HASH: Readonly<Record<LawTab, string>> = {
  lib: 'library', file: 'file-a-design', protect: 'protect', gloss: 'glossary', saved: 'saved',
};

const isTab = (key: string): key is LawTab => Object.prototype.hasOwnProperty.call(LAW_TAB_HASH, key);

export interface LawTabEntry { readonly key: LawTab; readonly name: string; readonly hash: string }

/** His five tabs, in his order, with his names (design-data's LAW_TABS) and his addresses. */
export const LAW_TAB_LIST: readonly LawTabEntry[] = LAW_TABS.map(([key, name]) => {
  if (!isTab(key)) throw new Error(`sir's file names a tab this page does not draw: ${key}`);
  return { key, name, hash: LAW_TAB_HASH[key] };
});

/** The tab his page opens on when the address names none. */
export const LAW_FIRST_TAB: LawTab = 'lib';

/** The tab an address names ("#glossary" or "glossary"), or null when it names none of his. */
export function tabOfHash(hash: string): LawTab | null {
  const bare = hash.replace(/^#/, '');
  return LAW_TAB_LIST.find((t) => t.hash === bare)?.key ?? null;
}
