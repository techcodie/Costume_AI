/** Forwards /api/submissions/* to /v1/submissions/* (Students workspace). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/submissions');
