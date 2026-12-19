/** Forwards /api/breakdown-approvals to /v1/breakdown-approvals for the session's production (0233). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST } = catchAll(() => '/v1/breakdown-approvals');
