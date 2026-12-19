/**
 * WHAT A DIRECTOR'S LINK SHOWS OF ITS VERSION (0233) — no database.
 *
 * The link can be forwarded, so its holder reads no account id, no address and
 * nobody else's link. The route's own test (breakdown-approvals.test.ts) checks
 * the same over HTTP; this checks the projection and the naming rule alone.
 */
import { describe, expect, it } from 'vitest';

import { linkHolderSummary, linkPersonName } from '../src/breakdown/approval-link-view.js';
import type { ApprovalSummary } from '../src/routes/breakdown-approvals.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SENDER = '11111111-1111-4111-8111-111111111111';
const DIRECTOR = '22222222-2222-4222-8222-222222222222';
const OWN_LINK = '33333333-3333-4333-8333-333333333333';
const OTHER_LINK = '44444444-4444-4444-8444-444444444444';

/** The studio's summary, as the studio's own pages read it: a person with no display name is named by address there. */
const studio: ApprovalSummary = {
  id: '55555555-5555-4555-8555-555555555555', projectId: '66666666-6666-4666-8666-666666666666', projectTitle: 'Approval Film',
  version: 2, scriptId: null, scriptDeleted: true, scriptFilename: 'SCRIPT-A.txt', sceneCount: 3,
  sentAt: '2026-12-19T01:00:00.000Z', sentBy: { userId: SENDER, name: 'lead@approval.test' }, message: 'For Friday.',
  to: [{ userId: DIRECTOR, name: 'director@approval.test', firstOpenedAt: null }],
  links: [
    { id: OWN_LINK, name: 'Vesna', expiresAt: '2027-01-02T01:00:00.000Z', firstOpenedAt: null, revokedAt: null },
    { id: OTHER_LINK, name: 'Dragutin Milosavljevic', expiresAt: '2027-01-02T01:00:00.000Z', firstOpenedAt: '2026-12-19T02:00:00.000Z', revokedAt: null },
  ],
  decisions: [
    { id: 'd1', kind: 'changes', by: { userId: DIRECTOR, name: 'Mira' }, viaLink: false, asRole: 'director', comment: 'Darker coat.', at: '2026-12-19T03:00:00.000Z' },
    { id: 'd2', kind: 'approved', by: { userId: null, name: 'Vesna' }, viaLink: true, asRole: 'director', comment: null, at: '2026-12-19T04:00:00.000Z' },
  ],
  state: 'approved',
  newer: null,
};

/** Every value under a key named `userId`, however deep. */
function userIds(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(userIds);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([k, v]) => (k === 'userId' ? [v] : userIds(v)));
}

describe('linkHolderSummary', () => {
  const held = linkHolderSummary(studio, OWN_LINK);

  it('carries no account id: every userId the studio sees is gone or null', () => {
    // The control: the studio's summary does carry them, so the check below can fail.
    expect(userIds(studio).filter((v) => typeof v === 'string' && UUID.test(v)).length).toBe(3);
    expect(userIds(held).filter((v) => v !== null)).toEqual([]);
  });

  it('names nobody else it was sent to, and of the links only its own', () => {
    expect(held.to).toEqual([]);
    expect(held.links.map((l) => l.id)).toEqual([OWN_LINK]);
    expect(JSON.stringify(held)).not.toContain('Dragutin Milosavljevic');
  });

  it('keeps what the document prints: who sent it, the message, every decision in full, the state', () => {
    expect(held.sentBy).toEqual({ name: studio.sentBy.name });
    expect(held.message).toBe('For Friday.');
    expect(held.decisions.map((d) => [d.id, d.kind, d.by.name, d.viaLink, d.comment])).toEqual([
      ['d1', 'changes', 'Mira', false, 'Darker coat.'],
      ['d2', 'approved', 'Vesna', true, null],
    ]);
    expect(held.state).toBe('approved');
    expect(held.version).toBe(2);
  });
});

describe('linkPersonName', () => {
  it('is the display name, or the person’s part in the version — it is never handed an address to fall back to', () => {
    expect(linkPersonName('  Mira  ', 'the director')).toBe('Mira');
    expect(linkPersonName(null, 'the costume team')).toBe('the costume team');
    expect(linkPersonName('   ', 'the director')).toBe('the director');
  });
});
