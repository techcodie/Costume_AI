/**
 * Draws the teacher's flag and glyph descriptors (lib/about-globe.ts) as SVG
 * elements: tag, attributes and children, each made by React — so his
 * drawings reach the page as elements, never as a markup string.
 */
import { createElement, Fragment } from 'react';

import type { SvgNode } from '../../lib/about-globe';

function draw(node: SvgNode, key: number): React.ReactElement {
  const [tag, attrs, children] = node;
  return createElement(tag, { ...attrs, key }, ...(children ?? []).map((c, i) => draw(c, i)));
}

export function SvgNodes({ nodes }: { nodes: readonly SvgNode[] }): React.ReactElement {
  return createElement(Fragment, null, ...nodes.map((n, i) => draw(n, i)));
}
