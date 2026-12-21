/**
 * THE AI SERVICE'S LIMITS, AS A ROUTE ANSWERS THEM.
 *
 * A call the service refused for one of its own limits (packages/llm
 * service-limits.ts: too large for one request, or the minute's or the day's
 * allowance used up) has no answer and cost nothing. It is not "the answer
 * could not be used": nothing was answered. So every route answers it the
 * same way — 413 for too large, 429 for an allowance — with the sentence a
 * person reads, which the capability built from the service's own figures and
 * never from its raw message (that names the account).
 */
import { serviceLimitMessage, serviceLimitStatus, type ServiceLimit } from '@costume/llm';

export interface LimitReply {
  status: 413 | 429;
  body: { error: 'ai_service_limit'; limit: ServiceLimit['kind']; message: string; retryAfterSeconds: number | null };
}

/** The reply for a call the service refused for a limit, or null when it was not refused for one. */
export function limitReply(call: { limit?: ServiceLimit; providerError?: string }): LimitReply | null {
  const { limit } = call;
  if (limit === undefined) return null;
  return {
    status: serviceLimitStatus(limit),
    body: {
      error: 'ai_service_limit',
      limit: limit.kind,
      message: call.providerError ?? serviceLimitMessage(limit),
      retryAfterSeconds: limit.retryAfterSeconds,
    },
  };
}
