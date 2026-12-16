CREATE TABLE "yield_runs" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"drawing_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"version" integer NOT NULL,
	"name" text NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"snapshot" jsonb NOT NULL,
	"inputs" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	CONSTRAINT "yield_runs_org_id_workspace_id_drawing_id_id_pk" PRIMARY KEY("org_id","workspace_id","drawing_id","id")
);
--> statement-breakpoint
ALTER TABLE "yield_runs" ADD CONSTRAINT "yield_runs_org_id_workspace_id_drawing_id_local_designer_drawings_org_id_workspace_id_id_fk" FOREIGN KEY ("org_id","workspace_id","drawing_id") REFERENCES "public"."local_designer_drawings"("org_id","workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "yield_history" ON "yield_runs" USING btree ("org_id","workspace_id","drawing_id","created");
--> statement-breakpoint
ALTER TABLE yield_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE yield_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY yield_access ON yield_runs FOR ALL TO sc_runtime
  USING (org_id=nullif(current_setting('app.org',true),'')::uuid
    AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid AND public.drawing_access(false))
  WITH CHECK (org_id=nullif(current_setting('app.org',true),'')::uuid
    AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid AND public.drawing_access(true));
GRANT SELECT, INSERT ON yield_runs TO sc_runtime;
GRANT UPDATE (name,archived) ON yield_runs TO sc_runtime;
