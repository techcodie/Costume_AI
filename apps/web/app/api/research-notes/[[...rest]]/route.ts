/** Forwards /api/research-notes[/*] to /v1/research-notes[/*], with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/research-notes');
