// A test-only stand-in for any feature that needs a verified email.
import { withUser } from "@/server/auth/guard";

export const GET = withUser(async (_request, { user }) =>
  Response.json({ ok: true, userId: user.id }),
);

/** Stands in for any endpoint that changes data. */
export const POST = withUser(async (_request, { user }) =>
  Response.json({ changed: true, userId: user.id }),
);
