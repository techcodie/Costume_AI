/**
 * The desk's TEAM (Update 3, Prompt 4b; preview25 `teamHTML`): the workshop's
 * people, and the notes assigned to each.
 */
import type { Metadata } from 'next';

import { DeskTeam } from '../../../components/DeskTeam';
import { TailorShell } from '../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Team — Tailor Desk' };

export default function DeskTeamPage(): React.ReactElement {
  return <TailorShell tab="team">{() => <DeskTeam />}</TailorShell>;
}
