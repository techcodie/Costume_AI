/** Clientele moved to the workshop's own side in preview25 (Update 3, Prompt 3b); the old address opens the catalogue. */
import { redirect } from 'next/navigation';
import { hrefFor } from '../../../../lib/entities';

export const dynamic = 'force-dynamic';

export default async function TailorClienteleMoved({ params }: { params: Promise<{ id: string }> }): Promise<never> {
  const { id } = await params;
  redirect(hrefFor('vendor', id));
}
