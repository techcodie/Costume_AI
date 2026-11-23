/** Forwards /api/shiprocket/* to /v1/shiprocket/*, with the session's production (Courier Partners' Shiprocket connection). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/shiprocket');
