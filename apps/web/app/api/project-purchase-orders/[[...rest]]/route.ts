/** Forwards /api/project-purchase-orders to /v1/projects/<this production>/purchase-orders. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/purchase-orders`);
