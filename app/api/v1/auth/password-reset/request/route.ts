import { passwordResetRequestSchema } from "@/lib/auth-schemas";
import {
  requestPasswordReset,
  RESET_REQUESTED_RESPONSE,
} from "@/server/auth/password-reset";
import { clientIp, clientIpForLimits } from "@/server/http/client-ip";
import { withErrorHandling } from "@/server/http/errors";
import { enforce } from "@/server/rate-limit/enforce";
import { RULES } from "@/server/rate-limit/rules";

/**
 * POST /api/v1/auth/password-reset/request { email }.
 * Always 202 with the same body, so it can't be used to find out who has an
 * account. Limited per address and per email (src/server/rate-limit/rules.ts):
 * over the limit is 429 with Retry-After, counted the same for any email.
 */
export const POST = withErrorHandling(async (request) => {
  const { email } = passwordResetRequestSchema.parse(
    await request.json().catch(() => null),
  );
  const now = new Date();
  await enforce(RULES.resetIp, clientIpForLimits(request), now);
  await enforce(RULES.resetEmail, email, now);
  await requestPasswordReset(email, {
    now,
    ip: clientIp(request),
  });
  return Response.json(RESET_REQUESTED_RESPONSE, { status: 202 });
});
