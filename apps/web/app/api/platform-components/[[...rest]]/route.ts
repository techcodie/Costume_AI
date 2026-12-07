/** The platform's published components, and a person's save of one (routes/cms-content.ts). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/platform-components');
