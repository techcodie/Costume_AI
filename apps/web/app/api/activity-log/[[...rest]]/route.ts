/**
 * Forwards /api/activity-log to /v1/activity-log, the organisation's feed (Update 5, Prompt 15e), and since 0245
 * `POST ask`, the chat's "what did someone do?" read from the same log. See lib/forward.ts.
 */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST } = catchAll(() => '/v1/activity-log');
