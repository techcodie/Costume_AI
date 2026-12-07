/** Forwards /api/me/kyc to /v1/me/kyc: the person's own KYC documents (0165). See lib/forward.ts. */
import { catchAll } from '../../../../../lib/forward';

export const { GET, POST } = catchAll(() => '/v1/me/kyc');
