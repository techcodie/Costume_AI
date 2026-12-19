/**
 * A PRINT PAGE REACHED FROM A MAILED LINK, BY SOMEBODY ALREADY SIGNED IN (0233 review).
 *
 * The session cookies are sameSite strict, so a link clicked in webmail arrives
 * without them and the page says "not signed in" to a person who is. A link on
 * the page itself is a same-site navigation and carries them, so the refusal
 * offers one back to the same page — and the sign-in page, reached signed in,
 * offers the way on instead of a dead end.
 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { NoSessionPrint } from '../components/StatePanels';
import { sameSitePath } from '../lib/next-path';

// The unit run compiles JSX the classic way (the app's tsconfig leaves JSX to Next), which calls a global React.
(globalThis as { React?: typeof React }).React = React;

const PAGE = '/breakdown/approvals/0f3c2b1a-1111-4222-8333-444455556666';

describe('NoSessionPrint with the page it refused', () => {
  it('links straight back to the same page — a same-site click carries the session a mail link withheld', () => {
    const html = renderToStaticMarkup(React.createElement(NoSessionPrint, { what: 'this breakdown', next: PAGE }));
    expect(html).toContain('data-testid="print-no-session"');
    expect(html).toMatch(new RegExp(`<a [^>]*href="${PAGE}"[^>]*data-testid="print-reopen-link"[^>]*>Open this page again</a>`));
    // And still the way to sign in, for a person who is not.
    expect(html).toContain(`href="/sign-in?next=${encodeURIComponent(PAGE)}"`);
  });

  it('offers neither without a page to return to, exactly as before', () => {
    const html = renderToStaticMarkup(React.createElement(NoSessionPrint, { what: 'this label' }));
    expect(html).not.toContain('print-reopen-link');
    expect(html).not.toContain('/sign-in');
  });
});

describe('sameSitePath', () => {
  it('keeps a path on this site, with its query', () => {
    expect(sameSitePath(PAGE)).toBe(PAGE);
    expect(sameSitePath('/breakdown/print?script=a1')).toBe('/breakdown/print?script=a1');
  });

  it('refuses anything that would leave the site, however it is spelled', () => {
    for (const next of ['//elsewhere.test/x', '/\\elsewhere.test/x', 'https://elsewhere.test/', 'javascript:alert(1)', 'breakdown', '', undefined]) {
      expect(sameSitePath(next), String(next)).toBeNull();
    }
  });
});
