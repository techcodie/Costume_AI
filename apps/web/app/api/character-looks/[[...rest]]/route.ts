/** Forwards /api/character-looks/<id> to /v1/character-looks/… (the teacher's Hair & Makeup looks). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/character-looks');
