/**
 * Material Requests became the Raw Material tab in preview25 (Update 3, Prompt
 * 3b); the old address opens it. A `?restock=` prefill from Inventory's
 * low-stock link is carried across.
 */
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function TailorRequestsMoved({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ restock?: string }>;
}): Promise<never> {
  const { id } = await params;
  const { restock } = await searchParams;
  redirect(`/vendors/${encodeURIComponent(id)}/raw-material${restock === undefined ? '' : `?restock=${encodeURIComponent(restock)}`}`);
}
