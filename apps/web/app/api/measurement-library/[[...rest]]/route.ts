/** Forwards /api/measurement-library/… to /v1/measurement-library/… (the Measurement Library as the teacher drew it, 0142). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/measurement-library');
