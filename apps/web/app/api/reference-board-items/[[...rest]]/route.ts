/** Forwards /api/reference-board-items/… to /v1/reference-board-items/… (Made to Measure as the teacher drew it, 0141). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/reference-board-items');
