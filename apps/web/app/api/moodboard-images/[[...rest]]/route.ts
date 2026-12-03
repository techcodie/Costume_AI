/** Forwards /api/moodboard-images/<id>/{reference,edited,markers} to /v1/moodboard-images/… (the teacher's character Moodboard). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/moodboard-images');
