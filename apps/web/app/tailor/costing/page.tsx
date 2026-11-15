/**
 * The desk's COST BREAKUP (Update 3, Prompt 4b; preview25 `costHTML`): the
 * workshop's own costing of an open job, visible only to it.
 */
import type { Metadata } from 'next';

import { DeskCosting } from '../../../components/DeskCosting';
import { TailorShell } from '../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Cost breakup — Tailor Desk' };

export default function DeskCostingPage(): React.ReactElement {
  return <TailorShell tab="costing" kpis>{() => <DeskCosting />}</TailorShell>;
}
