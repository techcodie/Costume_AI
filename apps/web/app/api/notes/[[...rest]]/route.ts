/** Forwards /api/notes/… to /v1/notes/… (the teacher's Notepad). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/notes');
