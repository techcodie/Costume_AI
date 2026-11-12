/** Forwards /api/measurement-sheet to /v1/measurement-sheet (a person’s sheet, any production). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/measurement-sheet');
