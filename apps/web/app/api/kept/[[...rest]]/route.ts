/** Forwards /api/kept/<collection>[/<ownerId>] to /v1/kept/… (Update 5, Prompt 5). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, PUT } = catchAll(() => '/v1/kept');
