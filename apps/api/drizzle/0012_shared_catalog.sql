-- Keep the original random identifiers so old pins and bookmarks still resolve.
INSERT INTO shared_equipment(id,version,data)
SELECT id,1,CASE key WHEN 'module' THEN
 '{"manufacturer":"SolarCAD","model":"P500","source":"Synthetic example","kind":"module","widthMm":1000,"heightMm":2000,"watts":500,"voc":49,"vmp":41,"imp":12.195,"isc":14,"systemV":1000,"vocCoeff":-0.28,"vmpCoeff":-0.35}'::jsonb
 ELSE '{"manufacturer":"SolarCAD","model":"I10","source":"Synthetic example","kind":"inverter","trackers":2,"acKw":10,"maxV":1000,"minMppt":200,"maxMppt":850,"maxImp":16,"maxIsc":20,"maxKw":15}'::jsonb END
FROM catalog_examples WHERE key IN ('module','inverter');
--> statement-breakpoint
CREATE TABLE catalog_hidden (
 org_id uuid NOT NULL REFERENCES organizations(id),
 model uuid NOT NULL,
 PRIMARY KEY(org_id,model)
);
ALTER TABLE catalog_hidden ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog_hidden FORCE ROW LEVEL SECURITY;
CREATE POLICY catalog_visibility ON catalog_hidden TO sc_runtime
 USING (org_id=nullif(current_setting('app.org',true),'')::uuid)
 WITH CHECK (org_id=nullif(current_setting('app.org',true),'')::uuid AND current_setting('app.write',true)='yes');
CREATE POLICY catalog_change ON catalog_hidden AS RESTRICTIVE FOR DELETE TO sc_runtime
 USING (current_setting('app.write',true)='yes');
GRANT SELECT,INSERT,DELETE ON catalog_hidden TO sc_runtime;
--> statement-breakpoint
CREATE INDEX export_active_tenant ON design_exports(org_id,state,created) WHERE state IN ('running','queued');
CREATE INDEX export_retention ON design_exports(expires) WHERE state NOT IN ('expired','deleted');

CREATE INDEX export_last_claim ON design_exports(org_id,claimed DESC) WHERE claimed IS NOT NULL;
