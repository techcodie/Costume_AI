/** Forwards /api/me/preferences/<key> to /v1/me/preferences/<key> (Update 5, Prompt 4). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { GET, PUT } = catchAll(() => '/v1/me/preferences');
