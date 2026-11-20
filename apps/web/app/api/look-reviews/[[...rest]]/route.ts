/** Forwards /api/look-reviews/… to /v1/look-reviews/… (Update 5, Prompt 8). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/look-reviews');
