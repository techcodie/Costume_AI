/** Forwards /api/video-analyses/… to /v1/video-analyses/… (sir's 7 December Video Analysis). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, DELETE } = catchAll(() => '/v1/video-analyses');
