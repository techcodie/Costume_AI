import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/**
 * The studio's garment rate card (the teacher's Budgeting): a thin proxy to
 * `/v1/budget-garments[/:id]?projectId=`, the production whose recomputed
 * workspace the write answers with.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Params = { params: Promise<{ id?: string[] }> };

async function pass(request: Request, { params }: Params): Promise<Response> {
  const { id = [] } = await params;
  const projectId = new URL(request.url).searchParams.get('projectId') ?? '';
  if (id.length > 1 || (id[0] !== undefined && !UUID.test(id[0])) || !UUID.test(projectId)) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const hasBody = request.method !== 'DELETE';
  const result = await apiFetch<unknown>(session, `/v1/budget-garments${id[0] === undefined ? '' : `/${id[0]}`}?projectId=${projectId}`, {
    method: request.method,
    ...(hasBody ? { body: await request.text(), headers: { 'content-type': 'application/json' } } : {}),
  });
  return NextResponse.json(result.body, { status: result.status });
}

export const POST = pass;
export const PATCH = pass;
export const DELETE = pass;
