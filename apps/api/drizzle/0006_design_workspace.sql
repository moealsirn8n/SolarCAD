CREATE TABLE "catalog_examples" (
	"key" text PRIMARY KEY NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "catalog_examples_id_unique" UNIQUE("id")
);
--> statement-breakpoint
ALTER TABLE "local_designer_drawings" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "local_designer_drawings" ADD COLUMN "primary_for" uuid;--> statement-breakpoint
ALTER TABLE "local_designer_drawings" ADD CONSTRAINT "local_designer_drawings_org_id_workspace_id_primary_for_projects_org_id_workspace_id_id_fk" FOREIGN KEY ("org_id","workspace_id","primary_for") REFERENCES "public"."projects"("org_id","workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local_designer_drawings" ADD CONSTRAINT "one_primary_design" UNIQUE("org_id","workspace_id","primary_for");
--> statement-breakpoint
INSERT INTO catalog_examples(key) VALUES ('module'),('inverter');
GRANT SELECT ON catalog_examples TO sc_runtime;
GRANT UPDATE (archived,primary_for) ON local_designer_drawings TO sc_runtime;
GRANT UPDATE (name), DELETE ON project_files TO sc_runtime;
CREATE POLICY file_delete ON project_files AS RESTRICTIVE FOR DELETE TO sc_runtime USING (public.drawing_access(true));
