/**
 * THE SHOP'S CART, AS PURCHASE ORDERS (preview36 layer 29: "a cart that goes
 * out as a purchase order to Billing").
 *
 * POST { projectId, orderedOn, dueOn?, orders: [{ vendorId, currency, lines:
 * [{ title, quantity, rateMinor }] }] } raises one draft purchase order per
 * vendor and currency on the chosen production, through the API's own route
 * (`POST /v1/projects/:id/purchase-orders`), which checks the production, the
 * vendor, the currency and every line. Each order succeeds or fails on its
 * own, and the reply says which: `{ results: [...] }` in the order sent, each
 * naming its vendor and currency — never a bare success for a partial cart.
 */
import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

interface Line { title: string; quantity: number; rateMinor: number }
interface Order { vendorId: string; currency: string; lines: Line[] }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readOrders(raw: unknown): Order[] | string {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) return 'orders must be a list of 1 to 50';
  const out: Order[] = [];
  for (const [i, o] of raw.entries()) {
    if (o === null || typeof o !== 'object') return `order ${i + 1} must be an object`;
    const { vendorId, currency, lines } = o as Record<string, unknown>;
    if (typeof vendorId !== 'string' || !UUID.test(vendorId)) return `order ${i + 1}: vendorId must be a uuid`;
    if (typeof currency !== 'string') return `order ${i + 1}: currency is required`;
    if (!Array.isArray(lines) || lines.length === 0) return `order ${i + 1}: lines are required`;
    const ls: Line[] = [];
    for (const l of lines) {
      if (l === null || typeof l !== 'object') return `order ${i + 1}: a line must be an object`;
      const { title, quantity, rateMinor } = l as Record<string, unknown>;
      if (typeof title !== 'string' || typeof quantity !== 'number' || typeof rateMinor !== 'number') return `order ${i + 1}: a line needs a title, a quantity and a rate`;
      ls.push({ title, quantity, rateMinor });
    }
    out.push({ vendorId, currency, lines: ls });
  }
  return out;
}

export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (body === null) return NextResponse.json({ error: 'a JSON body is required' }, { status: 400 });
  const { projectId, orderedOn, dueOn } = body;
  if (typeof projectId !== 'string' || !UUID.test(projectId)) return NextResponse.json({ error: 'projectId must be a uuid' }, { status: 400 });
  if (typeof orderedOn !== 'string') return NextResponse.json({ error: 'orderedOn is required' }, { status: 400 });
  const orders = readOrders(body['orders']);
  if (typeof orders === 'string') return NextResponse.json({ error: orders }, { status: 400 });

  const results: ({ vendorId: string; currency: string; ok: true; orderId: string; reference: string } | { vendorId: string; currency: string; ok: false; error: string })[] = [];
  for (const o of orders) {
    const pieces = o.lines.reduce((n, l) => n + l.quantity, 0);
    try {
      const r = await apiFetch<{ order?: { id: string; reference: string }; error?: string }>(session, `/v1/projects/${projectId}/purchase-orders`, {
        method: 'POST',
        body: JSON.stringify({
          vendorId: o.vendorId,
          title: `Shop order — ${pieces} piece${pieces === 1 ? '' : 's'}`,
          orderedOn,
          ...(typeof dueOn === 'string' && dueOn !== '' ? { dueOn } : {}),
          currency: o.currency,
          status: 'draft',
          note: 'Raised from the Shop, at the charge each piece carries in the workshop’s catalogue.',
          lines: o.lines.map((l) => ({ description: l.title.slice(0, 200), quantity: l.quantity, unit: 'pc', rateMinor: l.rateMinor })),
        }),
      });
      if (r.ok && r.body.order !== undefined) results.push({ vendorId: o.vendorId, currency: o.currency, ok: true, orderId: r.body.order.id, reference: r.body.order.reference });
      else results.push({ vendorId: o.vendorId, currency: o.currency, ok: false, error: r.body.error ?? `the server answered ${r.status}` });
    } catch {
      results.push({ vendorId: o.vendorId, currency: o.currency, ok: false, error: 'the server could not be reached' });
    }
  }
  return NextResponse.json({ results }, { status: 200 });
}
