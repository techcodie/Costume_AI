/**
 * Forwards /api/video-analyses/… to /v1/video-analyses/… (sir's 7 December Video Analysis). See lib/forward.ts.
 *
 * Its four runs (…/:id/analyse, …/:id/speakers, …/:id/script, …/:id/garments) hold a model call open on this hop, so it declares
 * the same 60 seconds as the other model routes (tests/long-routes-declare-a-duration.spec.ts; docs/deploy-plan.md
 * §1.8): the most restrictive tier's cap. A long script can outlast it on such a host; the run then completes on
 * the API and is on the saved analysis when the page is opened again.
 */
import { catchAll } from '../../../../lib/forward';

export const maxDuration = 60;

export const { GET, POST, PUT, DELETE } = catchAll(() => '/v1/video-analyses');
