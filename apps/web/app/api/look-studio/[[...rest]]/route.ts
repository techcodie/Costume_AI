/** Sir's 10 December Look studio: every request forwarded to /v1/look-studio with the production stamped on it. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/look-studio');
