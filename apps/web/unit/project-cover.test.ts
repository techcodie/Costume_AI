import { describe, expect, it } from 'vitest';

import { coverStatus } from '../lib/project-cover';
import { PROJECT_STATUS_LABEL } from '../lib/project-status';

describe('coverStatus', () => {
  const someStatus = Object.keys(PROJECT_STATUS_LABEL)[0] ?? '';
  it('reads "Active" for the production the session is in', () => {
    expect(coverStatus(null, true)).toEqual({ active: true, text: 'Active · ongoing' });
    expect(coverStatus(someStatus, true)).toEqual({ active: true, text: `Active · ${PROJECT_STATUS_LABEL[someStatus] ?? ''}` });
  });
  it('reads any other production’s own status, by its label', () => {
    expect(someStatus).not.toBe('');
    expect(coverStatus(someStatus, false)).toEqual({ active: false, text: PROJECT_STATUS_LABEL[someStatus] });
  });
  it('says so when a production has no status, never a made-up one', () => {
    expect(coverStatus(null, false)).toEqual({ active: false, text: 'No status yet' });
  });
  it('shows a status it has no label for as it was stored', () => {
    expect(coverStatus('a-status-from-later', false)).toEqual({ active: false, text: 'a-status-from-later' });
  });
});
