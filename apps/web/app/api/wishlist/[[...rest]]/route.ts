/** Forwards /api/wishlist/… to /v1/wishlist/… — sir's 7 December Wish list and its move into a budget (0186). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/wishlist');
