/**
 * lib/node-text.ts: the words a page's title node says, which the breadcrumb compares with its crumbs.
 */
import { createElement, Fragment } from 'react';
import { describe, expect, it } from 'vitest';

import { textOfNode } from '../lib/node-text';

describe('textOfNode', () => {
  it('reads a title with an emphasised word as one line', () => {
    // <>Costume <em>Workspace</em></>
    expect(textOfNode(createElement(Fragment, null, 'Costume ', createElement('em', null, 'Workspace')))).toBe('Costume Workspace');
  });

  it('reads through a component to the children it is given', () => {
    const Words = ({ children }: { children?: React.ReactNode }): React.ReactElement => createElement('span', null, children);
    expect(textOfNode(createElement(Words, null, 'Tailor ', createElement('em', null, 'Requests')))).toBe('Tailor Requests');
  });

  it('collapses white space and says nothing for nothing', () => {
    expect(textOfNode(['  Production ', createElement('em', null, ' Houses '), null, false])).toBe('Production Houses');
    expect(textOfNode(null)).toBe('');
    expect(textOfNode(undefined)).toBe('');
    expect(textOfNode(true)).toBe('');
  });

  it('reads numbers as words', () => {
    expect(textOfNode(['Week ', 3])).toBe('Week 3');
  });
});
