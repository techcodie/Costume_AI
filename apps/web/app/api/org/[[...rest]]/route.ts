/** Forwards /api/org/… to /v1/org/… — the studio's control room (Update 5, Prompt 16). `members` keeps its own route beside this. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/org');
