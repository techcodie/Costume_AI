/**
 * The desk's SERVICES & CATEGORIES (Update 3, Prompt 4b; preview25
 * `profileEditor`): what the workshop makes and does, and its details.
 */
import type { Metadata } from 'next';

import { DeskServices } from '../../../components/DeskServices';
import { TailorShell } from '../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Services & categories — Tailor Desk' };

export default function DeskServicesPage(): React.ReactElement {
  return <TailorShell tab="services">{(me) => <DeskServices me={me} />}</TailorShell>;
}
