/** Forwards /api/stock/licences/<file id> to /v1/stock/licences/<file id> (Update 5, Prompt 10e). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/stock/licences');
