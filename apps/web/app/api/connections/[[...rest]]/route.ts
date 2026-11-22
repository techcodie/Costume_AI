/** Forwards /api/connections/<kind>/<id> to /v1/connections/… (Update 5, Prompt 15b). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/connections');
