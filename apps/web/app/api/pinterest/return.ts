/**
 * Where the Pinterest callback sends a person back to, by NAME. A fixed list, so a return address can never be
 * supplied from outside: the start route keeps the name, the callback looks it up here.
 */
export const PINTEREST_RETURN_COOKIE = 'pinterest_return';

const RETURNS: Readonly<Record<string, string>> = {
  /** Sir's Pinterest mood board (components/commerce/PinterestBoards.tsx). */
  board: '/designer/moodboards',
};

/** The page for a return name, or null when the name is not one of ours. */
export function pinterestReturn(name: string | null | undefined): string | null {
  if (name === null || name === undefined) return null;
  return Object.prototype.hasOwnProperty.call(RETURNS, name) ? RETURNS[name] ?? null : null;
}
