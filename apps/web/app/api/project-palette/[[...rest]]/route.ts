/** Forwards /api/project-palette to /v1/projects/<this production>/palette. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/palette`);
