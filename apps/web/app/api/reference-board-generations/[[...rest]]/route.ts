/** Forwards /api/reference-board-generations to /v1/reference-board-generations (sir's Generated images, 0193). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/reference-board-generations');
