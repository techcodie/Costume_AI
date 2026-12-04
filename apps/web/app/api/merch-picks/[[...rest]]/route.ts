/** Forwards /api/merch-picks/… to /v1/merchandise/picks/… (0162, "My selected movie merchandise"). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/merchandise/picks');
