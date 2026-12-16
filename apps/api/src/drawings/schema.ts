import type {Media} from '../projects/equipment-types';
import {sql} from 'drizzle-orm';
import { pgTable, uuid, integer, jsonb, timestamp, boolean, unique, primaryKey, foreignKey, text, index } from 'drizzle-orm/pg-core';

const created=()=>timestamp('created',{withTimezone:true}).defaultNow().notNull();
export const organizations=pgTable('organizations',{
  id:uuid('id').primaryKey().defaultRandom(),name:text('name').notNull(),created:created()
});
export const workspaces=pgTable('workspaces',{
  org:uuid('org_id').notNull().references(()=>organizations.id),
  workspace:uuid('workspace_id').notNull().defaultRandom(),name:text('name').notNull(),created:created()
},t=>[primaryKey({columns:[t.org,t.workspace]})]);
const scope=()=>({org:uuid('org_id').notNull(),workspace:uuid('workspace_id').notNull()});
const recordFields=()=>({id:uuid('id').notNull().defaultRandom(),version:integer('version').notNull(),data:jsonb('data').notNull(),created:created()});
export const clients=pgTable('clients',{
  retired:boolean('retired').default(false).notNull(),
  ...scope(),...recordFields()
},t=>[primaryKey({columns:[t.org,t.workspace,t.id]}),
  foreignKey({columns:[t.org,t.workspace],foreignColumns:[workspaces.org,workspaces.workspace]})]);
export const projects=pgTable('projects',{
  ...scope(),...recordFields(),reference:text('reference').notNull()
},t=>[primaryKey({columns:[t.org,t.workspace,t.id]}),unique().on(t.org,t.workspace,t.reference),
  foreignKey({columns:[t.org,t.workspace],foreignColumns:[workspaces.org,workspaces.workspace]})]);
export const projectEvents=pgTable('project_events',{
  ...scope(),project:uuid('project_id').notNull(),version:integer('version').notNull(),actor:uuid('actor').notNull(),
  status:text('status').notNull(),reason:text('reason').notNull(),created:created()
},t=>[primaryKey({columns:[t.org,t.workspace,t.project,t.version]}),
  foreignKey({columns:[t.org,t.workspace,t.project],foreignColumns:[projects.org,projects.workspace,projects.id]})]);
export const locations=pgTable('locations',{
  ...scope(),...recordFields(),project:uuid('project_id').notNull()
},t=>[primaryKey({columns:[t.org,t.workspace,t.id]}),
  foreignKey({columns:[t.org,t.workspace,t.project],foreignColumns:[projects.org,projects.workspace,projects.id]})]);
export const catalog=pgTable('equipment_revisions',{
  media:jsonb('media').$type<Media>().default({}).notNull(),
  retired:boolean('retired').default(false).notNull(),
  org:uuid('org_id').notNull().references(()=>organizations.id),...recordFields()
},t=>[primaryKey({columns:[t.org,t.id,t.version]})]);
export const files=pgTable('project_files',{
  ...scope(),id:uuid('id').primaryKey().defaultRandom(),site:uuid('site'),model:uuid('model'),revision:integer('revision'),
  name:text('name').notNull(),sha:text('sha').notNull(),content:text('content').notNull(),created:created()
},t=>[foreignKey({columns:[t.org,t.workspace,t.site],foreignColumns:[locations.org,locations.workspace,locations.id]}),
  foreignKey({columns:[t.org,t.model,t.revision],foreignColumns:[catalog.org,catalog.id,catalog.version]})]);
export const hiddenModels=pgTable('catalog_hidden',{
  org:uuid('org_id').notNull().references(()=>organizations.id),model:uuid('model').notNull()
},t=>[primaryKey({columns:[t.org,t.model]})]);
export const examples=pgTable('catalog_examples',{
  key:text('key').primaryKey(),id:uuid('id').notNull().defaultRandom().unique()
});
export const drawings = pgTable('local_designer_drawings', {
  ...scope(),site:uuid('site'),archived:boolean('archived').default(false).notNull(),primaryFor:uuid('primary_for'),id:uuid('id').notNull(),version:integer('version').notNull(),
  drawing:jsonb('drawing').notNull(),updated:timestamp('updated',{withTimezone:true}).notNull().defaultNow()
},t=>[primaryKey({columns:[t.org,t.workspace,t.id]}),
  foreignKey({columns:[t.org,t.workspace],foreignColumns:[workspaces.org,workspaces.workspace]}),
  foreignKey({columns:[t.org,t.workspace,t.site],foreignColumns:[locations.org,locations.workspace,locations.id]}),
  foreignKey({columns:[t.org,t.workspace,t.primaryFor],foreignColumns:[projects.org,projects.workspace,projects.id]}),
  unique('one_primary_design').on(t.org,t.workspace,t.primaryFor),
  index('drawing_recent').on(t.org,t.workspace,t.updated,t.id)]);
export const sheets = pgTable('local_sld_revisions', {
  ...scope(),drawingId:uuid('drawing_id').notNull(),version:integer('version').notNull(),
  created:created(),snapshot:jsonb('snapshot').notNull()
},t=>[primaryKey({columns:[t.org,t.workspace,t.drawingId,t.version]}),
  foreignKey({columns:[t.org,t.workspace,t.drawingId],foreignColumns:[drawings.org,drawings.workspace,drawings.id]})]);

const event=()=>({...scope(),id:uuid('id').primaryKey().defaultRandom(),created:created(),
  actor:text('actor').notNull(),requestId:text('request_id').notNull(),action:text('action').notNull(),
  drawingId:uuid('drawing_id').notNull(),version:integer('version').notNull()});
export const audit=pgTable('audit_events',event(),t=>[
  foreignKey({columns:[t.org,t.workspace],foreignColumns:[workspaces.org,workspaces.workspace]}),
  index('audit_timeline').on(t.org,t.workspace,t.created,t.id)]);
export const outbox=pgTable('outbox',{...event(),published:timestamp('published',{withTimezone:true})},t=>[
  foreignKey({columns:[t.org,t.workspace],foreignColumns:[workspaces.org,workspaces.workspace]}),
  index('outbox_queue').on(t.org,t.workspace,t.published,t.created)]);

const id=()=>uuid('id').defaultRandom().primaryKey();
const expires=()=>timestamp('expires',{withTimezone:true}).notNull();
export const users=pgTable('accounts',{
  id:id(),email:text('email').unique().notNull(),name:text('name').notNull(),password:text('password').notNull(),
  verified:boolean('verified').default(false).notNull(),mfa:text('mfa'),pending:text('pending'),recovery:text('recovery'),created:created()
});
const account=()=>uuid('account').notNull().references(()=>users.id);
const orgId=()=>uuid('org_id').notNull().references(()=>organizations.id);
export const profiles=pgTable('organization_profiles',{
  org:orgId().primaryKey(),owner:account(),color:text('color').default('#17654f').notNull(),kind:text('kind').notNull()
});
export const roles=pgTable('workspace_roles',{
  org:orgId(),id:id(),name:text('name').notNull(),review:boolean('can_review').notNull().default(false),write:boolean('can_write').notNull(),manage:boolean('can_manage').notNull()
},t=>[unique().on(t.org,t.id),unique().on(t.org,t.name)]);
export const members=pgTable('workspace_members',{
  ...scope(),account:account(),role:uuid('role').notNull()
},t=>[primaryKey({columns:[t.org,t.workspace,t.account]}),
  foreignKey({columns:[t.org,t.workspace],foreignColumns:[workspaces.org,workspaces.workspace]}),
  foreignKey({columns:[t.org,t.role],foreignColumns:[roles.org,roles.id]}),index('member_lookup').on(t.account)]);
export const invites=pgTable('workspace_invites',{
  ...scope(),email:text('email').notNull(),role:uuid('role').notNull(),digest:text('digest').primaryKey(),expires:expires(),inviter:account()
},t=>[foreignKey({columns:[t.org,t.workspace],foreignColumns:[workspaces.org,workspaces.workspace]}),
  foreignKey({columns:[t.org,t.role],foreignColumns:[roles.org,roles.id]}),unique().on(t.org,t.workspace,t.email)]);
export const tickets=pgTable('account_tickets',{
  digest:text('digest').primaryKey(),purpose:text('purpose').notNull(),account:account(),expires:expires()
},t=>[unique().on(t.account,t.purpose)]);
export const sessions=pgTable('device_sessions',{
  id:id(),account:account(),...scope(),digest:text('digest').unique().notNull(),device:text('device').notNull(),created:created(),expires:expires()
},t=>[foreignKey({columns:[t.org,t.workspace],foreignColumns:[workspaces.org,workspaces.workspace]}),index('device_account').on(t.account)]);
export const keys=pgTable('workspace_keys',{
  ...scope(),id:id(),account:account(),name:text('name').notNull(),digest:text('digest').unique().notNull(),
  write:boolean('can_write').notNull(),expires:expires()
},t=>[foreignKey({columns:[t.org,t.workspace],foreignColumns:[workspaces.org,workspaces.workspace]})]);
export const events=pgTable('identity_events',{
  id:id(),account:account(),org:orgId(),workspace:uuid('workspace_id'),action:text('action').notNull(),target:text('target'),created:created()
});

export const simulations=pgTable('yield_runs',{
  ...scope(),drawingId:uuid('drawing_id').notNull(),id:uuid('id').notNull(),version:integer('version').notNull(),
  name:text('name').notNull(),archived:boolean('archived').default(false).notNull(),
  created:created(),snapshot:jsonb('snapshot').notNull(),inputs:jsonb('inputs').notNull(),result:jsonb('result').notNull()
},t=>[primaryKey({columns:[t.org,t.workspace,t.drawingId,t.id]}),
  foreignKey({columns:[t.org,t.workspace,t.drawingId],foreignColumns:[drawings.org,drawings.workspace,drawings.id]}),
  index('yield_history').on(t.org,t.workspace,t.drawingId,t.created)]);

const designKey=()=>({...scope(),drawingId:uuid('drawing_id').notNull()});
const versionKey=()=>({...designKey(),version:integer('version').notNull()});
export const versions=pgTable('design_versions',{
  ...versionKey(),created:created(),snapshot:jsonb('snapshot').notNull(),author:uuid('author'),
  label:text('label').default('').notNull(),template:boolean('template').default(false).notNull()
},t=>[primaryKey({columns:[t.org,t.workspace,t.drawingId,t.version]}),
  foreignKey({columns:[t.org,t.workspace,t.drawingId],foreignColumns:[drawings.org,drawings.workspace,drawings.id]})]);
export const leases=pgTable('design_leases',{
  ...designKey(),holder:uuid('holder').notNull(),digest:text('digest').notNull(),expires:expires()
},t=>[primaryKey({columns:[t.org,t.workspace,t.drawingId]}),
  foreignKey({columns:[t.org,t.workspace,t.drawingId],foreignColumns:[drawings.org,drawings.workspace,drawings.id]})]);
export const discussion=pgTable('design_comments',{
  ...versionKey(),id:id(),author:uuid('author').notNull(),created:created(),body:text('body').notNull(),
  updated:timestamp('updated',{withTimezone:true}),resolved:boolean('resolved').notNull().default(false)
},t=>[foreignKey({columns:[t.org,t.workspace,t.drawingId,t.version],foreignColumns:[versions.org,versions.workspace,versions.drawingId,versions.version]}),
  index('design_discussion').on(t.org,t.workspace,t.drawingId,t.version)]);
export const activity=pgTable('design_activity',{
  ...versionKey(),id:id(),actor:uuid('actor').notNull(),created:created(),action:text('action').notNull(),detail:text('detail').notNull()
},t=>[foreignKey({columns:[t.org,t.workspace,t.drawingId,t.version],foreignColumns:[versions.org,versions.workspace,versions.drawingId,versions.version]}),
  index('design_timeline').on(t.org,t.workspace,t.drawingId,t.created)]);
export const shares=pgTable('design_shares',{
  ...versionKey(),id:id(),created:created(),expires:expires(),digest:text('digest').unique().notNull(),
  presentation:jsonb('presentation').notNull(),revoked:boolean('revoked').default(false).notNull()
},t=>[foreignKey({columns:[t.org,t.workspace,t.drawingId,t.version],foreignColumns:[versions.org,versions.workspace,versions.drawingId,versions.version]})]);

export const exportsQueue=pgTable('design_exports',{
  ...versionKey(),id:id(),created:created(),expires:expires(),actor:uuid('actor').notNull(),name:text('name').notNull(),
  state:text('state').notNull().default('queued'),progress:integer('progress').notNull().default(0),
  attempts:integer('attempts').notNull().default(0),lease:uuid('lease'),claimed:timestamp('claimed',{withTimezone:true}),
  message:text('message').notNull().default(''),manifest:jsonb('manifest').notNull(),payload:jsonb('payload'),
  sha:text('sha'),bytes:integer('bytes'),content:text('content')
},t=>[foreignKey({columns:[t.org,t.workspace,t.drawingId,t.version],foreignColumns:[versions.org,versions.workspace,versions.drawingId,versions.version]}),
  index('design_exports_history').on(t.org,t.workspace,t.drawingId,t.created),index('export_pending').on(t.state,t.created),
  index('export_active_tenant').on(t.org,t.state,t.created).where(sql`state IN ('running','queued')`),
  index('export_retention').on(t.expires).where(sql`state NOT IN ('expired','deleted')`),
  index('export_last_claim').on(t.org,t.claimed.desc()).where(sql`claimed IS NOT NULL`)]);

export const estimates=pgTable('design_estimates',{
  ...versionKey(),id:uuid('id').notNull(),revision:integer('revision').notNull(),actor:uuid('actor').notNull(),
  created:created(),deleted:boolean('deleted').default(false).notNull(),
  data:jsonb('data').$type<import('../projects/pricing').Priced>().notNull()
},t=>[primaryKey({columns:[t.org,t.workspace,t.drawingId,t.id,t.revision]}),
  foreignKey({columns:[t.org,t.workspace,t.drawingId,t.version],foreignColumns:[versions.org,versions.workspace,versions.drawingId,versions.version]})]);
