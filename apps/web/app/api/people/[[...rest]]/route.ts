/** Forwards /api/people/… to /v1/people/… — who is active now and the directory's size (sir's 7 December People pages, 0177). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/people');
