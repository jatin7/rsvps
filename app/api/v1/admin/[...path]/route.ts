import { withAdmin } from "@/server/auth/guard";
import { notFound } from "@/server/http/errors";

/**
 * Everything under /api/v1/admin needs ADMIN, including paths that don't
 * exist yet: this catch-all runs the guard first, so a USER gets 403 and an
 * anonymous caller 401 whatever they ask for. Real admin endpoints live in
 * their own folders, wrapped in withAdmin, and take precedence.
 */
const adminFallback = withAdmin(async () => {
  throw notFound("No API endpoint matches this path.");
});

export {
  adminFallback as GET,
  adminFallback as POST,
  adminFallback as PUT,
  adminFallback as PATCH,
  adminFallback as DELETE,
};
