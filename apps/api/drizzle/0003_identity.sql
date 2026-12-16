CREATE TABLE "identity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"workspace_id" uuid,
	"action" text NOT NULL,
	"target" text,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_invites" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" uuid NOT NULL,
	"digest" text PRIMARY KEY NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	"account" uuid NOT NULL,
	CONSTRAINT "workspace_invites_org_id_workspace_id_email_unique" UNIQUE("org_id","workspace_id","email")
);
--> statement-breakpoint
CREATE TABLE "workspace_keys" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account" uuid NOT NULL,
	"name" text NOT NULL,
	"digest" text NOT NULL,
	"can_write" boolean NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "workspace_keys_digest_unique" UNIQUE("digest")
);
--> statement-breakpoint
CREATE TABLE "workspace_members" (
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"account" uuid NOT NULL,
	"role" uuid NOT NULL,
	CONSTRAINT "workspace_members_org_id_workspace_id_account_pk" PRIMARY KEY("org_id","workspace_id","account")
);
--> statement-breakpoint
CREATE TABLE "organization_profiles" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"account" uuid NOT NULL,
	"color" text DEFAULT '#17654f' NOT NULL,
	"kind" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_roles" (
	"org_id" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"can_write" boolean NOT NULL,
	"can_manage" boolean NOT NULL,
	CONSTRAINT "workspace_roles_org_id_id_unique" UNIQUE("org_id","id"),
	CONSTRAINT "workspace_roles_org_id_name_unique" UNIQUE("org_id","name")
);
--> statement-breakpoint
CREATE TABLE "device_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"digest" text NOT NULL,
	"device" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "device_sessions_digest_unique" UNIQUE("digest")
);
--> statement-breakpoint
CREATE TABLE "account_tickets" (
	"digest" text PRIMARY KEY NOT NULL,
	"purpose" text NOT NULL,
	"account" uuid NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "account_tickets_account_purpose_unique" UNIQUE("account","purpose")
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password" text NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"mfa" text,
	"pending" text,
	"recovery" text,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "identity_events" ADD CONSTRAINT "identity_events_account_accounts_id_fk" FOREIGN KEY ("account") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_events" ADD CONSTRAINT "identity_events_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invites" ADD CONSTRAINT "workspace_invites_account_accounts_id_fk" FOREIGN KEY ("account") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invites" ADD CONSTRAINT "workspace_invites_org_id_workspace_id_workspaces_org_id_workspace_id_fk" FOREIGN KEY ("org_id","workspace_id") REFERENCES "public"."workspaces"("org_id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invites" ADD CONSTRAINT "workspace_invites_org_id_role_workspace_roles_org_id_id_fk" FOREIGN KEY ("org_id","role") REFERENCES "public"."workspace_roles"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_keys" ADD CONSTRAINT "workspace_keys_account_accounts_id_fk" FOREIGN KEY ("account") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_keys" ADD CONSTRAINT "workspace_keys_org_id_workspace_id_workspaces_org_id_workspace_id_fk" FOREIGN KEY ("org_id","workspace_id") REFERENCES "public"."workspaces"("org_id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_account_accounts_id_fk" FOREIGN KEY ("account") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_org_id_workspace_id_workspaces_org_id_workspace_id_fk" FOREIGN KEY ("org_id","workspace_id") REFERENCES "public"."workspaces"("org_id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_org_id_role_workspace_roles_org_id_id_fk" FOREIGN KEY ("org_id","role") REFERENCES "public"."workspace_roles"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_profiles" ADD CONSTRAINT "organization_profiles_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_profiles" ADD CONSTRAINT "organization_profiles_account_accounts_id_fk" FOREIGN KEY ("account") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_roles" ADD CONSTRAINT "workspace_roles_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_sessions" ADD CONSTRAINT "device_sessions_account_accounts_id_fk" FOREIGN KEY ("account") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_sessions" ADD CONSTRAINT "device_sessions_org_id_workspace_id_workspaces_org_id_workspace_id_fk" FOREIGN KEY ("org_id","workspace_id") REFERENCES "public"."workspaces"("org_id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_tickets" ADD CONSTRAINT "account_tickets_account_accounts_id_fk" FOREIGN KEY ("account") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_lookup" ON "workspace_members" USING btree ("account");--> statement-breakpoint
CREATE INDEX "device_account" ON "device_sessions" USING btree ("account");
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO sc_identity;
GRANT SELECT, INSERT, UPDATE ON organizations, workspaces, organization_profiles, accounts, workspace_roles TO sc_identity;
GRANT SELECT, INSERT, UPDATE, DELETE ON workspace_members, workspace_invites, workspace_keys, account_tickets, device_sessions TO sc_identity;
GRANT INSERT ON identity_events TO sc_identity;
CREATE POLICY identity_org ON organizations TO sc_identity USING (true);
CREATE POLICY identity_workspace ON workspaces TO sc_identity USING (true);

-- Runtime can check permissions for the current transaction without reading identity tables.
CREATE FUNCTION public.drawing_access(writing boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM public.accounts a JOIN public.organization_profiles p
      ON p.org_id=nullif(current_setting('app.org',true),'')::uuid
    LEFT JOIN public.workspace_members m ON m.org_id=p.org_id
      AND m.workspace_id=nullif(current_setting('app.workspace',true),'')::uuid AND m.account=a.id
    LEFT JOIN public.workspace_roles r ON m.org_id=r.org_id AND m.role=r.id
    WHERE a.id=nullif(current_setting('app.actor',true),'')::uuid AND a.verified
    AND (p.account=a.id OR (m.account IS NOT NULL AND (NOT writing OR r.can_write)))
    AND (NOT writing OR current_setting('app.write',true)='yes')
  )
$$;
REVOKE ALL ON FUNCTION public.drawing_access(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.drawing_access(boolean) TO sc_runtime;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['local_designer_drawings','local_sld_revisions','audit_events','outbox'] LOOP
    EXECUTE format('CREATE POLICY member_access ON %I AS RESTRICTIVE TO sc_runtime USING (public.drawing_access(false)) WITH CHECK (public.drawing_access(true))',t);
  END LOOP;
END $$;
