ALTER TABLE "event" ALTER COLUMN "starts_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ALTER COLUMN "time_zone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_schedule_required_after_draft" CHECK ("event"."status" = 'DRAFT' OR ("event"."starts_at" IS NOT NULL AND "event"."time_zone" IS NOT NULL));