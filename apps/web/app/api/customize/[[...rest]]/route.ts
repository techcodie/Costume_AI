/** Forwards /api/customize/* to /v1/customize/* (sir's 7 December Design customizations and styling, 0180). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/customize');
