-- A revision holds only immutable references. Shared assets have no tenant owner.
CREATE TABLE equipment_media (
 id uuid PRIMARY KEY,
 org_id uuid REFERENCES organizations(id),
 mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','application/pdf')),
 bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 10485760),
 sha text NOT NULL,
 content bytea NOT NULL CHECK (octet_length(content)=bytes),
 created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX equipment_media_owner ON equipment_media(org_id);
ALTER TABLE equipment_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE equipment_media FORCE ROW LEVEL SECURITY;
CREATE POLICY read_media ON equipment_media FOR SELECT TO sc_runtime
 USING (org_id IS NULL OR org_id=nullif(current_setting('app.org',true),'')::uuid);
CREATE POLICY upload_private_media ON equipment_media FOR INSERT TO sc_runtime
 WITH CHECK (org_id=nullif(current_setting('app.org',true),'')::uuid AND current_setting('app.write',true)='yes');
CREATE POLICY upload_shared_media ON equipment_media FOR INSERT TO sc_platform WITH CHECK (org_id IS NULL);
CREATE POLICY meter_media ON equipment_media FOR SELECT TO sc_migrator USING (true);
GRANT SELECT,INSERT ON equipment_media TO sc_runtime;
GRANT INSERT ON equipment_media TO sc_platform;
ALTER TABLE equipment_revisions ADD COLUMN media jsonb NOT NULL DEFAULT '{}';
ALTER TABLE shared_equipment ADD COLUMN media jsonb NOT NULL DEFAULT '{}';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION sc_usage(target uuid) RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object(
 'projects',(SELECT count(*) FROM projects WHERE org_id=target AND NOT coalesce((data->>'archived')::boolean,false)),
 'designs',(SELECT count(*) FROM local_designer_drawings WHERE org_id=target AND NOT archived),
 'seats',(SELECT count(*) FROM (SELECT account FROM organization_profiles WHERE org_id=target
   UNION SELECT account FROM workspace_members WHERE org_id=target) users),
 'storage',coalesce((SELECT sum(length(decode(content,'base64'))) FROM project_files WHERE org_id=target),0)
   +coalesce((SELECT sum(bytes) FROM design_exports WHERE org_id=target AND state='ready' AND expires>now()),0)
   +coalesce((SELECT sum(bytes) FROM equipment_media WHERE org_id=target),0),
 'api',coalesce((SELECT calls FROM api_usage WHERE org=target AND month=date_trunc('month',now() AT TIME ZONE 'UTC')::date),0))
$$;
CREATE TRIGGER guard_equipment_storage AFTER INSERT ON equipment_media FOR EACH ROW
 WHEN (NEW.org_id IS NOT NULL) EXECUTE FUNCTION sc_guard_resource('storage');
