/** Forwards /api/reference-consent/… to /v1/reference-consent/… — the consent form for reference pictures (0227). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/reference-consent');
