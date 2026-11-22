/** Forwards /api/announcement/… to /v1/announcement/… — the one banner for everyone (Update 5, Prompt 16b). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/announcement');
