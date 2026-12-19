import { secureCookies } from "@/server/auth/cookie-options";
import { withUser } from "@/server/auth/guard";
import { clearedSessionCookie, endSession } from "@/server/auth/session";
import { recordAudit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import { clientIp } from "@/server/http/client-ip";

/**
 * POST /api/v1/auth/logout. Ends the session on the server, then clears the
 * cookie. Needs the CSRF token, so another site can't sign someone out.
 */
export const POST = withUser(
  async (request, { user, now }) => {
    await endSession(db(), request, now);
    await recordAudit(db(), {
      actorUserId: user.id,
      action: "auth.logout",
      targetType: "user",
      targetId: user.id,
      ip: clientIp(request),
    });
    return new Response(null, {
      status: 204,
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": clearedSessionCookie(secureCookies()),
      },
    });
  },
  { allowUnverified: true },
);
