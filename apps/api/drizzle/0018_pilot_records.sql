-- Beta work is workspace-scoped. Retesting and withdrawal append an event.
CREATE TABLE pilot_records (
  org_id uuid NOT NULL, workspace_id uuid NOT NULL,
  id uuid NOT NULL, version integer NOT NULL CHECK(version>0),
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  actor uuid NOT NULL, created timestamptz NOT NULL DEFAULT now(),
  build text NOT NULL, action text NOT NULL, data jsonb NOT NULL,
  PRIMARY KEY (org_id,workspace_id,id,version),
  FOREIGN KEY (org_id,workspace_id) REFERENCES workspaces(org_id,workspace_id)
);
ALTER TABLE pilot_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE pilot_records FORCE ROW LEVEL SECURITY;
CREATE POLICY pilot_members ON pilot_records TO sc_runtime
 USING (org_id=nullif(current_setting('app.org',true),'')::uuid
    AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid
    AND public.drawing_access(false))
 WITH CHECK (org_id=nullif(current_setting('app.org',true),'')::uuid
    AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid
    AND public.drawing_access(false)
    AND actor=nullif(current_setting('app.actor',true),'')::uuid);
GRANT SELECT,INSERT ON pilot_records TO sc_runtime;
