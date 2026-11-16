/**
 * THE WORKSHOP'S DESK opens on its INBOX (Update 3, Prompt 4b; preview25
 * `renderTD`, tailor branch): every request a production has sent the
 * workshop, and the jobs it adds itself. Signed in with the workshop's own
 * link, never a member's session (TailorShell).
 *
 * `?status=` narrows it to one status — what each status tile opens — so the
 * narrowed inbox is an address that can be reloaded or sent on.
 */
import type { Metadata } from 'next';

import { DeskInbox } from '../../components/DeskInbox';
import { TailorShell } from '../../components/TailorShell';
import { parseStatus } from '../../lib/tailor-requests';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Tailor Desk' };

export default async function DeskInboxPage({ searchParams }: {
  searchParams: Promise<{ status?: string | string[] }>;
}): Promise<React.ReactElement> {
  const q = await searchParams;
  const status = parseStatus(typeof q.status === 'string' ? q.status : null);
  return <TailorShell tab="inbox" kpis activeStatus={status}>{() => <DeskInbox view="inbox" status={status} />}</TailorShell>;
}
