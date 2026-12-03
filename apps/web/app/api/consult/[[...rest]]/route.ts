/** Forwards /api/consult/… to /v1/consult/… (the teacher's Consult us: services, requests, your requests). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/consult');
