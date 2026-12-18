import { ApiError } from "./errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Cross-site request forgery check for handlers that change data. Browsers
 * always send an Origin header on cross-site POST, PUT, PATCH and DELETE, so
 * a request whose Origin isn't this app's is refused. Together with
 * SameSite=Lax cookies (ADR-011) and JSON-only bodies (a cross-site <form>
 * can't send JSON), this is the app's CSRF protection.
 *
 * A request with no Origin header (a server-to-server call or a test) is
 * allowed: forged browser requests always carry one.
 */
export function assertSameOrigin(request: Request, appUrl: () => string): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;

  const origin = request.headers.get("origin");
  if (origin === null) return;
  if (origin !== new URL(appUrl()).origin) {
    throw new ApiError(
      403,
      "forbidden",
      "This request came from another site and was refused.",
    );
  }
}
