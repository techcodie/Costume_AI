/** Forwards /api/me/place to /v1/me/place: the person's own phone and place (0165). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { GET, PUT } = catchAll(() => '/v1/me/place');
