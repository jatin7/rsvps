import { passwordResetConfirmSchema } from "@/lib/auth-schemas";
import { confirmPasswordReset } from "@/server/auth/password-reset";
import { clientIp } from "@/server/http/client-ip";
import { ApiError, withErrorHandling } from "@/server/http/errors";

/**
 * POST /api/v1/auth/password-reset/confirm { token, newPassword }.
 * The token works once and for 30 minutes. A wrong, used or expired token
 * all answer the same: 400 `invalid_token`. Success ends every session of
 * the user; they sign in again with the new password.
 */
export const POST = withErrorHandling(async (request) => {
  const input = passwordResetConfirmSchema.parse(
    await request.json().catch(() => null),
  );
  const ok = await confirmPasswordReset(input, {
    now: new Date(),
    ip: clientIp(request),
  });
  if (!ok) {
    throw new ApiError(
      400,
      "invalid_token",
      "This link is invalid or has expired. Request a new one.",
    );
  }
  return Response.json({ status: "password_changed" });
});
