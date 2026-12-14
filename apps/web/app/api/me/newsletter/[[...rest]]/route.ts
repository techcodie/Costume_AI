/** Forwards /api/me/newsletter to /v1/me/newsletter: the person's own newsletter switch (0215). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { GET, PUT } = catchAll(() => '/v1/me/newsletter');
