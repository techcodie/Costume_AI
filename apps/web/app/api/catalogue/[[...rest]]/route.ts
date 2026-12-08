/** Forwards /api/catalogue/* to /v1/catalogue/* (sir's 7 December Inventory sheet and Billing's products, 0176). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/catalogue');
