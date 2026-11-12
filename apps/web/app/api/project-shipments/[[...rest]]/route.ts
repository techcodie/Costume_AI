/** Forwards /api/project-shipments to /v1/projects/<this production>/shipments. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/shipments`);
