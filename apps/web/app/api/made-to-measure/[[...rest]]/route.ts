/** Forwards /api/made-to-measure/<kind>/<id>/order to /v1/made-to-measure/<kind>/<id>/order (a person's pins, arranged). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/made-to-measure');
