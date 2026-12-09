/** Forwards /api/pipeline/… to /v1/pipeline/… — sir's 7 December Leads, a studio's own pipeline (0185). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/pipeline');
