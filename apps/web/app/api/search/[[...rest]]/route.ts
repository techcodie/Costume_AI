/** Forwards /api/search to /v1/search, with the session's production (Update 5, Prompt 15c). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/search');
