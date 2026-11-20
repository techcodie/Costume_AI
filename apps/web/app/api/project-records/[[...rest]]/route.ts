/** Forwards /api/project-records/<id>/… to /v1/projects/<id>/… (Update 5, Prompt 3). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/projects');
