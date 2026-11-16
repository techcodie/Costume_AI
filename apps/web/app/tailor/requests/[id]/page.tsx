/**
 * ONE REQUEST, OPEN ON THE DESK (Update 3, Prompt 4b; preview25
 * `tdRequestView`, tailor branch): the status, the conversation, a reply with
 * images and pieces from My Gallery, and the request's items. The same view a
 * production opens at /tailor-requests/[id], from the workshop's side.
 */
import type { Metadata } from 'next';

import { TailorRequestView } from '../../../../components/TailorRequestView';
import { TailorShell } from '../../../../components/TailorShell';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Request — Tailor Desk' };

export default async function DeskRequestPage({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorShell tab="request" item="Request">
      {() => <TailorRequestView id={id} side="workshop" />}
    </TailorShell>
  );
}
