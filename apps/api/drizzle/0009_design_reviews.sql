CREATE TABLE "design_activity" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"drawing_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor" uuid NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"action" text NOT NULL,
	"detail" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "design_comments" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"drawing_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author" uuid NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"body" text NOT NULL,
	"updated" timestamp with time zone,
	"resolved" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "design_leases" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"drawing_id" uuid NOT NULL,
	"holder" uuid NOT NULL,
	"digest" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "design_leases_org_id_workspace_id_drawing_id_pk" PRIMARY KEY("org_id","workspace_id","drawing_id")
);
--> statement-breakpoint
CREATE TABLE "design_shares" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"drawing_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	"digest" text NOT NULL,
	"presentation" jsonb NOT NULL,
	"revoked" boolean DEFAULT false NOT NULL,
	CONSTRAINT "design_shares_digest_unique" UNIQUE("digest")
);
--> statement-breakpoint
CREATE TABLE "design_versions" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"drawing_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"snapshot" jsonb NOT NULL,
	"author" uuid,
	"label" text DEFAULT '' NOT NULL,
	"template" boolean DEFAULT false NOT NULL,
	CONSTRAINT "design_versions_org_id_workspace_id_drawing_id_version_pk" PRIMARY KEY("org_id","workspace_id","drawing_id","version")
);
--> statement-breakpoint
ALTER TABLE "workspace_roles" ADD COLUMN "can_review" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "design_activity" ADD CONSTRAINT "design_activity_org_id_workspace_id_drawing_id_version_design_versions_org_id_workspace_id_drawing_id_version_fk" FOREIGN KEY ("org_id","workspace_id","drawing_id","version") REFERENCES "public"."design_versions"("org_id","workspace_id","drawing_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_comments" ADD CONSTRAINT "design_comments_org_id_workspace_id_drawing_id_version_design_versions_org_id_workspace_id_drawing_id_version_fk" FOREIGN KEY ("org_id","workspace_id","drawing_id","version") REFERENCES "public"."design_versions"("org_id","workspace_id","drawing_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_leases" ADD CONSTRAINT "design_leases_org_id_workspace_id_drawing_id_local_designer_drawings_org_id_workspace_id_id_fk" FOREIGN KEY ("org_id","workspace_id","drawing_id") REFERENCES "public"."local_designer_drawings"("org_id","workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_shares" ADD CONSTRAINT "design_shares_org_id_workspace_id_drawing_id_version_design_versions_org_id_workspace_id_drawing_id_version_fk" FOREIGN KEY ("org_id","workspace_id","drawing_id","version") REFERENCES "public"."design_versions"("org_id","workspace_id","drawing_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_versions" ADD CONSTRAINT "design_versions_org_id_workspace_id_drawing_id_local_designer_drawings_org_id_workspace_id_id_fk" FOREIGN KEY ("org_id","workspace_id","drawing_id") REFERENCES "public"."local_designer_drawings"("org_id","workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "design_timeline" ON "design_activity" USING btree ("org_id","workspace_id","drawing_id","created");--> statement-breakpoint
CREATE INDEX "design_discussion" ON "design_comments" USING btree ("org_id","workspace_id","drawing_id","version");
--> statement-breakpoint
-- Only snapshots that actually exist can be recovered from older installations.
INSERT INTO design_versions(org_id,workspace_id,drawing_id,version,created,snapshot,author)
SELECT d.org_id,d.workspace_id,d.id,d.version,d.updated,d.drawing,
 (SELECT actor::uuid FROM audit_events a WHERE a.org_id=d.org_id AND a.workspace_id=d.workspace_id
 AND a.drawing_id=d.id AND a.version=d.version AND actor ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' AND action IN ('drawing.saved','drawing.revision_saved') LIMIT 1)
FROM local_designer_drawings d;
INSERT INTO design_versions(org_id,workspace_id,drawing_id,version,created,snapshot)
SELECT org_id,workspace_id,drawing_id,version,created,snapshot FROM local_sld_revisions ON CONFLICT DO NOTHING;
INSERT INTO workspace_roles(org_id,name,can_write,can_manage,can_review)
 SELECT id,'Reviewer',false,false,true FROM organizations ON CONFLICT DO NOTHING;
-- Keep existing custom roles intact, including any custom role already called Reviewer.
INSERT INTO workspace_roles(org_id,name,can_write,can_manage,can_review)
 SELECT id,'Design reviewer',false,false,true FROM organizations o WHERE NOT EXISTS
 (SELECT 1 FROM workspace_roles r WHERE r.org_id=o.id AND r.can_review) ON CONFLICT DO NOTHING;

CREATE FUNCTION public.design_reviewer() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM public.workspace_members m JOIN public.workspace_roles r ON r.id=m.role AND r.org_id=m.org_id
 WHERE m.account=nullif(current_setting('app.actor',true),'')::uuid AND m.org_id=nullif(current_setting('app.org',true),'')::uuid
 AND m.workspace_id=nullif(current_setting('app.workspace',true),'')::uuid AND r.can_review)
$$;
CREATE FUNCTION public.design_author(who uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT a.name FROM public.accounts a WHERE a.id=who AND public.drawing_access(false) AND
 (EXISTS(SELECT FROM public.workspace_members m WHERE m.account=who AND m.org_id=nullif(current_setting('app.org',true),'')::uuid
 AND m.workspace_id=nullif(current_setting('app.workspace',true),'')::uuid)
 OR EXISTS(SELECT FROM public.organization_profiles p WHERE p.account=who AND p.org_id=nullif(current_setting('app.org',true),'')::uuid))
$$;
REVOKE ALL ON FUNCTION public.design_reviewer(),public.design_author(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.design_reviewer(),public.design_author(uuid) TO sc_runtime;

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['design_versions','design_activity','design_comments','design_shares','design_leases'] LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
   EXECUTE format($p$CREATE POLICY workspace ON %I TO sc_runtime USING (
     org_id=nullif(current_setting('app.org',true),'')::uuid AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid
     AND public.drawing_access(false)) WITH CHECK (
     org_id=nullif(current_setting('app.org',true),'')::uuid AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid
     AND (public.drawing_access(true) OR (%L AND public.drawing_access(false) AND public.design_reviewer()))
   )$p$,t,t IN ('design_comments','design_activity'));
 END LOOP;
END $$;
GRANT SELECT,INSERT ON design_versions,design_activity,design_comments,design_shares,design_leases TO sc_runtime;
GRANT UPDATE(label,template) ON design_versions TO sc_runtime;
GRANT UPDATE(body,resolved,updated) ON design_comments TO sc_runtime;
GRANT UPDATE(revoked) ON design_shares TO sc_runtime;
GRANT UPDATE(holder,expires,digest) ON design_leases TO sc_runtime;

-- The unauthenticated reader can only resolve a live token into a reduced client view.
CREATE POLICY resolve_link ON design_shares FOR SELECT TO sc_migrator USING (NOT revoked AND expires>now());
CREATE FUNCTION public.open_presentation(key_hash text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT presentation FROM public.design_shares WHERE digest=key_hash AND NOT revoked AND expires>now()
$$;
REVOKE ALL ON FUNCTION public.open_presentation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.open_presentation(text) TO sc_identity;
