ALTER TABLE "equipment_revisions" ADD COLUMN "retired" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "retired" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
GRANT UPDATE (retired) ON equipment_revisions, clients TO sc_runtime;
