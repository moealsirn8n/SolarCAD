-- Only the scoped routines below can remove revisions. Look across workspaces,
-- including archived drawings and historical snapshots, without disclosing them.
CREATE POLICY check_equipment_history ON design_versions FOR SELECT TO sc_migrator USING (true);
CREATE POLICY check_equipment_sld ON local_sld_revisions FOR SELECT TO sc_migrator USING (true);
CREATE POLICY purge_revisions ON equipment_revisions FOR DELETE TO sc_migrator USING (retired);
CREATE POLICY archive_private ON equipment_revisions FOR UPDATE TO sc_migrator USING (true) WITH CHECK (retired);
CREATE POLICY purge_files ON project_files FOR DELETE TO sc_migrator USING (model IS NOT NULL);
CREATE POLICY purge_media ON equipment_media FOR DELETE TO sc_migrator USING (true);
CREATE POLICY publish_media ON equipment_media FOR INSERT TO sc_migrator WITH CHECK (org_id IS NULL);
CREATE POLICY cleanup_hidden ON catalog_hidden TO sc_migrator USING (true) WITH CHECK (false);
--> statement-breakpoint
CREATE FUNCTION sc_purge_models(tenant uuid, ids uuid[]) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE assets uuid[];
BEGIN
  PERFORM pg_advisory_xact_lock(4180121);
  IF cardinality(ids) NOT BETWEEN 1 AND 100 OR ids IS NULL THEN RETURN false; END IF;
  IF tenant IS NULL THEN
    IF EXISTS(SELECT FROM catalog_examples WHERE id=ANY(ids)) OR
       (SELECT count(DISTINCT id) FROM shared_equipment WHERE id=ANY(ids) AND retired)<>cardinality(ids) OR
       EXISTS(SELECT FROM shared_equipment WHERE id=ANY(ids) AND NOT retired) THEN RETURN false; END IF;
  ELSE
    IF (SELECT count(DISTINCT id) FROM equipment_revisions WHERE org_id=tenant AND id=ANY(ids) AND retired)<>cardinality(ids)
       OR EXISTS(SELECT FROM equipment_revisions WHERE org_id=tenant AND id=ANY(ids) AND NOT retired) THEN RETURN false; END IF;
  END IF;
  -- A pin can occur in a panel variant, the equipment selection or the engineering schedule.
  IF EXISTS (
    SELECT FROM (
      SELECT drawing AS doc FROM local_designer_drawings WHERE tenant IS NULL OR org_id=tenant
      UNION ALL SELECT snapshot FROM design_versions WHERE tenant IS NULL OR org_id=tenant
      UNION ALL SELECT snapshot FROM local_sld_revisions WHERE tenant IS NULL OR org_id=tenant
    ) d WHERE lower(d.doc::text) LIKE ANY(ARRAY(SELECT '%"'||i::text||'"%' FROM unnest(ids) i))
  ) THEN RETURN false; END IF;
  SELECT array_agg(DISTINCT (slot->>'id')::uuid) INTO assets FROM (
    SELECT media FROM equipment_revisions WHERE org_id=tenant AND id=ANY(ids)
    UNION ALL SELECT media FROM shared_equipment WHERE tenant IS NULL AND id=ANY(ids)
  ) m CROSS JOIN LATERAL jsonb_each(m.media) AS slots(k,slot);
  IF tenant IS NULL THEN
    DELETE FROM catalog_hidden WHERE model=ANY(ids);
    DELETE FROM shared_equipment WHERE id=ANY(ids);
  ELSE
    DELETE FROM project_files WHERE org_id=tenant AND model=ANY(ids);
    DELETE FROM equipment_revisions WHERE org_id=tenant AND id=ANY(ids);
  END IF;
  DELETE FROM equipment_media a WHERE a.org_id IS NOT DISTINCT FROM tenant AND a.id=ANY(assets)
    AND NOT EXISTS (SELECT FROM equipment_revisions r WHERE r.org_id=tenant
      AND a.id::text IN (r.media#>>'{thumbnail,id}',r.media#>>'{datasheet,id}'))
    AND NOT EXISTS (SELECT FROM shared_equipment r WHERE a.id::text IN (r.media#>>'{thumbnail,id}',r.media#>>'{datasheet,id}'));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION sc_purge_models(uuid,uuid[]) FROM PUBLIC;
CREATE FUNCTION sc_purge_private(ids uuid[]) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE tenant uuid:=nullif(current_setting('app.org',true),'')::uuid;
BEGIN
  IF tenant IS NULL OR public.drawing_access(true) IS NOT TRUE THEN RETURN false; END IF;
  RETURN sc_purge_models(tenant,ids);
END $$;
CREATE FUNCTION sc_purge_shared(ids uuid[]) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$ SELECT sc_purge_models(NULL,ids) $$;
REVOKE ALL ON FUNCTION sc_purge_private(uuid[]),sc_purge_shared(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sc_purge_private(uuid[]) TO sc_runtime;
GRANT EXECUTE ON FUNCTION sc_purge_shared(uuid[]) TO sc_platform;
--> statement-breakpoint
-- Copy only the selected latest specification and explicitly approved media.
-- Old private pins and their files stay private and retain their original IDs.
CREATE FUNCTION sc_share_private(tenant uuid, original uuid, revision integer, target uuid, include_files boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE src equipment_revisions%ROWTYPE; refs jsonb:='{}'; slot text; new_file uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(4180121);
  SELECT * INTO src FROM equipment_revisions WHERE org_id=tenant AND id=original ORDER BY version DESC LIMIT 1;
  IF NOT FOUND OR src.version<>revision OR sc_catalog_collision(target) THEN RETURN NULL; END IF;
  IF include_files THEN
    FOREACH slot IN ARRAY ARRAY['thumbnail','datasheet'] LOOP
      IF src.media ? slot THEN
        new_file:=gen_random_uuid();
        INSERT INTO equipment_media(id,mime,bytes,sha,content)
          SELECT new_file,mime,bytes,sha,content FROM equipment_media WHERE org_id=tenant AND id=(src.media->slot->>'id')::uuid;
        IF NOT FOUND THEN RETURN NULL; END IF;
        refs:=refs||jsonb_build_object(slot,(src.media->slot)||jsonb_build_object('id',new_file));
      END IF;
    END LOOP;
  ELSE
    src.data:=src.data-'sourcePages'||jsonb_build_object('source','');
  END IF;
  INSERT INTO shared_equipment(id,version,data,media) VALUES(target,1,src.data,refs);
  UPDATE equipment_revisions SET retired=true WHERE org_id=tenant AND id=original;
  RETURN src.data;
END $$;
REVOKE ALL ON FUNCTION sc_share_private(uuid,uuid,integer,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sc_share_private(uuid,uuid,integer,uuid,boolean) TO sc_platform;
