/** Forwards /api/project-style-quotes to /v1/projects/<this production>/style-quotes. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/style-quotes`);
