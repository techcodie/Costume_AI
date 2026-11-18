/** Forwards /api/imports/<collection> to /v1/imports/<collection> (Update 5, Prompt 2d). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/imports');
