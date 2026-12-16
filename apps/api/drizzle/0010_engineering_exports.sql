CREATE TABLE "design_exports" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"drawing_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	"actor" uuid NOT NULL,
	"name" text NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease" uuid,
	"claimed" timestamp with time zone,
	"message" text DEFAULT '' NOT NULL,
	"manifest" jsonb NOT NULL,
	"payload" jsonb,
	"sha" text,
	"bytes" integer,
	"content" text
);
--> statement-breakpoint
ALTER TABLE "design_exports" ADD CONSTRAINT "design_exports_org_id_workspace_id_drawing_id_version_design_versions_org_id_workspace_id_drawing_id_version_fk" FOREIGN KEY ("org_id","workspace_id","drawing_id","version") REFERENCES "public"."design_versions"("org_id","workspace_id","drawing_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "design_exports_history" ON "design_exports" USING btree ("org_id","workspace_id","drawing_id","created");--> statement-breakpoint
CREATE INDEX "export_pending" ON "design_exports" USING btree ("state","created");
--> statement-breakpoint
ALTER TABLE design_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_exports FORCE ROW LEVEL SECURITY;
CREATE POLICY export_scope ON design_exports TO sc_runtime
 USING (org_id=nullif(current_setting('app.org',true),'')::uuid
   AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid AND public.drawing_access(false))
 WITH CHECK (org_id=nullif(current_setting('app.org',true),'')::uuid
   AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid AND public.drawing_access(true));
GRANT SELECT,INSERT ON design_exports TO sc_runtime;
GRANT UPDATE (state,content,payload,lease,message) ON design_exports TO sc_runtime;
GRANT USAGE ON SCHEMA public TO sc_exporter;
CREATE POLICY export_processing ON design_exports TO sc_exporter USING (true);
GRANT SELECT ON design_exports TO sc_exporter;
GRANT UPDATE (lease,claimed,progress,state,attempts,message,content,bytes,sha,payload) ON design_exports TO sc_exporter;
CREATE FUNCTION public.export_brand() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('organization',o.name,'color',p.color) FROM public.organization_profiles p
 JOIN public.organizations o ON o.id=p.org_id WHERE p.org_id=nullif(current_setting('app.org',true),'')::uuid
 AND public.drawing_access(false)
$$;
REVOKE ALL ON FUNCTION public.export_brand() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.export_brand() TO sc_runtime;
