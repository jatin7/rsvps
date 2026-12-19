/**
 * The caller's address for the audit log, from the proxy's header. Our
 * reverse proxy sets x-forwarded-for; without it (tests, direct calls) there
 * is none. Used for records only, never for access decisions.
 */
export function clientIp(request: Request): string | undefined {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || undefined;
}

/**
 * The caller's address for rate limiting. Caddy replaces any
 * x-forwarded-for a client sends with the real address, and the last entry is
 * the one our own proxy wrote, so it is the one to trust; an earlier entry
 * could have been typed by the caller. Undefined without a proxy header
 * (tests, direct calls): limits keyed on it are then skipped, which is safe
 * because the app only listens on localhost behind the proxy.
 */
export function clientIpForLimits(request: Request): string | undefined {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",").at(-1)?.trim() || undefined;
}
