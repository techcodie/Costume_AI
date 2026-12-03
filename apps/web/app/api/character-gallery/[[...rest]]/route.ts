/** Forwards /api/character-gallery/<id>[/profile-photo] to /v1/character-gallery/… (the teacher's Gallery tab). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/character-gallery');
