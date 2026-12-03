/**
 * Forwards /api/research/… to /v1/research/… (Update 5, Prompt 10a: the search and the answer; sir's research box:
 * capabilities, documents — DELETE takes a book off the shelf — and a YouTube link). See lib/forward.ts.
 */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, DELETE } = catchAll(() => '/v1/research');
