/** Forwards /api/pinterest-links/… to /v1/pinterest-links/… — Pinterest links shown with Pinterest's own embed (0227). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/pinterest-links');
