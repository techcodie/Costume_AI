/** Forwards /api/hair-makeup/<id>/choose to /v1/hair-makeup/<id>/choose. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/hair-makeup');
