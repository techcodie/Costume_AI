/** Forwards /api/talent/* to /v1/talent/* (creative talent). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/talent');
