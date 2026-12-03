/** Forwards /api/schedule/<…> to /v1/schedule/… (schedules: fittings, shoot days, meetings; 0151). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/schedule');
