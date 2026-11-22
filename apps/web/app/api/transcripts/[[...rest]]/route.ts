/** Forwards /api/transcripts/… to /v1/transcripts/… (Update 5, Prompt 10d: automatic transcription). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST } = catchAll(() => '/v1/transcripts');
