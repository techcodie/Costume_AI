/** Forwards /api/mood-picks to /v1/projects/<this production>/mood-picks. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/mood-picks`);
