/** Forwards /api/ledger/* to /v1/ledger/* (sir's 7 December Billing & Expenses app, 0176). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/ledger');
