/** Forwards /api/files/… to /v1/files/… (Update 5, Prompt 2a). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/files');
