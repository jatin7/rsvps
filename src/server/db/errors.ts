const UNIQUE_VIOLATION = "23505";

/**
 * True when `error` is PostgreSQL rejecting a duplicate value, optionally
 * for one named constraint or unique index. Drizzle wraps the driver's
 * error, so this looks through `cause` too.
 */
export function isUniqueViolation(
  error: unknown,
  constraint?: string,
): boolean {
  let current = error;
  for (let depth = 0; current && depth < 5; depth++) {
    const candidate = current as { code?: unknown; constraint?: unknown };
    if (candidate.code === UNIQUE_VIOLATION) {
      return constraint === undefined || candidate.constraint === constraint;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
