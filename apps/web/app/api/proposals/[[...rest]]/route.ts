/** Forwards /api/proposals/… to /v1/proposals/… (Update 5, Prompt 13b: the picker's one read of every production). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/proposals');
