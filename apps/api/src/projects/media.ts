import {BadRequestException,ConflictException,Controller,Get,NotFoundException,Param,ParseUUIDPipe,Query,StreamableFile,UseGuards} from '@nestjs/common';
import {ApiCookieAuth,ApiTags} from '@nestjs/swagger';
import {createHash,randomUUID} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {Database,type Scope} from '../database';
import {AccessGuard,WorkspaceScope} from '../identity/access';
import {attachmentBytes,filename} from './attachments';
import type {MediaFile,Media} from './equipment-types';

const imageLimit=384*1024,documentLimit=10*1024*1024;
const file=(limit:number)=>z.strictObject({name:filename,content:z.string().max(4*Math.ceil(limit/3)).min(1)});
export const mediaChanges=z.strictObject({
  thumbnail:file(imageLimit).nullable().optional(),
  datasheet:file(documentLimit).nullable().optional()
}).optional();

// No client-supplied file IDs. Omission preserves the previous slot and null
// removes it from the new revision. Blob writes share the model transaction.
export async function reviseMedia(previous:Media={},changes:z.infer<typeof mediaChanges>,
  insert:(row:MediaFile&{sha:string;content:Buffer})=>Promise<unknown>){
  const next={...previous};
  for(const slot of ['thumbnail','datasheet'] as const){
    const change=changes?.[slot];
    if(change===undefined)continue;
    if(change===null){delete next[slot];continue;}
    const {name,content}=change;
    const pdf=slot==='datasheet';
    if(pdf!==/\.pdf$/i.test(name))throw new BadRequestException(pdf?'Choose a PDF datasheet.':'Choose a JPEG or PNG image.');
    const data=attachmentBytes(name,content);
    if(data.length>(pdf?documentLimit:imageLimit))throw new BadRequestException('Equipment file exceeds its size limit.');
    const mime=pdf?'application/pdf':/\.png$/i.test(name)?'image/png':'image/jpeg';
    const entry={id:randomUUID(),name,mime,bytes:data.length};
    await insert({...entry,content:data,sha:createHash('sha256').update(data).digest('hex')});
    next[slot]=entry;
  }
  return next;
}

@ApiTags('Projects and equipment')
@ApiCookieAuth()
@UseGuards(AccessGuard)
@Controller('catalog')
export class MediaController{
  constructor(private db:Database){}
  @Get('media/:id')
  async file(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    return this.db.scoped(s,async tx=>{
      const row=(await tx.execute(sql`SELECT content,mime,sha FROM equipment_media WHERE id=${id}`)).rows[0];
      if(!row)throw new NotFoundException('File unavailable.');
      const content=row.content as Buffer;
      if(createHash('sha256').update(content).digest('hex')!==row.sha)throw new ConflictException('Equipment file failed integrity verification.');
      return new StreamableFile(content,{type:String(row.mime),length:content.length,disposition:'attachment'});
    });
  }

  @Get(':id/revisions/:version/media')
  references(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string,@Param('version') version:string){
    if(!/^[1-9]\d{0,8}$/.test(version))throw new BadRequestException('Invalid revision');
    return this.db.scoped(s,async tx=>{
      const row=(await tx.execute(sql`SELECT media FROM equipment_revisions WHERE id=${id} AND version=${version}
        UNION ALL SELECT media FROM shared_equipment WHERE id=${id} AND version=${version} LIMIT 1`)).rows[0];
      if(!row)throw new NotFoundException('Equipment unavailable.');
      return row.media as Media;
    });
  }

  @Get('usage')
  matrix(@WorkspaceScope() s:Scope,@Query('history') history?:string,@Query('offset') offset?:string){
    if(offset!==undefined&&!/^\d{1,7}$/.test(offset))throw new BadRequestException('Invalid usage offset');
    return this.referencesFor(s,undefined,history==='1',Number(offset??0));
  }

  @Get(':id/usage')
  usage(@WorkspaceScope() s:Scope,@Param('id',ParseUUIDPipe) id:string){
    return this.referencesFor(s,id.toLowerCase(),false,0);
  }

  private referencesFor(s:Scope,id:string|undefined,history:boolean,offset:number){
    // Reduce each document to unique revision pins in SQL. Geometry and client
    // details never leave the scoped transaction for this view.
    return this.db.scoped(s,async tx=>(await tx.execute(sql`
      WITH docs AS (
        SELECT org_id,workspace_id,id,version,site,archived,primary_for,drawing,updated,false AS historical
        FROM local_designer_drawings
        ${history?sql`UNION ALL
          SELECT d.org_id,d.workspace_id,d.id,v.version,d.site,d.archived,NULL,v.snapshot,v.created,true
          FROM design_versions v JOIN local_designer_drawings d
          ON (v.org_id,v.workspace_id,v.drawing_id)=(d.org_id,d.workspace_id,d.id) WHERE v.version<d.version`:sql``}
      )
      SELECT d.id,d.version,d.archived,d.historical,d.primary_for AS "primaryFor",d.drawing->>'name' AS name,
        p.data->>'name' AS project,ref.pin->>'id' AS model,ref.pin->>'version' AS revision,
        ref.pin->>'label' AS label,ref.role
      FROM docs d LEFT JOIN locations l ON (l.org_id,l.workspace_id,l.id)=(d.org_id,d.workspace_id,d.site)
        LEFT JOIN projects p ON (p.org_id,p.workspace_id,p.id)=(l.org_id,l.workspace_id,l.project_id)
      CROSS JOIN LATERAL (
        SELECT d.drawing#>'{equipment,module}' AS pin,'PV module' AS role
        UNION ALL SELECT d.drawing#>'{equipment,inverter}','Inverter'
        UNION ALL SELECT DISTINCT el->'variant','Additional module' FROM jsonb_array_elements(d.drawing->'panels') el WHERE el ? 'variant'
        UNION ALL SELECT DISTINCT el->'catalog','Combiner' FROM jsonb_array_elements(d.drawing#>'{engineering,combiners}') el
        UNION ALL SELECT DISTINCT el->'catalog','Conductor' FROM jsonb_array_elements(d.drawing#>'{engineering,conductors}') el
        UNION ALL SELECT DISTINCT el->'catalog',el->>'kind' FROM jsonb_array_elements(d.drawing#>'{engineering,equipment}') el
      ) ref
      WHERE ref.pin->>'id' IS NOT NULL ${id?sql`AND ref.pin->>'id'=${id}`:sql``}
      ORDER BY d.updated DESC,d.id,d.version DESC,model,revision,ref.role LIMIT ${id?100:200} OFFSET ${offset}`)).rows);
  }
}
