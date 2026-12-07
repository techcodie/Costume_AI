/** Forwards /api/tailor-directory/… to /v1/tailor-directory/… — Tailor Requests' directory, catalogues and activity (sir's 7 December People pages, 0177). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/tailor-directory');
