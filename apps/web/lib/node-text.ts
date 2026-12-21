/**
 * The words a title node says, as plain text: `<>Costume <em>Workspace</em></>` says "Costume Workspace".
 *
 * Read from the element tree a page passes, never rendered: a component inside it (a `<W>` live-editing text) is read
 * through its children, which is what it draws unless its words were typed over. Anything else (a promise, a portal)
 * says nothing here.
 */
import { isValidElement, type ReactNode } from 'react';

export function textOfNode(node: ReactNode): string {
  const walk = (n: ReactNode): string => {
    if (n === null || n === undefined || typeof n === 'boolean') return '';
    if (typeof n === 'string' || typeof n === 'number' || typeof n === 'bigint') return String(n);
    if (Array.isArray(n)) return n.map((c: ReactNode) => walk(c)).join('');
    if (isValidElement<{ children?: ReactNode }>(n)) return walk(n.props.children);
    return '';
  };
  return walk(node).replace(/\s+/g, ' ').trim();
}
