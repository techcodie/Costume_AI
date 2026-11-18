/** Forwards /api/knowledge/<collection> to /v1/knowledge/<collection> (Update 5, Prompt 4). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, PUT } = catchAll(() => '/v1/knowledge');
