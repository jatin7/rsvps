import { resendVerificationSchema } from "@/lib/auth-schemas";
import {
  CHECK_EMAIL_RESPONSE,
  resendVerification,
} from "@/server/auth/email-verification";
import { withErrorHandling } from "@/server/http/errors";

/**
 * POST /api/v1/auth/resend-verification { email }.
 * Always 202 with the same body, so it can't be used to find out who has an
 * account. Rate limits arrive with ticket 12.
 */
export const POST = withErrorHandling(async (request) => {
  const { email } = resendVerificationSchema.parse(
    await request.json().catch(() => null),
  );
  await resendVerification(email, { now: new Date() });
  return Response.json(CHECK_EMAIL_RESPONSE, { status: 202 });
});
