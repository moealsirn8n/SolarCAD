import {BadRequestException,Injectable,ForbiddenException} from '@nestjs/common';
import {ApiBody} from '@nestjs/swagger';
import {Pool,type PoolClient} from 'pg';
import {z} from 'zod';

export type Tx=PoolClient;
export const body=(schema:z.ZodType)=>ApiBody({schema:z.toJSONSchema(schema,{target:'openapi-3.0',io:'input'}) as import('@nestjs/swagger/dist/interfaces/open-api-spec.interface').SchemaObject});
export function input<T extends z.ZodType>(schema:T,data:unknown){
  const r=schema.safeParse(data);
  if(!r.success)throw new BadRequestException(r.error.issues.map(i=>i.path.join('.')+' '+i.message).join(', ').slice(0,400));
  return r.data;
}
export async function log(tx:Tx,actor:string|null,org:string|null,action:string,detail:object={}){
  await tx.query('INSERT INTO platform_log(actor,org,action,detail) VALUES($1,$2,$3,$4)',[actor,org,action,detail]);
}
@Injectable()
export class PlatformStore {
  private pool=new Pool({user:'sc_platform',password:process.env.PLATFORM_PASSWORD,connectionTimeoutMillis:2500,statement_timeout:6500,max:6});
  constructor(){this.pool.on('error',()=>console.warn('Platform database connection lost'));}
  async tx<T>(fn:(tx:Tx)=>Promise<T>){
    const tx=await this.pool.connect();
    try{
      await tx.query('BEGIN');
      const value=await fn(tx);
      await tx.query('COMMIT');
      return value;
    }catch(e){await tx.query('ROLLBACK');throw e;}
    finally{tx.release();}
  }
  async operator<T>(user:string,work:(tx:Tx)=>Promise<T>){
    return this.tx(async tx=>{
      const ok=await tx.query('SELECT 1 FROM platform_operators p JOIN accounts a ON p.account=a.id WHERE a.id=$1 AND a.verified AND NOT a.disabled',[user]);
      if(!ok.rowCount)throw new ForbiddenException('Platform operator access required.');
      return work(tx);
    });
  }
  async onModuleDestroy(){await this.pool.end();}
}
