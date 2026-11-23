/** Forwards /api/image-briefs/… to /v1/image-briefs/… (Update 5, Prompt 10c: generating from a brief). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { POST } = catchAll(() => '/v1/image-briefs');
