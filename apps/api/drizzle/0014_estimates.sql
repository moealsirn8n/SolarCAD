-- Price assumptions and calculated totals are independent of drawing approval.
CREATE TABLE design_estimates (
 org_id uuid NOT NULL, workspace_id uuid NOT NULL, drawing_id uuid NOT NULL,
 id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0), version integer NOT NULL,
 actor uuid NOT NULL, created timestamptz NOT NULL DEFAULT now(), deleted boolean NOT NULL DEFAULT false,
 data jsonb NOT NULL,
 PRIMARY KEY (org_id,workspace_id,drawing_id,id,revision),
 FOREIGN KEY(org_id,workspace_id,drawing_id,version) REFERENCES design_versions(org_id,workspace_id,drawing_id,version)
);
ALTER TABLE design_estimates ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_estimates FORCE ROW LEVEL SECURITY;
CREATE POLICY estimate_access ON design_estimates FOR ALL TO sc_runtime
 USING (org_id=nullif(current_setting('app.org',true),'')::uuid
    AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid AND public.drawing_access(false))
 WITH CHECK (org_id=nullif(current_setting('app.org',true),'')::uuid
    AND workspace_id=nullif(current_setting('app.workspace',true),'')::uuid AND public.drawing_access(true)
    AND actor=nullif(current_setting('app.actor',true),'')::uuid);
GRANT SELECT,INSERT ON design_estimates TO sc_runtime;
