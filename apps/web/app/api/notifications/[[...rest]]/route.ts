/** Forwards /api/notifications/… to /v1/notifications/… (Update 5, Prompt 7). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/notifications');
