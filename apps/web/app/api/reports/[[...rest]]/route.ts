/** Forwards /api/reports/… to /v1/reports/… (Update 5, Prompt 9). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/reports');
