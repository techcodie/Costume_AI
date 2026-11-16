/** Forwards /api/measurement-prefill to /v1/projects/<this production>/measurement-prefill. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/measurement-prefill`);
