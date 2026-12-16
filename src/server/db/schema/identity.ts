// Users and roles: the minimum the seed needs (ticket 03). Ticket 06 adds
// the remaining identity columns and tables (password, MFA, sessions,
// tokens, audit log).
import { sql } from "drizzle-orm";
import {
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, instant, timestamps } from "./columns";

export const roleName = pgEnum("role_name", ["ADMIN", "MANAGER", "USER"]);
export const userStatus = pgEnum("user_status", ["ACTIVE", "DISABLED"]);

// "app_user", not "user": USER is a reserved word in PostgreSQL, and an
// unquoted `select * from user` returns the current role, not this table.
export const users = pgTable(
  "app_user",
  {
    id: id(),
    email: text().notNull(),
    name: text().notNull(),
    status: userStatus().notNull().default("ACTIVE"),
    emailVerifiedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    // Emails are unique regardless of case.
    uniqueIndex("app_user_email_lower_key").on(sql`lower(${t.email})`),
  ],
);

export const roles = pgTable("role", {
  id: id(),
  name: roleName().notNull().unique(),
  ...timestamps(),
});

export const userRoles = pgTable(
  "user_role",
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: uuid()
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.roleId] }),
    index("user_role_role_id_idx").on(t.roleId),
  ],
);
