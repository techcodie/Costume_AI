/** Forwards /api/actor-refs/<id>/references to /v1/performers/<id>/references (an actor’s reference images). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/performers');
