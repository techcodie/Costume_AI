/** Forwards /api/needs-me to /v1/needs-me (Update 5, Prompt 15d). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/needs-me');
