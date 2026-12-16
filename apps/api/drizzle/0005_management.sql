CREATE TABLE "clients" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clients_org_id_workspace_id_id_pk" PRIMARY KEY("org_id","workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "project_events" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"actor" uuid NOT NULL,
	"status" text NOT NULL,
	"reason" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_events_org_id_workspace_id_project_id_version_pk" PRIMARY KEY("org_id","workspace_id","project_id","version")
);
--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_org_id_workspace_id_workspaces_org_id_workspace_id_fk" FOREIGN KEY ("org_id","workspace_id") REFERENCES "public"."workspaces"("org_id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_events" ADD CONSTRAINT "project_events_org_id_workspace_id_project_id_projects_org_id_workspace_id_id_fk" FOREIGN KEY ("org_id","workspace_id","project_id") REFERENCES "public"."projects"("org_id","workspace_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
GRANT SELECT, INSERT ON clients, project_events TO sc_runtime;
GRANT UPDATE (version,data) ON clients TO sc_runtime;
GRANT DELETE ON locations TO sc_runtime;
CREATE POLICY writer_only ON locations AS RESTRICTIVE FOR DELETE TO sc_runtime USING (public.drawing_access(true));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients','project_events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY scope ON %I TO sc_runtime USING (
      org_id=nullif(current_setting(''app.org'',true),'''')::uuid AND
      workspace_id=nullif(current_setting(''app.workspace'',true),'''')::uuid)',t);
    EXECUTE format('CREATE POLICY membership ON %I AS RESTRICTIVE TO sc_runtime USING (public.drawing_access(false)) WITH CHECK (public.drawing_access(true))',t);
  END LOOP;
END $$;
