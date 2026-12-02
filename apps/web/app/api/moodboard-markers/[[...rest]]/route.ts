/** Forwards /api/moodboard-markers/<id> to /v1/moodboard-markers/… (his markers' scene, location and cost). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/moodboard-markers');
