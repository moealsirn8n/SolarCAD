-- Subscription terms are immutable. Subscriptions and invoices pin individual revisions.
CREATE TABLE service_plans(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), active boolean NOT NULL DEFAULT true,
 baseline boolean NOT NULL DEFAULT false, created timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_baseline ON service_plans(baseline) WHERE baseline;
CREATE TABLE plan_versions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plan uuid NOT NULL REFERENCES service_plans,
 version integer NOT NULL CHECK(version>0), terms jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(), UNIQUE(plan,version)
);
CREATE VIEW published_plans AS SELECT DISTINCT ON (p.id) p.id AS family,p.active,p.baseline,v.*
 FROM service_plans p JOIN plan_versions v ON p.id=v.plan ORDER BY p.id,v.version DESC;
CREATE TABLE platform_features(key text PRIMARY KEY, title text NOT NULL, enabled boolean NOT NULL DEFAULT true);
INSERT INTO platform_features(key,title) VALUES ('reports','Reports and exports'),('analysis','Production studies'),
 ('sharing','Client presentations'),('catalog','Private equipment'),('api','Workspace API keys');
-- Initial local offers, in AED minor units. All existing tools remain available.
DO $$
DECLARE item record; family uuid;
BEGIN
 FOR item IN SELECT * FROM (VALUES
   ('Free',0,0,0,10,100,5,100,1000),
   ('Professional',9900,99000,14,50,500,10,1024,10000),
   ('Team',24900,249000,14,250,2500,30,5120,50000),
   ('Enterprise',69900,699000,30,2500,25000,250,51200,500000)
 ) AS seed(name,monthly,annual,trial,projects,designs,seats,storage,api) LOOP
   INSERT INTO service_plans(baseline) VALUES(item.monthly=0) RETURNING id INTO family;
   INSERT INTO plan_versions(plan,version,terms) VALUES(family,1,jsonb_build_object(
    'name',item.name,'monthly',item.monthly,'annual',item.annual,'trial',item.trial,
    'limits',jsonb_build_object('projects',item.projects,'designs',item.designs,'seats',item.seats,'storage',item.storage,'api',item.api),
    'features',(SELECT jsonb_agg(key ORDER BY key) FROM platform_features)));
 END LOOP;
END $$;
CREATE TABLE subscriptions(
 org uuid PRIMARY KEY REFERENCES organizations, offer uuid NOT NULL REFERENCES plan_versions,
 cycle text NOT NULL DEFAULT 'monthly' CHECK(cycle IN ('monthly','annual')),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','trialing','past_due','cancelled')),
 started timestamptz NOT NULL DEFAULT now(), due timestamptz, trial_used boolean NOT NULL DEFAULT false,
 pending uuid REFERENCES plan_versions, pending_cycle text CHECK(pending_cycle IN ('monthly','annual')),
 generation uuid NOT NULL DEFAULT gen_random_uuid(), revision integer NOT NULL DEFAULT 1,
 event_sequence bigint NOT NULL DEFAULT 0, suspended boolean NOT NULL DEFAULT false
);
CREATE TABLE payment_events(
 id text PRIMARY KEY, org uuid NOT NULL REFERENCES organizations, kind text NOT NULL, generation uuid NOT NULL,
 sequence bigint NOT NULL, outcome text NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE billing_invoices(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organizations,
 offer uuid NOT NULL REFERENCES plan_versions, cycle text NOT NULL, total integer NOT NULL CHECK(total>=0),
 event_id text UNIQUE NOT NULL REFERENCES payment_events, issued timestamptz NOT NULL DEFAULT now(),
 start_at timestamptz NOT NULL,end_at timestamptz NOT NULL, customer text NOT NULL,
 UNIQUE(org,start_at,offer)
);
CREATE TABLE platform_operators(account uuid PRIMARY KEY REFERENCES accounts, created timestamptz NOT NULL DEFAULT now());
CREATE TABLE platform_log(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid REFERENCES accounts, org uuid REFERENCES organizations,
 action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_history ON platform_log(org,created DESC);
CREATE TABLE platform_messages(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, body text NOT NULL, visible boolean NOT NULL DEFAULT false,
 updated timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE api_usage(org uuid REFERENCES organizations, month date, calls bigint NOT NULL DEFAULT 0, PRIMARY KEY(org,month));
CREATE TABLE shared_equipment(
 id uuid NOT NULL, version integer NOT NULL, data jsonb NOT NULL, retired boolean NOT NULL DEFAULT false,
 created timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(id,version)
);
ALTER TABLE accounts ADD COLUMN disabled boolean NOT NULL DEFAULT false;
CREATE FUNCTION sc_enroll() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 INSERT INTO subscriptions(org,offer) SELECT NEW.id,id FROM published_plans WHERE baseline;
 RETURN NEW;
END $$;
CREATE TRIGGER enroll_org AFTER INSERT ON organizations FOR EACH ROW EXECUTE FUNCTION sc_enroll();
CREATE POLICY billing_bootstrap ON organizations FOR SELECT TO sc_migrator USING(true);
INSERT INTO subscriptions(org,offer) SELECT o.id,v.id FROM organizations o CROSS JOIN published_plans v WHERE v.baseline;
DROP POLICY billing_bootstrap ON organizations;
-- The meter and the job manager are private definer functions. Only the platform service can call them.
CREATE POLICY meter_projects ON projects FOR SELECT TO sc_migrator USING(true);
CREATE POLICY meter_drawings ON local_designer_drawings FOR SELECT TO sc_migrator USING(true);
CREATE POLICY meter_files ON project_files FOR SELECT TO sc_migrator USING(true);
CREATE POLICY meter_exports ON design_exports TO sc_migrator USING(true) WITH CHECK(true);
CREATE POLICY meter_equipment ON equipment_revisions FOR SELECT TO sc_migrator USING(true);
CREATE FUNCTION sc_usage(target uuid) RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object(
 'projects',(SELECT count(*) FROM projects WHERE org_id=target AND NOT coalesce((data->>'archived')::boolean,false)),
 'designs',(SELECT count(*) FROM local_designer_drawings WHERE org_id=target AND NOT archived),
 'seats',(SELECT count(*) FROM (SELECT account FROM organization_profiles WHERE org_id=target
   UNION SELECT account FROM workspace_members WHERE org_id=target) users),
 'storage',coalesce((SELECT sum(length(decode(content,'base64'))) FROM project_files WHERE org_id=target),0)
   +coalesce((SELECT sum(bytes) FROM design_exports WHERE org_id=target AND state='ready' AND expires>now()),0),
 'api',coalesce((SELECT calls FROM api_usage WHERE org=target AND month=date_trunc('month',now() AT TIME ZONE 'UTC')::date),0))
$$;
-- All quota-increasing writes share the organization lock, including restores and JSON imports.
CREATE FUNCTION sc_guard_resource() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE target uuid:=NEW.org_id; resource text:=TG_ARGV[0]; terms_now jsonb; cap bigint; used bigint;
BEGIN
 SELECT v.terms INTO STRICT terms_now FROM subscriptions s JOIN plan_versions v ON v.id=s.offer WHERE s.org=target FOR UPDATE OF s;
 IF resource IN ('analysis','reports','sharing','catalog','api') THEN
   IF NOT ((terms_now->'features') ? resource) OR NOT (SELECT enabled FROM platform_features WHERE key=resource) THEN
     RAISE EXCEPTION USING ERRCODE='P4210',MESSAGE=resource;
   END IF;
 ELSE
   cap:=(terms_now->'limits'->>resource)::bigint;
   IF resource='storage' THEN cap:=cap*1048576; END IF;
   used:=(sc_usage(target)->>resource)::bigint;
   IF used>cap THEN RAISE EXCEPTION USING ERRCODE='P4209',MESSAGE=resource; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_projects AFTER INSERT ON projects FOR EACH ROW WHEN (NOT coalesce((NEW.data->>'archived')::boolean,false)) EXECUTE FUNCTION sc_guard_resource('projects');
CREATE TRIGGER restore_projects AFTER UPDATE ON projects FOR EACH ROW WHEN ((OLD.data->>'archived')::boolean AND NOT (NEW.data->>'archived')::boolean) EXECUTE FUNCTION sc_guard_resource('projects');
CREATE TRIGGER guard_designs AFTER INSERT ON local_designer_drawings FOR EACH ROW WHEN (NOT NEW.archived) EXECUTE FUNCTION sc_guard_resource('designs');
CREATE TRIGGER restore_designs AFTER UPDATE OF archived ON local_designer_drawings FOR EACH ROW WHEN (OLD.archived AND NOT NEW.archived) EXECUTE FUNCTION sc_guard_resource('designs');
CREATE TRIGGER guard_members AFTER INSERT ON workspace_members FOR EACH ROW EXECUTE FUNCTION sc_guard_resource('seats');
CREATE TRIGGER guard_files AFTER INSERT ON project_files FOR EACH ROW EXECUTE FUNCTION sc_guard_resource('storage');
CREATE TRIGGER guard_export_size AFTER UPDATE OF state ON design_exports FOR EACH ROW WHEN (NEW.state='ready' AND OLD.state<>'ready') EXECUTE FUNCTION sc_guard_resource('storage');
CREATE TRIGGER guard_studies AFTER INSERT ON yield_runs FOR EACH ROW EXECUTE FUNCTION sc_guard_resource('analysis');
CREATE TRIGGER guard_exports AFTER INSERT ON design_exports FOR EACH ROW EXECUTE FUNCTION sc_guard_resource('reports');
CREATE TRIGGER guard_catalog AFTER INSERT ON equipment_revisions FOR EACH ROW EXECUTE FUNCTION sc_guard_resource('catalog');
CREATE TRIGGER guard_sharing AFTER INSERT ON design_shares FOR EACH ROW EXECUTE FUNCTION sc_guard_resource('sharing');
CREATE TRIGGER guard_keys AFTER INSERT ON workspace_keys FOR EACH ROW EXECUTE FUNCTION sc_guard_resource('api');
CREATE FUNCTION sc_key_call(target uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE terms_now jsonb; cap bigint;
BEGIN
 SELECT v.terms INTO STRICT terms_now FROM subscriptions s JOIN plan_versions v ON v.id=s.offer WHERE s.org=target FOR UPDATE OF s;
 IF NOT ((terms_now->'features') ? 'api') OR NOT (SELECT enabled FROM platform_features WHERE key='api') THEN RETURN 'disabled'; END IF;
 cap:=(terms_now->'limits'->>'api')::bigint;
 IF cap<1 THEN RETURN 'limit'; END IF;
 INSERT INTO api_usage(org,month,calls) VALUES(target,date_trunc('month',now() AT TIME ZONE 'UTC')::date,1)
 ON CONFLICT(org,month) DO UPDATE SET calls=api_usage.calls+1 WHERE api_usage.calls<cap;
 IF NOT FOUND THEN RETURN 'limit'; END IF;
 RETURN 'ok';
END $$;
CREATE FUNCTION sc_catalog_collision(target uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM equipment_revisions WHERE id=target) OR EXISTS(SELECT 1 FROM catalog_examples WHERE id=target)
$$;
CREATE FUNCTION sc_job(job uuid,command text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE item design_exports; result uuid;
BEGIN
 SELECT * INTO item FROM design_exports WHERE id=job FOR UPDATE;
 IF command='cancel' AND item.state IN ('queued','running') THEN
  UPDATE design_exports SET state='cancelled',lease=NULL,message='Cancelled by operator' WHERE id=job RETURNING id INTO result;
 ELSIF command='retry' AND item.state IN ('failed','cancelled') AND item.expires>now() AND item.payload IS NOT NULL THEN
  INSERT INTO design_exports(org_id,workspace_id,drawing_id,version,actor,name,expires,manifest,payload)
    VALUES(item.org_id,item.workspace_id,item.drawing_id,item.version,item.actor,item.name,item.expires,item.manifest,item.payload) RETURNING id INTO result;
 ELSIF command='delete' AND item.state NOT IN ('queued','running','deleted') THEN
  UPDATE design_exports SET state='deleted',lease=NULL,payload=NULL,content=NULL WHERE id=job RETURNING id INTO result;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION sc_usage(uuid),sc_guard_resource(),sc_key_call(uuid),sc_enroll(),sc_catalog_collision(uuid),sc_job(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sc_key_call(uuid) TO sc_identity;
GRANT SELECT (org,suspended) ON subscriptions TO sc_identity;
GRANT SELECT ON shared_equipment TO sc_runtime;
GRANT USAGE ON SCHEMA public TO sc_platform;
GRANT EXECUTE ON FUNCTION sc_usage(uuid),sc_job(uuid,text),sc_catalog_collision(uuid) TO sc_platform;
GRANT SELECT ON published_plans,api_usage,organization_profiles,platform_operators,identity_events TO sc_platform;
GRANT SELECT(id,email,name,created,verified,disabled),UPDATE(disabled) ON accounts TO sc_platform;
GRANT SELECT(account),DELETE ON device_sessions TO sc_platform;
CREATE POLICY org_metadata ON organizations FOR SELECT TO sc_platform USING(true);
GRANT SELECT ON organizations TO sc_platform;
CREATE POLICY operator_jobs ON design_exports FOR SELECT TO sc_platform USING(true);
GRANT SELECT(id,org_id,created,version,progress,state,attempts,message,bytes,expires) ON design_exports TO sc_platform;
GRANT SELECT,INSERT ON payment_events,billing_invoices,platform_log,plan_versions TO sc_platform;
GRANT SELECT,INSERT,UPDATE ON service_plans,subscriptions,shared_equipment TO sc_platform;
GRANT SELECT,UPDATE(enabled) ON platform_features TO sc_platform;
GRANT SELECT,INSERT,UPDATE,DELETE ON platform_messages TO sc_platform;
