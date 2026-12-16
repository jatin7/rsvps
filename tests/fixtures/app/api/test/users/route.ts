// A test-only, database-backed route for the harness's example tests
// (tests/api/example-*.test.ts). The app never serves it: it lives outside
// app/, and only clients created with appDirs including tests/fixtures/app
// can reach it. It uses the same stack as real routes: the error wrapper,
// Zod validation, Drizzle, PostgreSQL constraints and the email port.
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db/client";
import { isUniqueViolation } from "@/server/db/errors";
import { roles, userRoles, users } from "@/server/db/schema";
import { emailPort } from "@/server/email";
import { ApiError, withErrorHandling } from "@/server/http/errors";

const newUser = z.object({
  name: z.string().trim().min(1, "Enter a name"),
  email: z.email("Enter a valid email address"),
});

/** POST /api/test/users: create a user and send a welcome email. */
export const POST = withErrorHandling(async (request) => {
  const input = newUser.parse(await request.json());

  let created: { id: string; email: string; name: string };
  try {
    [created] = await db()
      .insert(users)
      .values(input)
      .returning({ id: users.id, email: users.email, name: users.name });
  } catch (error) {
    if (isUniqueViolation(error, "app_user_email_lower_key")) {
      throw new ApiError(409, "conflict", "That email is already registered.");
    }
    throw error;
  }

  await emailPort().send({
    to: created.email,
    template: "welcome",
    data: { name: created.name },
    idempotencyKey: `welcome:${created.id}`,
  });
  return Response.json({ user: created }, { status: 201 });
});

/** GET /api/test/users: every user with their roles, by email. */
export const GET = withErrorHandling(async () => {
  const rows = await db()
    .select({
      email: users.email,
      name: users.name,
      verifiedAt: users.emailVerifiedAt,
      role: roles.name,
    })
    .from(users)
    .leftJoin(userRoles, eq(userRoles.userId, users.id))
    .leftJoin(roles, eq(roles.id, userRoles.roleId))
    .orderBy(asc(users.email), asc(roles.name));

  const byEmail = new Map<
    string,
    { email: string; name: string; verified: boolean; roles: string[] }
  >();
  for (const row of rows) {
    const user = byEmail.get(row.email) ?? {
      email: row.email,
      name: row.name,
      verified: row.verifiedAt !== null,
      roles: [],
    };
    if (row.role) user.roles.push(row.role);
    byEmail.set(row.email, user);
  }
  return Response.json({ users: [...byEmail.values()] });
});
