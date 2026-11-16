/** Forwards /api/project-tailor-requests to /v1/projects/<this production>/tailor-requests. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/tailor-requests`);
