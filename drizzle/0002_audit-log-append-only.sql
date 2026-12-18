-- audit_log is append-only (ticket 06). Application code has no update or
-- delete path; this trigger makes the database refuse them too, so a bug or
-- a stray query cannot rewrite history. TRUNCATE is deliberately not blocked:
-- the test harness and db:reset use it on throwaway databases.
CREATE FUNCTION "audit_log_refuse_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "audit_log_append_only"
BEFORE UPDATE OR DELETE ON "audit_log"
FOR EACH ROW EXECUTE FUNCTION "audit_log_refuse_change"();
