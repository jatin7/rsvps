// Identity: users, roles, sessions, one-time tokens and the audit trail
// (tickets 03 and 06).
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  jsonb,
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
export const authTokenPurpose = pgEnum("auth_token_purpose", [
  "EMAIL_VERIFY",
  "PASSWORD_RESET",
  "USER_INVITE",
]);

// "app_user", not "user": USER is a reserved word in PostgreSQL, and an
// unquoted `select * from user` returns the current role, not this table.
export const users = pgTable(
  "app_user",
  {
    id: id(),
    email: text().notNull(),
    name: text().notNull(),
    // Null until a password is set: invited and social-only users have none.
    passwordHash: text(),
    status: userStatus().notNull().default("ACTIVE"),
    emailVerifiedAt: instant(),
    // Placeholders for TOTP MFA (ticket 46). Nothing reads them yet.
    mfaEnabled: boolean().notNull().default(false),
    mfaSecret: text(),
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

// Server-side sessions, so that disabling a user can end them at once
// (ADR-011). Only hashes of the client address and user agent are kept.
export const sessions = pgTable(
  "session",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // SHA-256 of the random token in the session cookie. The token itself is
    // never stored.
    tokenHash: text().notNull().unique("session_token_hash_key"),
    expiresAt: instant().notNull(),
    revokedAt: instant(),
    ipHash: text(),
    userAgentHash: text(),
    ...timestamps(),
  },
  (t) => [
    index("session_user_id_idx").on(t.userId),
    index("session_expires_at_idx").on(t.expiresAt),
  ],
);

// One-time tokens for email verification, password reset and invitations.
// Only the hash is stored; the token itself goes to the user and is never
// kept (ADR-007: tokens are random, at least 128 bits).
export const authTokens = pgTable(
  "auth_token",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: authTokenPurpose().notNull(),
    tokenHash: text().notNull().unique("auth_token_token_hash_key"),
    expiresAt: instant().notNull(),
    usedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [index("auth_token_user_id_purpose_idx").on(t.userId, t.purpose)],
);

// Append-only: rows are inserted and never changed or removed. Application
// code goes through recordAudit() in ../audit.ts, and a trigger in the
// database refuses UPDATE and DELETE (migration "audit-log-append-only").
// actor_user_id has no foreign key, so deleting a user cannot touch the
// trail. Keep metadata to IDs: no secrets and no personal data.
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    actorUserId: uuid(),
    action: text().notNull(),
    targetType: text(),
    targetId: text(),
    metadata: jsonb()
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    ip: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_log_actor_idx").on(t.actorUserId, t.createdAt),
    index("audit_log_target_idx").on(t.targetType, t.targetId),
    index("audit_log_created_at_idx").on(t.createdAt),
  ],
);
