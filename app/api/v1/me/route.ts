import { withUser } from "@/server/auth/guard";

/** GET /api/v1/me: the signed-in user. Open to unverified users too, so the app can tell them to verify. */
export const GET = withUser(
  async (_request, { user }) =>
    Response.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerifiedAt !== null,
          roles: user.roles,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    ),
  { allowUnverified: true },
);
