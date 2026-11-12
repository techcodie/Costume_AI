/** Forwards /api/shop-bookmarks[/*] to /v1/shop-bookmarks[/*], with the session's production. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/shop-bookmarks');
