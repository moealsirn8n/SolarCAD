import {matchesPrefix,releaseInfo} from './operations/release';
import { Client } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { resolve } from 'node:path';

// Run only in the one-shot bootstrap container. The HTTP service receives no owner credentials.
async function run(){
  const platform=process.env.PLATFORM_PASSWORD;
  if(!platform||!/^[0-9a-f]{64}$/.test(platform))throw Error('Run npm run setup first');
  const identity=process.env.IDENTITY_PASSWORD;
  if(!identity||!/^[0-9a-f]{64}$/.test(identity))throw Error('Run npm run setup first');
  const exporter=process.env.EXPORT_PASSWORD;
  if(!exporter||!/^[0-9a-f]{64}$/.test(exporter))throw Error('Run npm run setup first');
  const password=process.env.RUNTIME_PASSWORD;
  if(!password||!/^[0-9a-f]{64}$/.test(password))throw Error('Run npm run setup first');
  const client=new Client();
  await client.connect();
  try{
    await client.query('SELECT pg_advisory_lock(4180002)');
    const ledger=async()=> (await client.query('SELECT created_at AS stamp,hash AS checksum FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
    const exists=(await client.query("SELECT to_regclass('drizzle.__drizzle_migrations') AS id")).rows[0].id;
    if(exists&&!matchesPrefix(await ledger()))throw Error('Migration history differs from this build. Check the source release before upgrading.');
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='sc_migrator') THEN CREATE ROLE sc_migrator NOLOGIN; END IF;
        IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='sc_runtime') THEN CREATE ROLE sc_runtime LOGIN; END IF;
        IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='sc_exporter') THEN CREATE ROLE sc_exporter LOGIN; END IF;
        IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='sc_platform') THEN CREATE ROLE sc_platform LOGIN; END IF;
        IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='sc_identity') THEN CREATE ROLE sc_identity LOGIN; END IF;
        EXECUTE format('GRANT CREATE ON DATABASE %I TO sc_migrator',current_database());
      END $$;
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      GRANT CREATE,USAGE ON SCHEMA public TO sc_migrator;
      CREATE SCHEMA IF NOT EXISTS drizzle AUTHORIZATION sc_migrator;
      ALTER SCHEMA drizzle OWNER TO sc_migrator;
      ALTER TABLE IF EXISTS drizzle.__drizzle_migrations OWNER TO sc_migrator;
      ALTER TABLE IF EXISTS public.local_designer_drawings OWNER TO sc_migrator;
      ALTER TABLE IF EXISTS public.local_sld_revisions OWNER TO sc_migrator;
      ALTER ROLE sc_runtime NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '${password}';
      ALTER ROLE sc_identity NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '${identity}';
      ALTER ROLE sc_exporter NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '${exporter}';
      ALTER ROLE sc_platform NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '${platform}';
      SET ROLE sc_migrator;
    `);
    await migrate(drizzle(client),{migrationsFolder:resolve(__dirname,'../drizzle')});
    const release=releaseInfo(await ledger());
    if(!release.compatible)throw Error('Incomplete migration ledger');
    console.log('SolarCAD schema verified',release.schema,release.applied);
  }finally{await client.end();}
}
run().catch((error:unknown)=>{
  console.error('Migration failed',error instanceof Error?error.message:'Database unavailable');
  process.exitCode=1;
});
