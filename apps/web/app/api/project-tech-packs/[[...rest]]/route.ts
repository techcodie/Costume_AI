/** Forwards /api/project-tech-packs to /v1/projects/<this production>/tech-packs. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/tech-packs`);
