/**
 * Material Requests became the Raw Material tab in preview25 (Update 3, Prompt
 * 3b); the old address opens it. A `?restock=` prefill from Inventory's
 * low-stock link is carried across.
 */
import { redirect } from 'next/navigation';

import { hrefFor } from '../../../../lib/entities';

export const dynamic = 'force-dynamic';

export default async function TailorRequestsMoved({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ restock?: string }>;
}): Promise<never> {
  const { id } = await params;
  const { restock } = await searchParams;
  redirect(hrefFor('vendor', id, { view: 'raw-material', ...(restock === undefined ? {} : { query: { restock } }) }));
}
