import { eq } from "drizzle-orm";
import { z } from "zod";
import { withAdmin } from "@/server/auth/guard";
import { db } from "@/server/db/client";
import { roles, userRoles, users } from "@/server/db/schema";
import { notFound } from "@/server/http/errors";

/** GET /api/v1/admin/users/:id: one user and their roles. ADMIN only. */
export const GET = withAdmin<{ params: Promise<{ id: string }> }>(
  async (_request, { params }) => {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw notFound("User not found.");
    const [row] = await db()
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        status: users.status,
      })
      .from(users)
      .where(eq(users.id, id));
    if (!row) throw notFound("User not found.");
    const roleRows = await db()
      .select({ name: roles.name })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(eq(userRoles.userId, id));
    return Response.json(
      { user: { ...row, roles: roleRows.map((r) => r.name).sort() } },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
);
