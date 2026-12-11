import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** A supplier's price list — preview36's Fabric Library (0196, apps/api/src/routes/vendor-materials.ts). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Params = { params: Promise<{ id: string; material?: string[] }> };

async function pass(request: Request, { params }: Params): Promise<Response> {
  const { id, material = [] } = await params;
  if (!UUID.test(id) || material.length > 1 || (material[0] !== undefined && !UUID.test(material[0]))) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const path = `/v1/vendors/${id}/materials${material[0] === undefined ? '' : `/${material[0]}`}`;
  const hasBody = request.method === 'POST';
  const result = await apiFetch<unknown>(session, path, {
    method: request.method,
    ...(hasBody ? { body: await request.text(), headers: { 'content-type': 'application/json' } } : {}),
  });
  return NextResponse.json(result.body, { status: result.status });
}

export const GET = pass;
export const POST = pass;
export const DELETE = pass;
