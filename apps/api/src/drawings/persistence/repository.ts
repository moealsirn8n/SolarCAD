import {record,keyFor,fence} from './coordination';
import {versions} from '../schema';
import {checkSchedule,groups} from '../../projects/catalog-links';
import {checkSelection,models} from '../../projects/catalog';
import {locations,projects} from '../schema';
import {ConflictException,Injectable,NotFoundException} from '@nestjs/common';
import {Database,type Scope,type Tx} from '../../database';
import type {PageDto} from '../../http';
import type {validateSave} from '../validation';
import { and, eq, desc,sql } from 'drizzle-orm';
import { drawings,sheets,audit,outbox,organizations,workspaces } from '../schema';

@Injectable()
export class DrawingRepository {
  constructor(private readonly db:Database){}
  async workspace(scope:Scope){
    const [workspace]=await this.db.scoped(scope,tx=>tx.select({
      organization:organizations.name,workspace:workspaces.name
    }).from(workspaces).innerJoin(organizations,eq(workspaces.org,organizations.id))
      .where(and(eq(workspaces.org,scope.org),eq(workspaces.workspace,scope.workspace))));
    if(!workspace)throw new NotFoundException();
    return workspace;
  }
  async list(scope:Scope,page:PageDto){
    const data=await this.db.scoped(scope,tx=>tx.select({id:drawings.id,version:drawings.version,
      name:sql<string>`${drawings.drawing}->>'name'`,updated:drawings.updated
    }).from(drawings).where(and(eq(drawings.org,scope.org),eq(drawings.workspace,scope.workspace),
      eq(drawings.archived,false),page.search?sql`strpos(lower(${drawings.drawing}->>'name'),lower(${page.search}))>0`:undefined,
      page.after?sql`(${drawings.updated},${drawings.id}) < (
        select updated,id from local_designer_drawings where org_id=${scope.org}
        and workspace_id=${scope.workspace} and id=${page.after}
      )`:undefined)).orderBy(desc(drawings.updated),desc(drawings.id)).limit(page.limit+1));
    const next=data.length>page.limit?data[page.limit-1].id:null;
    return {data:data.slice(0,page.limit),next};
  }
  async load(scope:Scope,key:string){
    const [row]=await this.db.scoped(scope,tx=>tx.select({archived:drawings.archived,id:drawings.id,version:drawings.version,drawing:drawings.drawing})
      .from(drawings).where(and(eq(drawings.org,scope.org),eq(drawings.workspace,scope.workspace),eq(drawings.id,key))));
    if(!row)throw new NotFoundException();
    return row;
  }
  async history(scope:Scope,key:string){
    return this.db.scoped(scope,tx=>tx.select({version:sheets.version,created:sheets.created}).from(sheets)
      .where(and(eq(sheets.org,scope.org),eq(sheets.workspace,scope.workspace),eq(sheets.drawingId,key)))
      .orderBy(desc(sheets.version)).limit(100));
  }
  async revision(scope:Scope,key:string,version:string){
    const [row]=await this.db.scoped(scope,tx=>tx.select({version:sheets.version,created:sheets.created,snapshot:sheets.snapshot})
      .from(sheets).where(and(eq(sheets.org,scope.org),eq(sheets.workspace,scope.workspace),
        eq(sheets.drawingId,key),eq(sheets.version,Number(version)))));
    if(!row)throw new NotFoundException();
    return row;
  }
  module(scope:Scope,pin:{id:string;version:number}){
    return this.db.scoped(scope,async tx=>{
      const entry=(await models(tx,scope.org)).find(e=>e.id===pin.id&&e.version===pin.version&&!e.retired);
      const m=entry?.data;
      if(!m||m.kind!=='module')throw new NotFoundException('Module unavailable');
      const {widthMm,heightMm,manufacturer,model,kind,source,iscCoeff,...ratings}=m;
      return {widthMm,heightMm,variant:{...pin,label:manufacturer+' '+model,...ratings}};
    });
  }
  async save(scope:Scope,key:string,input:ReturnType<typeof validateSave>,source?:{id:string;version:number;kind:'Imported'|'Restored'|'Duplicated'|'From template'}){
    return this.db.scoped(scope,tx=>this.saveIn(tx,scope,key,input,source));
  }
  async saveIn(tx:Tx,scope:Scope,key:string,input:ReturnType<typeof validateSave>,source?:{id:string;version:number;kind:'Imported'|'Restored'|'Duplicated'|'From template'}){
    const {org,workspace,actor,requestId}=scope;
    const {version,drawing:doc,revision}=input;
    const values = { drawing: doc, version: version + 1 };
    if(version)await fence(tx,key,scope);
    // A permanent delete must see a newly saved pin or finish before we validate it.
    if(doc.equipment||doc.engineering||doc.panels.some(p=>p.variant))
      await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(4180121)`);
    if(doc.site){
      const [site]=await tx.select({project:projects.data}).from(locations)
        .innerJoin(projects,and(eq(projects.id,locations.project),eq(projects.workspace,locations.workspace),eq(projects.org,locations.org)))
        .where(eq(locations.id,doc.site));
      if(!site)throw new NotFoundException('Location unavailable');
      if(!version&&(site.project as {archived:boolean}).archived)throw new ConflictException('Project archived');
    }
    if(doc.equipment)await checkSelection(tx,org,doc.equipment,doc.ratings,doc.footprint,!version&&!source);
    const schedule=doc.engineering;
    if(schedule&&groups.some(k=>schedule[k].some(row=>row.catalog))){
      const issue=checkSchedule(schedule,await models(tx,org),!version&&!source);
      if(issue)throw new ConflictException(issue);
    }
    if(doc.panels.some(p=>p.variant)){
      const entries=new Map((await models(tx,org)).map(m=>[m.id+'/'+m.version,m]));
      for(const p of doc.panels){
        const v=p.variant;
        if(!v)continue;
        const entry=entries.get(v.id+'/'+v.version);
        if(!version&&!source&&entry?.retired)throw new ConflictException('Choose active modules for a new drawing.');
        const spec=entry?.data;
        if(!spec||spec.kind!=='module'||spec.widthMm!==p.footprint?.widthMm||spec.heightMm!==p.footprint.heightMm||
          (['watts','voc','vmp','isc','imp','systemV','vocCoeff','vmpCoeff','technology'] as const).some(k=>v[k]!==spec[k]))
          throw new ConflictException('Module revision differs from the catalog.');
        v.label=spec.manufacturer+' '+spec.model;
      }
    }
    const [saved] = version === 0
      ? await tx.insert(drawings).values({org,workspace,id:key,site:doc.site,...values}).onConflictDoNothing().returning()
      : await tx.update(drawings).set({...values,updated:sql`now()`}).where(and(eq(drawings.org,org),eq(drawings.workspace,workspace),eq(drawings.id, key), eq(drawings.version, version),eq(drawings.archived,false),doc.site?eq(drawings.site,doc.site):sql`${drawings.site} is null`)).returning();
    if (!saved) throw new ConflictException('Another tab saved this drawing. Save a copy to keep your edits.');
    await tx.insert(versions).values({...keyFor(scope,key),version:saved.version,author:actor,snapshot:doc});
    await record(tx,scope,key,saved.version,source?.kind??(revision?'Saved diagram':version?'Saved':'Created'),
      source?source.id+' · v'+source.version:'');
    if(revision)await tx.insert(sheets).values({org,workspace,drawingId:key,version:saved.version,snapshot:doc});
    const event={org,workspace,actor,requestId,drawingId:key,version:saved.version,
      action:revision?'drawing.revision_saved':'drawing.saved'};
    await tx.insert(audit).values(event);
    await tx.insert(outbox).values(event);
    return {id:saved.id,version:saved.version,drawing:saved.drawing};
  }
}
