/** Forwards /api/size-charts/… to /v1/size-charts/… (the Measurement Library as the teacher drew it, 0142). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/size-charts');
