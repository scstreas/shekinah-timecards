ALTER TABLE "employees" ADD COLUMN "non_exempt" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- The school's administrator account is salaried (exempt) and doesn't enter timecards.
UPDATE "employees" SET "non_exempt" = false WHERE lower("email") = 'treasurer@shekinahchristian.org';
