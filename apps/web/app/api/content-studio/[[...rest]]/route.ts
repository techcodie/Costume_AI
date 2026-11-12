/** Forwards /api/content-studio/* to /v1/content-studio/*. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/content-studio');
