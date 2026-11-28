CREATE TABLE "holidays" (
	"id" serial PRIMARY KEY,
	"day" date NOT NULL UNIQUE,
	"name" text NOT NULL,
	"regular" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weekly_timecards" (
	"id" serial PRIMARY KEY,
	"employee_id" text NOT NULL,
	"week_start" date NOT NULL,
	"status" text DEFAULT 'submitted' NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" text,
	"review_note" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "annual_salary" numeric(12,2);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "fte" numeric(5,4) DEFAULT '1' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "weekly_timecards_employee_week_idx" ON "weekly_timecards" ("employee_id","week_start");--> statement-breakpoint
CREATE INDEX "weekly_timecards_week_idx" ON "weekly_timecards" ("week_start");--> statement-breakpoint
ALTER TABLE "weekly_timecards" ADD CONSTRAINT "weekly_timecards_employee_id_employees_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id");