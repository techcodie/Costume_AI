/**
 * The card design a site page reads for every visitor (GET /v1/site/page-cards,
 * no session; 0216). Not readable, or not saved, is the page's own look: null.
 */
import { API_BASE } from './api';
import { asDesign, type CardPage, type PageCardDesign } from './page-cards';

export async function pageCardDesign(page: CardPage): Promise<PageCardDesign | null> {
  const r = await fetch(`${API_BASE}/v1/site/page-cards`, { cache: 'no-store' }).catch(() => null);
  const body = r !== null && r.ok ? ((await r.json().catch(() => null)) as { designs?: Record<string, unknown> } | null) : null;
  return asDesign(page, body?.designs?.[page]);
}
