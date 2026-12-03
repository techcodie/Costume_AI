/** Forwards /api/components[/<subject>[/pictures]] to /v1/components/… (the teacher's Components encyclopedia). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/components');
