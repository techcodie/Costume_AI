/** Forwards /api/market/* to /v1/market/* (the Marketplace). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/market');
