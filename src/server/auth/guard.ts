// Handler wrappers for protected endpoints. Authentication lives here, in
// the handlers, not in Next.js middleware, so the API tests exercise it
// (docs/testing.md).
import { db } from "@/server/db/client";
import { ApiError, withErrorHandling } from "@/server/http/errors";
import { currentUser, type AuthUser } from "./session";

export interface WithUserOptions {
  /**
   * Let a user whose email isn't verified yet through. Default false: every
   * protected feature needs a verified email (ticket 09).
   */
  allowUnverified?: boolean;
}

/**
 * Wraps a handler so it only runs for a signed-in user, and passes it that
 * user. Answers 401 when nobody is signed in, and 403 `email_not_verified`
 * for an unverified user unless `allowUnverified` is set. Errors leave in
 * the standard envelope, as with withErrorHandling.
 */
export function withUser<Context = unknown>(
  handler: (
    request: Request,
    context: Context & { user: AuthUser; now: Date },
  ) => Promise<Response>,
  { allowUnverified = false }: WithUserOptions = {},
) {
  return withErrorHandling<Context>(async (request, context) => {
    // The one place a protected request reads the clock; handlers get it as
    // `context.now` (docs/testing.md, "Time").
    // eslint-disable-next-line no-restricted-syntax
    const now = new Date();
    const user = await currentUser(db(), request, now);
    if (!user) {
      throw new ApiError(401, "unauthorized", "Sign in to continue.");
    }
    if (!allowUnverified && user.emailVerifiedAt === null) {
      throw new ApiError(
        403,
        "email_not_verified",
        "Verify your email address to use this feature.",
      );
    }
    return handler(request, { ...context, user, now });
  });
}
