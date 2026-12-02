/**
 * Forwards /api/size-universe/… to /v1/size-universe/… (Update 5, Prompt 13f: your cast's sizes;
 * and the teacher's Size charts, 2 December 2026: the vocabulary, a chart, its cells and its start).
 * See lib/forward.ts.
 */
import { catchAll } from '../../../../lib/forward';

export const { GET, PUT, POST } = catchAll(() => '/v1/size-universe');
