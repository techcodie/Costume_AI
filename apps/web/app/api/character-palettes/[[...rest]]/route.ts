/** Forwards /api/character-palettes/* to /v1/character-palettes/*. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/character-palettes');
