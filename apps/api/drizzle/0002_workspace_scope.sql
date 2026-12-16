CREATE TABLE "audit_events" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" text NOT NULL,
	"request_id" text NOT NULL,
	"action" text NOT NULL,
	"drawing_id" uuid NOT NULL,
	"version" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" text NOT NULL,
	"request_id" text NOT NULL,
	"action" text NOT NULL,
	"drawing_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"published" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_org_id_workspace_id_pk" PRIMARY KEY("org_id","workspace_id")
);
--> statement-breakpoint
ALTER TABLE "local_sld_revisions" DROP CONSTRAINT "local_sld_revisions_drawing_id_local_designer_drawings_id_fk";
--> statement-breakpoint
ALTER TABLE "local_sld_revisions" DROP CONSTRAINT "local_sld_revisions_drawing_id_version_pk";--> statement-breakpoint
ALTER TABLE local_designer_drawings DROP CONSTRAINT local_designer_drawings_pkey;
--> statement-breakpoint
-- No historical record belongs to a customer. Reserve the local-only namespace.
INSERT INTO organizations (id,name) VALUES ('00000000-0000-4000-8000-000000000001','Local sandbox');
INSERT INTO workspaces (org_id,workspace_id,name) VALUES
 ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','Local drafts');
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['local_designer_drawings','local_sld_revisions'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN org_id uuid NOT NULL DEFAULT %L, ADD COLUMN workspace_id uuid NOT NULL DEFAULT %L',
      t,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002');
    EXECUTE format('ALTER TABLE %I ALTER COLUMN org_id DROP DEFAULT, ALTER COLUMN workspace_id DROP DEFAULT',t);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE "local_designer_drawings" ADD CONSTRAINT "local_designer_drawings_org_id_workspace_id_id_pk" PRIMARY KEY("org_id","workspace_id","id");--> statement-breakpoint
ALTER TABLE "local_sld_revisions" ADD CONSTRAINT "local_sld_revisions_org_id_workspace_id_drawing_id_version_pk" PRIMARY KEY("org_id","workspace_id","drawing_id","version");--> statement-breakpoint
ALTER TABLE "local_designer_drawings" ADD COLUMN "updated" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_org_id_workspace_id_workspaces_org_id_workspace_id_fk" FOREIGN KEY ("org_id","workspace_id") REFERENCES "public"."workspaces"("org_id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_org_id_workspace_id_workspaces_org_id_workspace_id_fk" FOREIGN KEY ("org_id","workspace_id") REFERENCES "public"."workspaces"("org_id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_timeline" ON "audit_events" USING btree ("org_id","workspace_id","created","id");--> statement-breakpoint
CREATE INDEX "outbox_queue" ON "outbox" USING btree ("org_id","workspace_id","published","created");--> statement-breakpoint
ALTER TABLE "local_designer_drawings" ADD CONSTRAINT "local_designer_drawings_org_id_workspace_id_workspaces_org_id_workspace_id_fk" FOREIGN KEY ("org_id","workspace_id") REFERENCES "public"."workspaces"("org_id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local_sld_revisions" ADD CONSTRAINT "local_sld_revisions_org_id_workspace_id_drawing_id_local_designer_drawings_org_id_workspace_id_id_fk" FOREIGN KEY ("org_id","workspace_id","drawing_id") REFERENCES "public"."local_designer_drawings"("org_id","workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "drawing_recent" ON "local_designer_drawings" USING btree ("org_id","workspace_id","updated","id");
--> statement-breakpoint
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
CREATE POLICY organization_context ON organizations USING
 (id = nullif(current_setting('app.org',true),'')::uuid);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['workspaces','local_designer_drawings','local_sld_revisions','audit_events','outbox'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format($policy$CREATE POLICY workspace_context ON %I USING (
      org_id = nullif(current_setting('app.org',true),'')::uuid AND
      workspace_id = nullif(current_setting('app.workspace',true),'')::uuid
    )$policy$,t);
  END LOOP;
END $$;
GRANT USAGE ON SCHEMA public TO sc_runtime;
GRANT SELECT ON organizations,workspaces TO sc_runtime;
GRANT SELECT,INSERT ON local_designer_drawings,local_sld_revisions TO sc_runtime;
GRANT UPDATE (drawing,version,updated) ON local_designer_drawings TO sc_runtime;
GRANT INSERT ON audit_events,outbox TO sc_runtime;
