/** Forwards /api/next-step/<kind>/<id> to /v1/next-step/… (Update 5, Prompt 15f). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/next-step');
