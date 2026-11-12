/** Forwards /api/me/profile to /v1/me/profile (school and programme). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/me/profile');
