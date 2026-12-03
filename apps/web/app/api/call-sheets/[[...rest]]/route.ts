/** Forwards /api/call-sheets/<…> to /v1/call-sheets/… (one per shoot day; 0151). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/call-sheets');
