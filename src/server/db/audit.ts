// The only way application code writes to audit_log. It exports one function
// that inserts; there is no update or delete, and the database refuses both
// as well (migration "audit-log-append-only").
import type { Database } from "./client";
import { auditLog } from "./schema";

export interface AuditEvent {
  /** Who did it. Null for the system or an anonymous visitor. */
  actorUserId?: string | null;
  /** What happened, e.g. "user.disabled". */
  action: string;
  targetType?: string;
  targetId?: string;
  /** IDs and flags only: never secrets or personal data. */
  metadata?: Record<string, unknown>;
  ip?: string;
}

/** Appends one row. Pass a transaction to commit it with the change it records. */
export async function recordAudit(
  database: Pick<Database, "insert">,
  event: AuditEvent,
): Promise<void> {
  await database.insert(auditLog).values({
    actorUserId: event.actorUserId ?? null,
    action: event.action,
    targetType: event.targetType,
    targetId: event.targetId,
    metadata: event.metadata ?? {},
    ip: event.ip,
  });
}

/**
 * The usual way to record something a signed-in person did:
 * `audit(tx, user, "user.roles_changed", { type: "user", id }, { from, to })`.
 * Pass the transaction that makes the change so both commit or neither does.
 */
export function audit(
  database: Pick<Database, "insert">,
  actor: { id: string },
  action: string,
  target?: { type: string; id: string },
  metadata?: Record<string, unknown>,
  ip?: string,
): Promise<void> {
  return recordAudit(database, {
    actorUserId: actor.id,
    action,
    targetType: target?.type,
    targetId: target?.id,
    metadata,
    ip,
  });
}
