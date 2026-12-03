/** Forwards /api/written-scenes[/order|/fountain|/send] to /v1/projects/<the session's production>/written-scenes/… (Write Your Own Scenes, 0154). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/written-scenes`);
