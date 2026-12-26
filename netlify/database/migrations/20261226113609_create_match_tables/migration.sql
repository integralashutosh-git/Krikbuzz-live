CREATE TABLE "balls" (
	"seq" bigserial PRIMARY KEY,
	"innings" integer NOT NULL,
	"over_number" integer NOT NULL,
	"ball_number" integer NOT NULL,
	"runs" integer NOT NULL,
	"extras" integer NOT NULL,
	"legal" boolean NOT NULL,
	"wicket" boolean NOT NULL,
	"batter" text NOT NULL,
	"bowler" text NOT NULL,
	"commentary" text NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" bigserial PRIMARY KEY,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" bigserial PRIMARY KEY,
	"innings" integer NOT NULL,
	"over_number" integer NOT NULL,
	"user_id" text NOT NULL,
	"user_name" text NOT NULL,
	"bucket" text NOT NULL,
	"points" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_cache" (
	"id" text PRIMARY KEY,
	"matches" jsonb,
	"fetched_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_balls_innings_over" ON "balls" ("innings","over_number");--> statement-breakpoint
CREATE INDEX "idx_chat_user_time" ON "chat_messages" ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_predictions_user_over" ON "predictions" ("innings","over_number","user_id");--> statement-breakpoint
CREATE INDEX "idx_predictions_open" ON "predictions" ("innings") WHERE points IS NULL;