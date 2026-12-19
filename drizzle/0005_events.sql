CREATE TYPE "public"."collaborator_role" AS ENUM('MANAGER');--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED');--> statement-breakpoint
CREATE TABLE "event_collaborator" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "collaborator_role" DEFAULT 'MANAGER' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_collaborator_event_user_key" UNIQUE("event_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"time_zone" text NOT NULL,
	"location" text,
	"description_html" text,
	"description_json" jsonb,
	"flyer_object_key" text,
	"theme_color" text,
	"rsvp_deadline" timestamp with time zone,
	"max_guests_per_rsvp" integer,
	"status" "event_status" DEFAULT 'DRAFT' NOT NULL,
	"public_invite_token" text,
	"published_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_public_invite_token_key" UNIQUE("public_invite_token"),
	CONSTRAINT "event_ends_after_start" CHECK ("event"."ends_at" >= "event"."starts_at"),
	CONSTRAINT "event_max_guests_positive" CHECK ("event"."max_guests_per_rsvp" >= 1),
	CONSTRAINT "event_deadline_before_start" CHECK ("event"."rsvp_deadline" <= "event"."starts_at"),
	CONSTRAINT "event_title_not_blank" CHECK (length(btrim("event"."title")) > 0),
	CONSTRAINT "event_time_zone_not_blank" CHECK (length(btrim("event"."time_zone")) > 0),
	CONSTRAINT "event_theme_color_hex" CHECK ("event"."theme_color" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
ALTER TABLE "event_collaborator" ADD CONSTRAINT "event_collaborator_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_collaborator" ADD CONSTRAINT "event_collaborator_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_owner_user_id_app_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."app_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_collaborator_user_id_idx" ON "event_collaborator" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "event_owner_user_id_idx" ON "event" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "event_status_idx" ON "event" USING btree ("status");--> statement-breakpoint
CREATE INDEX "event_starts_at_idx" ON "event" USING btree ("starts_at");