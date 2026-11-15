/**
 * THE WORKSHOP'S DESK opens on its INBOX (Update 3, Prompt 4b; preview25
 * `renderTD`, tailor branch): every request a production has sent the
 * workshop, and the jobs it adds itself. Signed in with the workshop's own
 * link, never a member's session (TailorShell).
 */
import type { Metadata } from 'next';

import { DeskInbox } from '../../components/DeskInbox';
import { TailorShell } from '../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Tailor Desk' };

export default function DeskInboxPage(): React.ReactElement {
  return <TailorShell tab="inbox" kpis>{() => <DeskInbox view="inbox" />}</TailorShell>;
}
