import {releaseInfo} from './operations/release';
import { Global, Injectable, Module, ServiceUnavailableException } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

const scopeSchema=z.object({org:z.uuid(),workspace:z.uuid(),actor:z.uuid(),lease:z.string().max(128).optional(),write:z.boolean(),requestId:z.string().min(1)});
export type Scope=z.infer<typeof scopeSchema>;

export type Tx=Parameters<Parameters<ReturnType<typeof drizzle>['transaction']>[0]>[0];
@Injectable()
export class Database {
  private readonly pool=new Pool({connectionTimeoutMillis:2000,statement_timeout:5000,max:10});
  private readonly db=drizzle(this.pool);
  constructor(){
    this.pool.on('error',()=>console.warn('Idle database connection lost'));
  }
  async scoped<T>(scope:Scope,work:(tx:Tx)=>Promise<T>):Promise<T> {
    if(!scopeSchema.safeParse(scope).success)throw Error('Workspace scope required');
    return this.db.transaction(async tx=>{
      const access=await tx.execute(sql`SELECT set_config('app.actor',${scope.actor},true),set_config('app.write',${scope.write?'yes':'no'},true),set_config('app.org',${scope.org},true),set_config('app.workspace',${scope.workspace},true)
        WHERE current_user='sc_runtime' AND row_security_active('local_designer_drawings')`);
      if(access.rowCount!==1)throw new ServiceUnavailableException();
      return work(tx);
    });
  }
  async release(){
    const {rows}=await this.pool.query('SELECT * FROM public.sc_release_ledger()');
    return releaseInfo(rows);
  }
  async ready(){
    const scope={org:'00000000-0000-4000-8000-000000000001',workspace:'00000000-0000-4000-8000-000000000002',
      actor:'00000000-0000-4000-8000-000000000000',write:false,requestId:'readiness'};
    const result=await this.scoped(scope,tx=>tx.execute(sql`
      SELECT 1 FROM workspaces w JOIN organizations o ON o.id=w.org_id
      JOIN pg_roles r ON r.rolname=current_user
      WHERE w.workspace_id=${scope.workspace} AND w.org_id=${scope.org}
      AND NOT r.rolsuper AND NOT r.rolbypassrls
      AND row_security_active('local_designer_drawings')
      AND row_security_active('local_sld_revisions')
      AND has_table_privilege('audit_events','INSERT') AND has_table_privilege('outbox','INSERT')
    `));
    return result.rowCount===1&&(await this.release()).compatible;
  }
  async onModuleDestroy(){await this.pool.end();}
}
@Global()
@Module({providers:[Database],exports:[Database]})
export class DatabaseModule {}
