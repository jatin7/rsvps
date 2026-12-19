import { verifyEmailSchema } from "@/lib/auth-schemas";
import { verifyEmail } from "@/server/auth/email-verification";
import { clientIp, clientIpForLimits } from "@/server/http/client-ip";
import { ApiError, withErrorHandling } from "@/server/http/errors";
import { enforce } from "@/server/rate-limit/enforce";
import { RULES } from "@/server/rate-limit/rules";

/**
 * POST /api/v1/auth/verify-email { token }.
 * The token works once and for 24 hours. A wrong, used or expired token all
 * answer the same: 400 `invalid_token`.
 */
export const POST = withErrorHandling(async (request) => {
  const { token } = verifyEmailSchema.parse(
    await request.json().catch(() => null),
  );
  const now = new Date();
  await enforce(RULES.tokenConfirm, clientIpForLimits(request), now);
  const ok = await verifyEmail(token, {
    now,
    ip: clientIp(request),
  });
  if (!ok) {
    throw new ApiError(
      400,
      "invalid_token",
      "This link is invalid or has expired. Request a new one.",
    );
  }
  return Response.json({ status: "verified" });
});
