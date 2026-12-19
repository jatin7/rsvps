import { signupSchema } from "@/lib/auth-schemas";
import { CHECK_EMAIL_RESPONSE, signUp } from "@/server/auth/email-verification";
import { env } from "@/server/env";
import { clientIp } from "@/server/http/client-ip";
import { ApiError, withErrorHandling } from "@/server/http/errors";

/**
 * POST /api/v1/auth/signup { name, email, password }.
 * Answers 202 with the same body whether or not the email is already
 * registered. In invite-only mode (ADR-002) answers 403.
 */
export const POST = withErrorHandling(async (request) => {
  if (env().SIGNUP_MODE === "invite_only") {
    throw new ApiError(403, "forbidden", "Sign-up is by invitation only.");
  }
  const input = signupSchema.parse(await request.json().catch(() => null));
  await signUp(input, { now: new Date(), ip: clientIp(request) });
  return Response.json(CHECK_EMAIL_RESPONSE, { status: 202 });
});
