/** Forwards /api/size-universe/… to /v1/size-universe/… (Update 5, Prompt 13f: your cast's sizes). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET } = catchAll(() => '/v1/size-universe');
