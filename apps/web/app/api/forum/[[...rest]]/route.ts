/** Forwards /api/forum/… to /v1/forum/… — the Global forum (sir's 7 December People pages, 0177). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/forum');
