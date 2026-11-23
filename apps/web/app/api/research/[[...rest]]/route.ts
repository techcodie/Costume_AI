/** Forwards /api/research/… to /v1/research/… (Update 5, Prompt 10a: the search and the answer). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST } = catchAll(() => '/v1/research');
