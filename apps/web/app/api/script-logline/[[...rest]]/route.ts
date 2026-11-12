/** Forwards /api/script-logline/<id>/logline to /v1/scripts/<id>/logline. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/scripts');
