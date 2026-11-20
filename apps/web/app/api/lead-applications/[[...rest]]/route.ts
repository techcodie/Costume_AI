/** Forwards /api/lead-applications/… to /v1/lead-applications/… (Update 5, Prompt 9). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/lead-applications');
