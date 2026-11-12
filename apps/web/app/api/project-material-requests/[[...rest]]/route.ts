/** Forwards /api/project-material-requests to /v1/projects/<this production>/material-requests. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/material-requests`);
