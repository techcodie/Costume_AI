/** Forwards /api/tech-packs/* to /v1/tech-packs/*. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/tech-packs');
