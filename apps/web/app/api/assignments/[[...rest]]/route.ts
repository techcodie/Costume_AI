/** Forwards /api/assignments/* to /v1/assignments/* (Students workspace). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/assignments');
