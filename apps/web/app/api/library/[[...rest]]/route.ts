/** Forwards /api/library/* to /v1/library/* (sir's 7 December My Library, 0178). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/library');
