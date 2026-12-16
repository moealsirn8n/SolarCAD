CREATE TABLE "equipment_revisions" (
	"org_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "equipment_revisions_org_id_id_version_pk" PRIMARY KEY("org_id","id","version")
);
--> statement-breakpoint
CREATE TABLE "project_files" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site" uuid,
	"model" uuid,
	"revision" integer,
	"name" text NOT NULL,
	"sha" text NOT NULL,
	"content" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"project_id" uuid NOT NULL,
	CONSTRAINT "locations_org_id_workspace_id_id_pk" PRIMARY KEY("org_id","workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"reference" text NOT NULL,
	CONSTRAINT "projects_org_id_workspace_id_id_pk" PRIMARY KEY("org_id","workspace_id","id"),
	CONSTRAINT "projects_org_id_workspace_id_reference_unique" UNIQUE("org_id","workspace_id","reference")
);
--> statement-breakpoint
ALTER TABLE "local_designer_drawings" ADD COLUMN "site" uuid;--> statement-breakpoint
ALTER TABLE "equipment_revisions" ADD CONSTRAINT "equipment_revisions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_org_id_workspace_id_site_locations_org_id_workspace_id_id_fk" FOREIGN KEY ("org_id","workspace_id","site") REFERENCES "public"."locations"("org_id","workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_org_id_model_revision_equipment_revisions_org_id_id_version_fk" FOREIGN KEY ("org_id","model","revision") REFERENCES "public"."equipment_revisions"("org_id","id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_org_id_workspace_id_project_id_projects_org_id_workspace_id_id_fk" FOREIGN KEY ("org_id","workspace_id","project_id") REFERENCES "public"."projects"("org_id","workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_org_id_workspace_id_workspaces_org_id_workspace_id_fk" FOREIGN KEY ("org_id","workspace_id") REFERENCES "public"."workspaces"("org_id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local_designer_drawings" ADD CONSTRAINT "local_designer_drawings_org_id_workspace_id_site_locations_org_id_workspace_id_id_fk" FOREIGN KEY ("org_id","workspace_id","site") REFERENCES "public"."locations"("org_id","workspace_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE project_files ADD CONSTRAINT one_parent CHECK (
 (site IS NOT NULL AND model IS NULL AND revision IS NULL) OR
 (site IS NULL AND model IS NOT NULL AND revision IS NOT NULL)
);
CREATE INDEX drawings_by_site ON local_designer_drawings(org_id,workspace_id,site) WHERE site IS NOT NULL;
GRANT SELECT, INSERT ON projects, locations, project_files, equipment_revisions TO sc_runtime;
GRANT UPDATE (data,version,reference) ON projects TO sc_runtime;
GRANT UPDATE (data,version) ON locations TO sc_runtime;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['projects','locations','equipment_revisions','project_files'] LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
   EXECUTE format('CREATE POLICY organization ON %I TO sc_runtime USING (org_id=nullif(current_setting(''app.org'',true),'''')::uuid)',t);
   EXECUTE format('CREATE POLICY member_access ON %I AS RESTRICTIVE TO sc_runtime USING (public.drawing_access(false)) WITH CHECK (public.drawing_access(true))',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['projects','locations','project_files'] LOOP
   EXECUTE format('CREATE POLICY workspace ON %I AS RESTRICTIVE TO sc_runtime USING (workspace_id=nullif(current_setting(''app.workspace'',true),'''')::uuid %s) WITH CHECK (workspace_id=nullif(current_setting(''app.workspace'',true),'''')::uuid)',t,CASE WHEN t='project_files' THEN 'OR model IS NOT NULL' ELSE '' END);
 END LOOP;
END $$;
