/** Forwards /api/vendors/import to /v1/vendors/import (previewed CSV import). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/vendors/import');
