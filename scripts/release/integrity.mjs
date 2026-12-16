import assert from 'node:assert/strict';

// Run against a restored, inactive database. Avoid returning customer rows or object bytes.
const tables=['organizations','workspace_members','accounts','projects','locations','local_designer_drawings',
  'design_versions','local_sld_revisions','yield_runs','design_estimates','equipment_revisions',
  'shared_equipment','project_files','equipment_media','design_exports'];
export function fingerprint({db}){
  const rows=db(tables.map(name=>`SELECT '${name}',count(*),encode(sha256(convert_to(coalesce(string_agg(digest,'' ORDER BY digest),''),'UTF8')),'hex')
    FROM (SELECT encode(sha256(convert_to(row_to_json(t)::text,'UTF8')),'hex') AS digest FROM ${name} t) r;`).join('\n'));
  return Object.fromEntries(rows.split(/\r?\n/).map(line=>{
    const [name,count,digest]=line.split('|');
    return [name,{count:Number(count),digest}];
  }));
}
export function validate({db}){
  const failures=db(`
    SELECT 'drafts' WHERE EXISTS (
      SELECT 1 FROM local_designer_drawings d LEFT JOIN design_versions v
      ON (v.org_id,v.workspace_id,v.drawing_id,v.version)=(d.org_id,d.workspace_id,d.id,d.version)
      WHERE v.snapshot IS DISTINCT FROM d.drawing);
    SELECT 'diagrams' WHERE EXISTS (
      SELECT 1 FROM local_sld_revisions s LEFT JOIN design_versions v USING(org_id,workspace_id,drawing_id,version)
      WHERE v.snapshot IS DISTINCT FROM s.snapshot);
    SELECT 'equipment' WHERE EXISTS (
      SELECT 1 FROM design_versions v CROSS JOIN LATERAL
        (VALUES ('module',snapshot#>'{equipment,module}'),('inverter',snapshot#>'{equipment,inverter}')
          UNION ALL SELECT 'module',p->'variant' FROM jsonb_array_elements(v.snapshot->'panels') p WHERE p ? 'variant') AS pins(kind,pin)
      LEFT JOIN catalog_examples c ON c.key=pins.kind
      WHERE pin->>'id' IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM shared_equipment e WHERE e.data->>'kind'=pins.kind AND e.version=(pin->>'version')::int
        AND e.id=CASE WHEN (pins.kind,pin->>'id') IN (('module','a0000000-0000-4000-8000-000000000001'),
          ('inverter','a0000000-0000-4000-8000-000000000002')) THEN c.id ELSE (pin->>'id')::uuid END
        UNION ALL SELECT 1 FROM equipment_revisions e WHERE e.org_id=v.org_id AND e.data->>'kind'=pins.kind
        AND e.id=(pin->>'id')::uuid AND e.version=(pin->>'version')::int));
    SELECT 'equipment media links' WHERE EXISTS (
      SELECT 1 FROM (
        SELECT org_id,media FROM equipment_revisions UNION ALL SELECT NULL::uuid,media FROM shared_equipment
      ) e CROSS JOIN LATERAL jsonb_each(e.media) AS files(kind,ref)
      LEFT JOIN equipment_media m ON m.id=(ref->>'id')::uuid
      WHERE m.id IS NULL OR m.org_id IS DISTINCT FROM e.org_id OR m.bytes IS DISTINCT FROM (ref->>'bytes')::int
         OR m.mime IS DISTINCT FROM ref->>'mime');
    SELECT 'assets' WHERE EXISTS (
      SELECT 1 FROM (
        SELECT sha,decode(content,'base64') AS bytes FROM project_files
        UNION ALL SELECT sha,content FROM equipment_media
        UNION ALL SELECT sha,decode(content,'base64') FROM design_exports WHERE content IS NOT NULL
      ) files WHERE sha IS DISTINCT FROM encode(sha256(bytes),'hex'));
    BEGIN;
    SET LOCAL ROLE sc_runtime;
    SELECT 'unscoped access' WHERE EXISTS (SELECT 1 FROM local_designer_drawings)
      OR EXISTS (SELECT 1 FROM design_versions) OR EXISTS (SELECT 1 FROM project_files)
      OR EXISTS (SELECT 1 FROM equipment_media WHERE org_id IS NOT NULL);
    ROLLBACK;`);
  assert.equal(failures,'','Restore integrity failure: '+failures);
}
export function upgrade(target,expected){
  const original=fingerprint(target);
  if(expected)assert.deepEqual(original,expected,'Restored rows differ from source');
  target.migrate();
  target.migrate();
  assert.deepEqual(fingerprint(target),original,'Migrations changed protected data');
  validate(target);
  return Object.fromEntries(Object.entries(original).map(([name,value])=>[name,value.count]));
}
