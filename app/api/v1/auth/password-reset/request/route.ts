import { passwordResetRequestSchema } from "@/lib/auth-schemas";
import {
  requestPasswordReset,
  RESET_REQUESTED_RESPONSE,
} from "@/server/auth/password-reset";
import { clientIp } from "@/server/http/client-ip";
import { withErrorHandling } from "@/server/http/errors";

/**
 * POST /api/v1/auth/password-reset/request { email }.
 * Always 202 with the same body, so it can't be used to find out who has an
 * account. Rate limits arrive with ticket 12.
 */
export const POST = withErrorHandling(async (request) => {
  const { email } = passwordResetRequestSchema.parse(
    await request.json().catch(() => null),
  );
  await requestPasswordReset(email, {
    now: new Date(),
    ip: clientIp(request),
  });
  return Response.json(RESET_REQUESTED_RESPONSE, { status: 202 });
});
