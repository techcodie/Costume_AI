/**
 * WHERE THE ACCOUNT FORM SENDS THE BROWSER (components/AccountForm.tsx,
 * `destinationAfterAccount`). A `?next=` that a browser reads as another site
 * must land on `/`, never on that site: `/\host` passes a "starts with one
 * slash, not two" test and is read by every browser as `//host`.
 */
import { describe, expect, it } from 'vitest';

import { destinationAfterAccount } from '../components/AccountForm';

describe('destinationAfterAccount', () => {
  it('keeps a path on this site, with its query and anchor', () => {
    expect(destinationAfterAccount('/scene?script=abc#frame-3')).toBe('/scene?script=abc#frame-3');
    expect(destinationAfterAccount('/characters')).toBe('/characters');
  });

  it('sends anything that is not a path on this site home', () => {
    for (const next of ['/\\evil.example', '/\\/evil.example', '//evil.example', 'https://evil.example/', 'javascript:alert(1)', '']) {
      expect(destinationAfterAccount(next), next).toBe('/');
    }
    expect(destinationAfterAccount(null)).toBe('/');
  });
});
