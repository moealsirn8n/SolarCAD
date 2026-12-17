import {BadRequestException,Controller,Get,Query,UseGuards} from '@nestjs/common';
import {ApiCookieAuth,ApiTags} from '@nestjs/swagger';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {Database,type Scope} from '../../database';
import {SessionGuard,WorkspaceScope} from '../../identity/access';

const filters=z.strictObject({
  q:z.string().trim().max(100).default(''),
  state:z.enum(['All','Draft','In review','Changes requested','Approved']).default('All'),
  latest:z.enum(['0','1']).default('0'),open:z.enum(['0','1']).default('0'),
  locked:z.enum(['0','1']).default('0'),page:z.coerce.number().int().min(1).max(1000000).default(1)
});
const pageSize=25;

@ApiTags('Design revisions')
@ApiCookieAuth()
@UseGuards(SessionGuard)
@Controller('reviews')
export class ReviewQueueController {
  constructor(private readonly db:Database){}
  @Get()
  async list(@WorkspaceScope() scope:Scope,@Query() raw:unknown){
    const params=filters.safeParse(raw);
    if(!params.success)throw new BadRequestException('Check the review filters.');
    const {q,state,latest,open,locked,page}=params.data;
    // Use one scoped snapshot for status totals, active leases and the page. Keep comments and lock tokens private.
    return this.db.scoped(scope,async tx=>{
      const {rows}=await tx.execute(sql`
        WITH decisions AS (
          SELECT DISTINCT ON (drawing_id,version) drawing_id,version,action,created,actor
          FROM design_activity
          WHERE org_id=${scope.org} AND workspace_id=${scope.workspace}
            AND action IN ('In review','Approved','Changes requested')
          ORDER BY drawing_id,version,created DESC,id DESC
        ), notes AS (
          SELECT drawing_id,version,count(*)::int AS unresolved FROM design_comments
          WHERE org_id=${scope.org} AND workspace_id=${scope.workspace} AND NOT resolved AND body<>''
          GROUP BY drawing_id,version
        ), candidates AS (
          SELECT v.drawing_id AS id,v.version,d.version AS head,v.snapshot->>'name' AS name,v.label,
            p.data->>'name' AS project,l.data->>'name' AS site,
            coalesce(a.action,'Draft') AS state,coalesce(a.created,v.created) AS updated,
            coalesce(a.actor,v.author) AS actor,k.holder,k.expires,coalesce(n.unresolved,0) AS unresolved
          FROM design_versions v JOIN local_designer_drawings d
            ON (d.org_id,d.workspace_id,d.id)=(v.org_id,v.workspace_id,v.drawing_id)
          LEFT JOIN locations l ON (l.org_id,l.workspace_id,l.id)=(d.org_id,d.workspace_id,d.site)
          LEFT JOIN projects p ON (p.org_id,p.workspace_id,p.id)=(d.org_id,d.workspace_id,l.project_id)
          LEFT JOIN design_leases k ON (k.org_id,k.workspace_id,k.drawing_id)=(v.org_id,v.workspace_id,v.drawing_id)
            AND k.expires>now()
          LEFT JOIN notes n ON (n.drawing_id,n.version)=(v.drawing_id,v.version)
          LEFT JOIN decisions a ON (a.drawing_id,a.version)=(v.drawing_id,v.version)
          WHERE v.org_id=${scope.org} AND v.workspace_id=${scope.workspace} AND NOT d.archived
            AND (${latest}='0' AND (a.action IS NOT NULL OR n.unresolved>0) OR v.version=d.version)
            AND (${open}='0' OR n.unresolved>0) AND (${locked}='0' OR k.holder IS NOT NULL)
        ), matches AS (
          SELECT * FROM candidates WHERE strpos(lower(concat_ws(' ',name,label,site,project)),lower(${q}))>0
        ), selected AS (
          SELECT * FROM matches WHERE ${state}='All' OR state=${state}
          ORDER BY CASE state WHEN 'In review' THEN 1 WHEN 'Changes requested' THEN 2 WHEN 'Draft' THEN 3 ELSE 4 END,
            updated DESC,id,version DESC LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}
        )
        SELECT coalesce((SELECT json_object_agg(state,num) FROM
          (SELECT state,count(*) AS num FROM matches GROUP BY state) counts),'{}') AS counts,
          coalesce((SELECT json_agg(result) FROM (
            SELECT id,version,head,name,label,project,site,state,updated,unresolved,
              public.design_author(actor) AS contributor,public.design_author(holder) AS editor,expires
            FROM selected) result),'[]') AS items`);
      return {...rows[0],pageSize};
    });
  }
}
