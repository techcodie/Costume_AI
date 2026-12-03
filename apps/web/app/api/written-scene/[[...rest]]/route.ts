/** Forwards /api/written-scene/<id> to /v1/written-scenes/<id>: one written scene, saved whole or removed (0154). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/written-scenes');
