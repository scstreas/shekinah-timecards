CREATE TABLE "invitation_templates" (
	"id" integer PRIMARY KEY,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	"timecard_instructions" text NOT NULL
);
