/** Forwards /api/class/* to /v1/class/* (Students workspace). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/class');
