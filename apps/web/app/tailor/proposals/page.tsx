/**
 * The desk's PROPOSALS (Update 3, Prompt 4b; preview25 `tProposalHTML`):
 * quotes for a designer or a private client, with references from My Gallery.
 */
import type { Metadata } from 'next';

import { DeskProposals } from '../../../components/DeskProposals';
import { TailorShell } from '../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Proposals — Tailor Desk' };

export default function DeskProposalsPage(): React.ReactElement {
  return <TailorShell tab="proposals">{(me) => <DeskProposals me={me} />}</TailorShell>;
}
