/** Forwards /api/project-status/<id>/{status,cover} to /v1/projects/<id>/…. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/projects');
