/** Forwards /api/stock/pictures/… to /v1/stock/pictures/… (Update 5, Prompt 10e: Pexels and Freepik for the Image workspace). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { GET, POST } = catchAll(() => '/v1/stock/pictures');
