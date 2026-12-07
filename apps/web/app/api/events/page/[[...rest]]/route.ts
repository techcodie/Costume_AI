/** Forwards /api/events/page to /v1/events/page: a page a person opened, for sir's Usage analytics (0165). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { POST } = catchAll(() => '/v1/events/page');
