import { loginSchema } from "@/lib/auth-schemas";
import { csrfTokenFor } from "@/server/auth/csrf-token";
import { secureCookies } from "@/server/auth/cookie-options";
import { logIn } from "@/server/auth/login";
import { sessionCookie } from "@/server/auth/session";
import { clientIp, clientIpForLimits } from "@/server/http/client-ip";
import { ApiError, withErrorHandling } from "@/server/http/errors";

/**
 * POST /api/v1/auth/login { email, password }.
 * 200 sets the session cookie and returns the user and the session's CSRF
 * token. Every failure is the same 401 "Invalid email or password."
 */
export const POST = withErrorHandling(async (request) => {
  const input = loginSchema.parse(await request.json().catch(() => null));
  const result = await logIn(input, {
    request,
    now: new Date(),
    ip: clientIp(request),
    limitIp: clientIpForLimits(request),
  });
  if (!result) {
    throw new ApiError(401, "unauthorized", "Invalid email or password.");
  }
  return Response.json(
    { user: result.user, csrfToken: csrfTokenFor(result.session.id) },
    {
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": sessionCookie(
          result.session.token,
          result.session.expiresAt,
          secureCookies(),
        ),
      },
    },
  );
});
