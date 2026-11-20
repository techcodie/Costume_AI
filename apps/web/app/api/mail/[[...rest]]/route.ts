/** Forwards /api/mail/<id>/status to /v1/mail/<id>/status (Update 5, Prompt 7). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/mail');
