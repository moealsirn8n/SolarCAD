import {BadRequestException,ConflictException} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import {and,eq} from 'drizzle-orm';
import {z} from 'zod';
import type {Scope,Tx} from '../database';
import {projects,locations,files,drawings} from '../drawings/schema';
import {validateSave} from '../drawings/validation';
import type {DrawingRepository} from '../drawings/persistence/repository';
import type {ProjectData} from './fields';

const selected=z.strictObject({id:z.uuid().toLowerCase(),version:z.int().positive()});
const selection=z.array(selected).refine(items=>new Set(items.map(i=>i.id)).size===items.length,'Repeated selection');
export const projectCopy=z.strictObject({source:selected,sites:selection,plans:z.boolean(),designs:selection});

// Called in the project creation transaction. A stale selection or a quota failure
// must roll back the entire copy, including new site IDs and drawing events.
export async function copyContents(tx:Tx,s:Scope,target:string,copy:z.infer<typeof projectCopy>,repo:DrawingRepository){
  const scope={org:s.org,workspace:s.workspace};
  const changed=()=>new ConflictException('The source or selection changed. Refresh and select the content again.');
  const [source]=await tx.select().from(projects).where(eq(projects.id,copy.source.id)).for('share');
  if(!source||source.version!==copy.source.version||(source.data as ProjectData).archived)throw changed();
  if(copy.source.id===target.toLowerCase())throw new BadRequestException('Select another project.');
  const sites=new Map<string,string>();
  for(const ref of copy.sites){
    const [location]=await tx.select().from(locations)
      .where(and(eq(locations.id,ref.id),eq(locations.project,source.id),eq(locations.version,ref.version))).for('share');
    if(!location)throw changed();
    const [created]=await tx.insert(locations).values({...scope,project:target,version:1,data:location.data}).returning();
    sites.set(ref.id,created.id);
    if(copy.plans){
      const plans=await tx.select({name:files.name,sha:files.sha,content:files.content}).from(files).where(eq(files.site,ref.id));
      for(const plan of plans)await tx.insert(files).values({...scope,site:created.id,...plan});
    }
  }
  for(const ref of copy.designs){
    const [original]=await tx.select().from(drawings)
      .where(and(eq(drawings.id,ref.id),eq(drawings.version,ref.version),eq(drawings.archived,false))).for('share');
    const site=original?.site&&sites.get(original.site);
    if(!site)throw changed();
    const drawing={...original.drawing as object,site,cadHistory:undefined};
    await repo.saveIn(tx,s,randomUUID(),validateSave({drawing,version:0}),{...ref,kind:'Duplicated'});
  }
}
