/** Forwards /api/activity-log to /v1/activity-log, the organisation's feed (Update 5, Prompt 15e). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/activity-log');
