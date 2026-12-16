import {HttpException,CanActivate,createParamDecorator,ExecutionContext,ForbiddenException,Injectable,UnauthorizedException} from '@nestjs/common';
import {sign,verify} from 'jsonwebtoken';
import type {Request,Response} from 'express';
import {IdentityStore,grant,digest,secret,token,type Principal,type Client} from './store';
import type {Scope} from '../database';

const options={httpOnly:true,secure:process.env.WEB_ORIGIN?.startsWith('https://'),sameSite:'lax' as const,path:'/api/v1'};
export function cookies(res:Response,sid:string,refresh:string){
  res.cookie('sc_access',sign({sid},secret(),{algorithm:'HS256',expiresIn:'10m',issuer:'solarcad'}),{...options,maxAge:600000});
  res.cookie('sc_refresh',refresh,{...options,path:'/api/v1/auth',maxAge:30*86400000});
}
export async function session(tx:Client,id:string,device:string){
  const refresh=token();
  const row=await tx.query(`INSERT INTO device_sessions(account,org_id,workspace_id,digest,device,expires)
    SELECT $1,p.org_id,w.workspace_id,$2,$3,now()+interval '30 days'
    FROM organization_profiles p JOIN workspaces w ON w.org_id=p.org_id
    WHERE p.account=$1 ORDER BY w.created LIMIT 1 RETURNING id`,[id,digest(refresh),device.slice(0,150)]);
  if(!row.rowCount){
    const member=await tx.query(`INSERT INTO device_sessions(account,org_id,workspace_id,digest,device,expires)
      SELECT account,org_id,workspace_id,$2,$3,now()+interval '30 days' FROM workspace_members
      WHERE account=$1 LIMIT 1 RETURNING id`,[id,digest(refresh),device.slice(0,150)]);
    if(!member.rowCount)throw new ForbiddenException('No workspace membership');
    return {sid:member.rows[0].id,refresh};
  }
  return {sid:row.rows[0].id,refresh};
}
export type UserRequest=Request&{principal:Principal};
export const Current=createParamDecorator((_,ctx:ExecutionContext)=>ctx.switchToHttp().getRequest<UserRequest>().principal);
export const WorkspaceScope=createParamDecorator((_,ctx:ExecutionContext):Scope=>{
  const req=ctx.switchToHttp().getRequest<UserRequest>();
  const p=req.principal;
  return {org:p.org,workspace:p.workspace,actor:p.id,lease:req.get('x-design-lock'),write:p.write,requestId:String(req.headers['x-request-id'])};
});

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly store:IdentityStore){}
  async canActivate(ctx:ExecutionContext){
    const req=ctx.switchToHttp().getRequest<UserRequest>();
    const key=req.headers.authorization;
    let sid='';
    if(key){
      if(!/^Bearer sc_[a-f0-9]{64}$/.test(key))throw new UnauthorizedException();
    }else{
      try{
        const claims=verify(req.cookies.sc_access,secret(),{algorithms:['HS256'],issuer:'solarcad'});
        if(typeof claims!=='object'||typeof claims.sid!=='string')throw Error();
        sid=claims.sid;
      }catch{throw new UnauthorizedException('Sign in to SolarCAD');}
    }
    req.principal=await this.store.tx(async tx=>{
      const result=key?await tx.query(`SELECT a.id,a.email,a.name,k.id AS key,k.org_id,k.workspace_id,k.can_write
        FROM workspace_keys k JOIN accounts a ON a.id=k.account WHERE k.digest=$1 AND k.expires>now() AND a.verified AND NOT a.disabled`,[digest(key.slice(7))]):
        await tx.query(`SELECT a.id,a.email,a.name,s.org_id,s.workspace_id FROM device_sessions s JOIN accounts a ON a.id=s.account
          WHERE s.id=$1 AND s.expires>now() AND a.verified AND NOT a.disabled`,[sid]);
      const user=result.rows[0];
      if(!user)throw new UnauthorizedException();
      const access=await grant(tx,user.id,user.org_id,user.workspace_id);
      if(!access)throw new ForbiddenException('Workspace membership required');
      if(req.headers['x-workspace-id']&&req.headers['x-workspace-id']!==access.workspace)
        throw new ForbiddenException('Workspace changed. Reopen your drawing.');
      const suspended=(await tx.query('SELECT suspended FROM subscriptions WHERE org=$1',[access.org])).rows[0]?.suspended;
      if(suspended&&!/^\/api\/v1\/(auth|platform|subscriptions)(\/|$)|^\/api\/v1\/team\/switch\/?$/.test(req.path))
        throw new ForbiddenException('Organization suspended. Contact the platform operator.');
      if(key){
        const status=(await tx.query('SELECT sc_key_call($1) AS status',[access.org])).rows[0].status;
        if(status==='disabled')throw new ForbiddenException('API access disabled for this plan.');
        if(status!=='ok')throw new HttpException('Monthly API quota reached. Check Billing.',429);
      }
      const write=access.write&&(!key||user.can_write);
      if(req.method==='PUT'&&!write)throw new ForbiddenException('Drawing edits require write permission');
      return {id:user.id,email:user.email,name:user.name,org:access.org,workspace:access.workspace,
        owner:access.owner,manage:access.manage,review:access.review&&!key,write,sid,key:user.key};
    });
    return true;
  }
}
@Injectable()
export class SessionGuard extends AccessGuard {
  constructor(store:IdentityStore){super(store);}
  async canActivate(ctx:ExecutionContext){
    if(ctx.switchToHttp().getRequest<Request>().headers.authorization)throw new ForbiddenException();
    return super.canActivate(ctx);
  }
}
