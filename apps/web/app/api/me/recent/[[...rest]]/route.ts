/** Forwards /api/me/recent to /v1/me/recent (Update 5, Prompt 15c). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { GET, POST } = catchAll(() => '/v1/me/recent');
