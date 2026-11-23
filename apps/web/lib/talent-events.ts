/**
 * THE STUDIO'S FREELANCERS CHANGED, ON THIS PAGE (before the deploy,
 * 23 November 2026).
 *
 * Community draws the studio's freelancers twice — the Freelancers cards
 * (components/TalentMarket.tsx) and "Shared with every studio"
 * (components/SharedBoards.tsx) — and each reads the list itself, once. So a
 * person added in the first did not appear in the second until the page was
 * opened again. Now the one that changes the list says so, and the other reads
 * again. A browser event, not a live server event: the talent routes publish
 * none, and only this page draws the list twice.
 */
export const TALENT_CHANGED_EVENT = 'costume:talent-changed';

export function talentChanged(): void {
  window.dispatchEvent(new Event(TALENT_CHANGED_EVENT));
}
