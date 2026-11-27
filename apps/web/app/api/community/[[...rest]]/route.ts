/** Forwards /api/community/* to /v1/community/* (the Students workspace's groups and posts; the Community's portfolios, 0143). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/community');
