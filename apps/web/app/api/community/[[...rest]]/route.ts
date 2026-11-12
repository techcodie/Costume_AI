/** Forwards /api/community/* to /v1/community/* (Students workspace). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/community');
