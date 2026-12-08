/** Forwards /api/share to /v1/share (his Share to team, 0178). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/share');
