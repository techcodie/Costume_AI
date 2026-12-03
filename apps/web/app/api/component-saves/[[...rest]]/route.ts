/** Forwards /api/component-saves[/options|/<id>] to /v1/component-saves/… (the teacher's "Save to board"). See lib/forward.ts. */
import { catchAll } from '../../../../lib/forward';

export const { GET, POST, PUT, PATCH, DELETE } = catchAll(() => '/v1/component-saves');
