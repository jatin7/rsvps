import { resendVerificationSchema } from "@/lib/auth-schemas";
import {
  CHECK_EMAIL_RESPONSE,
  resendVerification,
} from "@/server/auth/email-verification";
import { clientIpForLimits } from "@/server/http/client-ip";
import { withErrorHandling } from "@/server/http/errors";
import { enforce } from "@/server/rate-limit/enforce";
import { RULES } from "@/server/rate-limit/rules";

/**
 * POST /api/v1/auth/resend-verification { email }.
 * Always 202 with the same body, so it can't be used to find out who has an
 * account. Limited per address and per email (src/server/rate-limit/rules.ts):
 * over the limit is 429 with Retry-After, counted the same for any email.
 */
export const POST = withErrorHandling(async (request) => {
  const { email } = resendVerificationSchema.parse(
    await request.json().catch(() => null),
  );
  const now = new Date();
  await enforce(RULES.resendIp, clientIpForLimits(request), now);
  await enforce(RULES.resendEmail, email, now);
  await resendVerification(email, { now });
  return Response.json(CHECK_EMAIL_RESPONSE, { status: 202 });
});
