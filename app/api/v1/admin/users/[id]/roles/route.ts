import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withAdmin } from "@/server/auth/guard";
import { audit } from "@/server/db/audit";
import { db } from "@/server/db/client";
import { roleName, roles, userRoles, users } from "@/server/db/schema";
import { ApiError, notFound } from "@/server/http/errors";
import { clientIp } from "@/server/http/client-ip";

const bodySchema = z.object({ roles: z.array(z.enum(roleName.enumValues)) });

/**
 * PUT /api/v1/admin/users/:id/roles: replaces a user's roles. ADMIN only.
 * Everyone keeps USER. An admin can't remove their own ADMIN role, so the
 * system can't be left without one by accident. The change and its audit
 * entry (`user.roles_changed`, with the before and after) commit together.
 */
export const PUT = withAdmin<{ params: Promise<{ id: string }> }>(
  async (request, { user, params }) => {
    const { id } = await params;
    const input = bodySchema.parse(await request.json().catch(() => ({})));
    const wanted = [...new Set([...input.roles, "USER" as const])].sort();

    if (!z.uuid().safeParse(id).success) throw notFound("User not found.");
    if (id === user.id && !wanted.includes("ADMIN")) {
      throw new ApiError(
        409,
        "conflict",
        "You can't remove your own admin role.",
      );
    }

    const result = await db().transaction(async (tx) => {
      const [target] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, id))
        .for("update");
      if (!target) throw notFound("User not found.");

      const before = (
        await tx
          .select({ name: roles.name })
          .from(userRoles)
          .innerJoin(roles, eq(roles.id, userRoles.roleId))
          .where(eq(userRoles.userId, id))
      )
        .map((r) => r.name)
        .sort();

      if (before.join() !== wanted.join()) {
        await tx.delete(userRoles).where(eq(userRoles.userId, id));
        const rows = await tx
          .select({ id: roles.id })
          .from(roles)
          .where(inArray(roles.name, wanted));
        await tx
          .insert(userRoles)
          .values(rows.map((role) => ({ userId: id, roleId: role.id })));
        await audit(
          tx,
          user,
          "user.roles_changed",
          { type: "user", id },
          { from: before, to: wanted },
          clientIp(request),
        );
      }
      return { before, roles: wanted };
    });

    return Response.json(
      { user: { id, roles: result.roles } },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
);
