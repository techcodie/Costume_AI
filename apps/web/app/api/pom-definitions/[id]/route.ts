/** Edits or removes one glossary row: forwards to /v1/pom-definitions/:id. The list and create stay in ../route.ts. */
import { forward } from '../../../../lib/forward';

type Ctx = { params: Promise<{ id: string }> };
const path = async (context: Ctx): Promise<string> => `/v1/pom-definitions/${encodeURIComponent((await context.params).id)}`;

export async function PATCH(request: Request, context: Ctx): Promise<Response> {
  const target = await path(context);
  return forward(request, 'PATCH', () => target);
}

export async function DELETE(request: Request, context: Ctx): Promise<Response> {
  const target = await path(context);
  return forward(request, 'DELETE', () => target);
}
