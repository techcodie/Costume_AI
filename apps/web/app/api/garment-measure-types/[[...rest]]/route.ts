/** Forwards /api/garment-measure-types/* to /v1/garment-measure-types/*. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/garment-measure-types');
