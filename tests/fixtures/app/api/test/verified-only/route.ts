// A test-only stand-in for any feature that needs a verified email.
import { withUser } from "@/server/auth/guard";

export const GET = withUser(async (_request, { user }) =>
  Response.json({ ok: true, userId: user.id }),
);
