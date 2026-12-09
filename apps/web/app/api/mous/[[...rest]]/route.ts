/** Forwards /api/mous/… to /v1/mous/… — sir's 7 December MOU drafter, its clauses and its team shares (0187). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/mous');
