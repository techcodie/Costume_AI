/**
 * LOOK REVIEWS (preview36's "Look review with markers", `openLookReview`): a
 * look — one of a character's costumes — reviewed on a picture of it. Notes
 * are dropped on the picture as numbered markers and sent "to" the roles that
 * should act on them, or the look is approved. Kept in this browser until
 * reviews have a table, and nothing reaches anyone: the page says so.
 *
 * A REVIEW IS KEYED BY THE COSTUME'S ID. A costume row is made by a person and
 * is not rebuilt by a re-parse, so its id survives one.
 *
 * A MARKER'S NUMBER IS ITS IDENTITY ACROSS THE WHOLE REVIEW: one count for the
 * look, never restarted per round, so two rounds of notes never put two 1s on
 * one picture. (The design numbered each round from 1.)
 *
 * THE STATUS IS DERIVED, NOT STORED: the round with the latest time decides
 * it — notes are "changes requested", an approval is "approved", no rounds is
 * "waiting". A stored status beside the rounds would be a second account of
 * one fact, free to disagree with it.
 *
 * No React here.
 */
export const LOOK_REVIEWS = 'look-reviews';

/** Who a round is from or for, as the design names them. Accounts per role are not built (D17). */
export const REVIEW_ROLES = ['Designer', 'Assistant', 'Director', 'Producer', 'Cast', 'Crew'] as const;
export type ReviewRole = (typeof REVIEW_ROLES)[number];
export const isReviewRole = (v: string): v is ReviewRole => REVIEW_ROLES.some((r) => r === v);

export interface ReviewMarker { n: number; x: number; y: number; note: string }

export interface ReviewRound {
  id: string;
  kind: 'notes' | 'approved';
  /** The name of whoever wrote it, from their account. */
  by: string;
  /** The role they wrote it as, as they chose it. */
  as: ReviewRole;
  to: ReviewRole[];
  at: string;
  markers: ReviewMarker[];
  note: string;
}

export interface LookReview {
  costumeId: string;
  /** This review's own copy of the look's picture in this browser, or ''. */
  pictureFileId: string;
  pictureName: string;
  /** The highest marker number given on this look, so none is given twice. */
  highestMarker: number;
  rounds: ReviewRound[];
}

export interface LookReviewsDoc { reviews: LookReview[] }
export const EMPTY_LOOK_REVIEWS: LookReviewsDoc = { reviews: [] };

export type LookStatus = 'waiting' | 'changes' | 'approved';
export const STATUS_LABEL: Record<LookStatus, string> = {
  waiting: 'Waiting for review',
  changes: 'Changes requested',
  approved: 'Approved',
};

/** The round written last, by its time; never by its place in the list. */
export function latestRound(rounds: readonly ReviewRound[]): ReviewRound | null {
  let latest: ReviewRound | null = null;
  for (const r of rounds) if (latest === null || r.at >= latest.at) latest = r;
  return latest;
}

export function statusOf(review: LookReview | undefined): LookStatus {
  const last = review === undefined ? null : latestRound(review.rounds);
  if (last === null) return 'waiting';
  return last.kind === 'approved' ? 'approved' : 'changes';
}
