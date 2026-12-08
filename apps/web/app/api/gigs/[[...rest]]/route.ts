/** Forwards /api/gigs/… to /v1/gigs/… — crew requirements and the people offering services (sir's 7 December People pages, 0177). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/gigs');
