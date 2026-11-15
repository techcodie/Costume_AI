/**
 * The desk's VENDORS (Update 3, Prompt 4b; preview25 `vendorsHTML`): the
 * workshop's own suppliers and buyers. Visible only on its desk.
 */
import type { Metadata } from 'next';

import { DeskVendors } from '../../../components/DeskVendors';
import { TailorShell } from '../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Vendors — Tailor Desk' };

export default function DeskVendorsPage(): React.ReactElement {
  return <TailorShell tab="vendors">{() => <DeskVendors />}</TailorShell>;
}
