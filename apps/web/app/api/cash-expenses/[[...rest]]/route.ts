/** Forwards /api/cash-expenses/* to /v1/cash-expenses/* (Billing's create forms, preview36 completion). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/cash-expenses');
