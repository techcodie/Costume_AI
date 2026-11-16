/**
 * The desk's CLIENTELE (Update 3, Prompt 4b; preview25 `clienteleHTML`): the
 * characters it has made for, from the productions' requests, and its private
 * clients — which no production ever sees.
 */
import type { Metadata } from 'next';

import { DeskClientele } from '../../../components/DeskClientele';
import { TailorShell } from '../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Clientele — Tailor Desk' };

export default function DeskClientelePage(): React.ReactElement {
  return <TailorShell tab="clientele">{() => <DeskClientele />}</TailorShell>;
}
