/** Forwards /api/portal/… to /v1/portal/… (Update 5, Prompt 8). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/portal');
