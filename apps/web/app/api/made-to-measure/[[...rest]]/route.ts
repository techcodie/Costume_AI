/** Forwards /api/made-to-measure/… to /v1/made-to-measure/…: a person’s pins, arranged (<kind>/<id>/order), and the teacher’s Made to Measure board (0141). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/made-to-measure');
