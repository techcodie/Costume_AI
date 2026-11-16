/**
 * The web's copy of a scene's stable key is the API's, on every kind of scene.
 * Both are imported here and asked the same questions: a parsed scene with its
 * fingerprint, a merged one, an added one, and a parsed one with none.
 */
import { expect, test } from '@playwright/test';

import { breakdownKeyOf as api } from '../../api/src/breakdown/keys';
import { breakdownKeyOf as web } from '../lib/scene-keys';

test('the web derives a scene key exactly as the API does', () => {
  const cases = [
    { id: '7d2f0d4e-1111-4c4c-9c9c-000000000001', fingerprint: 'f00dfeed' },
    { id: 'm:0123456789abcdef', fingerprint: 'ignored-for-merged' },
    { id: 'a:12' },
    { id: '7d2f0d4e-1111-4c4c-9c9c-000000000002' },
  ];
  expect(cases.map(web)).toEqual(cases.map(api));
  // Non-vacuous: the parsed case is really re-keyed, not passed through.
  expect(web(cases[0] as { id: string; fingerprint: string })).toBe('p:f00dfeed');
});
