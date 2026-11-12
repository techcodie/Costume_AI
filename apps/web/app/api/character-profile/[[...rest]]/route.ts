/** Forwards /api/character-profile/<id>/{profile,palettes,hair-makeup} to /v1/characters/<id>/…. See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/characters');
