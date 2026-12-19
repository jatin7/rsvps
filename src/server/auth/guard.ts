// Handler wrappers for protected endpoints. Authentication lives here, in
// the handlers, not in Next.js middleware, so the API tests exercise it
// (docs/testing.md).
import { db } from "@/server/db/client";
import { ApiError, withErrorHandling } from "@/server/http/errors";
import { CSRF_HEADER, isValidCsrfToken } from "./csrf-token";
import { currentUser, type AuthUser, type RoleName } from "./session";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface WithUserOptions {
  /**
   * Let a user whose email isn't verified yet through. Default false: every
   * protected feature needs a verified email (ticket 09).
   */
  allowUnverified?: boolean;
}

/**
 * Wraps a handler so it only runs for a signed-in user, and passes it that
 * user. Answers 401 when nobody is signed in, 403 `forbidden` when a request
 * that changes data lacks the session's CSRF token, and 403
 * `email_not_verified` for an unverified user unless `allowUnverified` is set. Errors leave in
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
    // Requests that change data must carry the session's CSRF token.
    if (
      !SAFE_METHODS.has(request.method.toUpperCase()) &&
      !isValidCsrfToken(user.sessionId, request.headers.get(CSRF_HEADER))
    ) {
      throw new ApiError(
        403,
        "forbidden",
        "The request is missing a valid CSRF token. Reload the page and try again.",
      );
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

/**
 * Answers 403 unless the user holds at least one of these roles. Roles come
 * from the database on every request (see userForSession), never from the
 * client. A 403 here is safe: the existence of an admin endpoint isn't secret,
 * unlike the existence of someone's event (see requireOwner).
 */
export function requireRole(user: AuthUser, ...allowed: RoleName[]): void {
  if (!user.roles.some((role) => allowed.includes(role))) {
    throw new ApiError(
      403,
      "forbidden",
      "You don't have permission to do this.",
    );
  }
}

/**
 * Like withUser, for endpoints only some roles may use. Order of answers: 401
 * (not signed in), 403 (no CSRF token, email not verified, or wrong role).
 * The role check comes after the others, so an anonymous caller learns
 * nothing about what the endpoint needs.
 */
export function withRole<Context = unknown>(
  allowed: RoleName[],
  handler: (
    request: Request,
    context: Context & { user: AuthUser; now: Date },
  ) => Promise<Response>,
  options: WithUserOptions = {},
) {
  return withUser<Context>(async (request, context) => {
    requireRole(context.user, ...allowed);
    return handler(request, context);
  }, options);
}

/** Shorthand for the most common case. */
export const withAdmin = <Context = unknown>(
  handler: Parameters<typeof withRole<Context>>[1],
) => withRole<Context>(["ADMIN"], handler);

/**
 * Ownership, checked on its own, whatever the caller's role. Pass what you
 * loaded (or null if nothing matched); anything not owned by the user answers
 * **404**, the same as a resource that doesn't exist, so existence isn't
 * leaked. Returns the resource, narrowed to non-null.
 *
 * `alsoAllow` names roles that may see other people's resources for a
 * specific, audited reason (say, an admin tool). Leave it out by default:
 * an admin owns what they created, like anyone.
 *
 * Ticket 42 extends this for event collaborators.
 */
export function requireOwner<T extends { ownerId: string }>(
  user: AuthUser,
  resource: T | null | undefined,
  options: { alsoAllow?: RoleName[] } = {},
): T {
  if (
    !resource ||
    (resource.ownerId !== user.id &&
      !user.roles.some((role) => options.alsoAllow?.includes(role)))
  ) {
    throw new ApiError(404, "not_found", "Not found.");
  }
  return resource;
}
