// A test-only stand-in for any owned resource (events, families, guest lists
// arrive in later tickets). `?owner=<user id>` says who owns it; id "missing"
// is a resource that doesn't exist. Both must answer the same to a stranger.
import { requireOwner, withUser } from "@/server/auth/guard";

export const GET = withUser<{ params: Promise<{ id: string }> }>(
  async (request, { user, params }) => {
    const { id } = await params;
    const owner = new URL(request.url).searchParams.get("owner");
    const resource = id === "missing" || !owner ? null : { id, ownerId: owner };
    const allowed = new URL(request.url).searchParams.get("adminOverride");
    requireOwner(user, resource, allowed ? { alsoAllow: ["ADMIN"] } : {});
    return Response.json({ id, ownerId: owner });
  },
);
