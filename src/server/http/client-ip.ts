/**
 * The caller's address for the audit log, from the proxy's header. Our
 * reverse proxy sets x-forwarded-for; without it (tests, direct calls) there
 * is none. Used for records only, never for access decisions.
 */
export function clientIp(request: Request): string | undefined {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || undefined;
}
