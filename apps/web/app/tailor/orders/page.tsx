/**
 * The desk's ORDERS BOARD (Update 3, Prompt 4b; preview25 `ordersHTML`): the
 * same requests as the Inbox, one column per status.
 */
import type { Metadata } from 'next';

import { DeskInbox } from '../../../components/DeskInbox';
import { TailorShell } from '../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Orders board — Tailor Desk' };

export default function DeskOrdersPage(): React.ReactElement {
  return <TailorShell tab="orders" kpis>{() => <DeskInbox view="orders" />}</TailorShell>;
}
