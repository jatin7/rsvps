CREATE TABLE "rate_limit_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bucket" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "rate_limit_event_key_idx" ON "rate_limit_event" USING btree ("bucket","key_hash","created_at");--> statement-breakpoint
CREATE INDEX "rate_limit_event_created_at_idx" ON "rate_limit_event" USING btree ("created_at");