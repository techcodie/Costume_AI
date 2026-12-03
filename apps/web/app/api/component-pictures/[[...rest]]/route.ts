/** Forwards /api/component-pictures/<id> to /v1/component-pictures/… (a picture of one of the teacher's types). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/component-pictures');
