import { signupSchema } from "@/lib/auth-schemas";
import { CHECK_EMAIL_RESPONSE, signUp } from "@/server/auth/email-verification";
import { env } from "@/server/env";
import { clientIp, clientIpForLimits } from "@/server/http/client-ip";
import { ApiError, withErrorHandling } from "@/server/http/errors";
import { enforce } from "@/server/rate-limit/enforce";
import { RULES } from "@/server/rate-limit/rules";

/**
 * POST /api/v1/auth/signup { name, email, password }.
 * Answers 202 with the same body whether or not the email is already
 * registered. In invite-only mode (ADR-002) answers 403. Over a limit: 429
 * with Retry-After.
 */
export const POST = withErrorHandling(async (request) => {
  if (env().SIGNUP_MODE === "invite_only") {
    throw new ApiError(403, "forbidden", "Sign-up is by invitation only.");
  }
  const input = signupSchema.parse(await request.json().catch(() => null));
  const now = new Date();
  // Counted for every email typed, registered or not, so a limit never
  // reveals which addresses have an account.
  await enforce(RULES.signupIp, clientIpForLimits(request), now);
  await enforce(RULES.signupEmail, input.email, now);
  await signUp(input, { now, ip: clientIp(request) });
  return Response.json(CHECK_EMAIL_RESPONSE, { status: 202 });
});
