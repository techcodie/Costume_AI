/** Forwards /api/entities/<kind>/<id> to /v1/entities/<kind>/<id> (Update 5, Prompt 15a). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/entities');
