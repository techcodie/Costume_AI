/** Forwards /api/scene-research/… to /v1/scene-research/… (the teacher's Scene Research). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/scene-research');
