import { eq, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { roleName, roles, userRoles, users } from "@/server/db/schema";

export const ROLE_NAMES = roleName.enumValues;

/** Development only. It has no password until sign-in exists (ticket 09). */
export const SAMPLE_ADMIN = {
  email: "admin@rsvp.test",
  name: "Sample Admin",
} as const;

export interface SeedResult {
  roles: readonly string[];
  sampleAdminId?: string;
}

/**
 * Creates the fixed roles and, when asked, a sample admin user. Safe to run
 * again: nothing is duplicated.
 */
export async function seedDatabase(
  database: Database,
  options: { sampleData: boolean },
): Promise<SeedResult> {
  return database.transaction(async (tx) => {
    await tx
      .insert(roles)
      .values(ROLE_NAMES.map((name) => ({ name })))
      .onConflictDoNothing({ target: roles.name });

    if (!options.sampleData) return { roles: ROLE_NAMES };

    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(sql`lower(${users.email})`, SAMPLE_ADMIN.email));
    const adminId =
      existing?.id ??
      (
        await tx
          .insert(users)
          .values({ ...SAMPLE_ADMIN, emailVerifiedAt: sql`now()` })
          .returning({ id: users.id })
      )[0]!.id;

    const [adminRole] = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, "ADMIN"));
    await tx
      .insert(userRoles)
      .values({ userId: adminId, roleId: adminRole!.id })
      .onConflictDoNothing();

    return { roles: ROLE_NAMES, sampleAdminId: adminId };
  });
}
