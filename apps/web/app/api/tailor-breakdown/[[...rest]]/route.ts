/** Forwards /api/tailor-breakdown to /v1/projects/<this production>/tailor-breakdown: the scenes, characters and costumes the Tailor Network tabs read. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll((session) => `/v1/projects/${session.projectId}/tailor-breakdown`);
