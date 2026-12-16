import {ConflictException,NotFoundException} from '@nestjs/common';
import {and,eq,sql} from 'drizzle-orm';
import {digest} from '../../identity/store';
import type {Scope,Tx} from '../../database';
import {leases,drawings,activity} from '../schema';

export const keyFor=(s:Scope,id:string)=>({org:s.org,workspace:s.workspace,drawingId:id});
export async function record(tx:Tx,s:Scope,id:string,version:number,action:string,detail=''){
  await tx.insert(activity).values({...keyFor(s,id),actor:s.actor,version,action,detail,created:sql`clock_timestamp()`});
}
export async function lockDesign(tx:Tx,id:string){
  const [row]=await tx.select({version:drawings.version,archived:drawings.archived,site:drawings.site})
    .from(drawings).where(eq(drawings.id,id)).for('update');
  if(!row)throw new NotFoundException();
  return row;
}
export async function holder(tx:Tx,id:string,s:Scope){
  const [row]=await tx.select({actor:leases.holder,name:sql<string>`public.design_author(${leases.holder})`,
    expires:leases.expires,digest:leases.digest}).from(leases)
    .where(and(eq(leases.drawingId,id),sql`${leases.expires}>clock_timestamp()`));
  if(!row)return null;
  return {name:row.name??'Workspace member',expires:row.expires,mine:row.actor===s.actor&&!!s.lease&&row.digest===digest(s.lease)};
}
// The drawing row serializes acquisitions, saves, archive operations and restorations.
// A submitted fence must still be live even if no one else has claimed the next one.
export async function fence(tx:Tx,id:string,s:Scope){
  const row=await lockDesign(tx,id);
  const lock=await holder(tx,id,s);
  if(lock&&!lock.mine)throw new ConflictException(lock.name+' holds the edit lock. Save a copy or wait for release.');
  if(s.lease&&!lock)throw new ConflictException('Your edit lock expired. Check the latest version or save a copy.');
  return row;
}
