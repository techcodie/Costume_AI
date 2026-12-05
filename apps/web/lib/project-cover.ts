/**
 * WHAT THE CHIP ON A PRODUCTION'S COVER SAYS (the teacher's 4 December project
 * page: his `statusTag(p, 1)` in the cover's corner). Pure, so it is tested on
 * its own (unit/project-cover.test.ts).
 *
 * The production the session is in reads his "Active · …"; any other reads
 * its own status, or "No status yet" when nobody has set one. The same words
 * the production's card on Projects uses.
 */
import { activeLabel } from './pc';
import { PROJECT_STATUS_LABEL } from './project-status';

export function coverStatus(status: string | null, current: boolean): { active: boolean; text: string } {
  if (current) return { active: true, text: activeLabel(status) };
  return { active: false, text: status === null ? 'No status yet' : PROJECT_STATUS_LABEL[status] ?? status };
}
