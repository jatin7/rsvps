import { csrfTokenFor } from "@/server/auth/csrf-token";
import { withUser } from "@/server/auth/guard";

/** GET /api/v1/auth/csrf: the signed-in session's CSRF token, for pages loaded after sign-in. */
export const GET = withUser(
  async (_request, { user }) =>
    Response.json(
      { csrfToken: csrfTokenFor(user.sessionId) },
      { headers: { "Cache-Control": "no-store" } },
    ),
  { allowUnverified: true },
);
