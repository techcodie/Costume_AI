/** Forwards /api/chat/* to /v1/chat/* (Students workspace). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/chat');
