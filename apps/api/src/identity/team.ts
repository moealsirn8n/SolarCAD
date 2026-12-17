import {BadRequestException,Body,ConflictException,Controller,ForbiddenException,Get,Post,UseGuards} from '@nestjs/common';
import {ApiTags} from '@nestjs/swagger';
import {z} from 'zod';
import {email,name,read,reauth} from './auth';
import {Current,SessionGuard} from './access';
import {Delivery,issue} from './delivery';
import {audit,createOrganization,digest,grant,IdentityStore,token,type Client,type Principal} from './store';

const id=z.uuid();
type Manager=Pick<Principal,'owner'|'manage'|'write'|'review'>;
function authorizeRole(manager:Manager,role:{can_manage:boolean;can_write:boolean;can_review:boolean}){
  if(!manager?.manage||!role||(!manager.owner&&(role.can_manage||role.can_write&&!manager.write||role.can_review&&!manager.review)))
    throw new ForbiddenException('This role requires additional permissions.');
}
async function activate(tx:Client,p:Principal,org:string,workspace:string){
  if(!await grant(tx,p.id,org,workspace))throw new ForbiddenException();
  await tx.query('UPDATE device_sessions SET org_id=$1,workspace_id=$2 WHERE id=$3 AND account=$4',[org,workspace,p.sid,p.id]);
  return {ok:true};
}
async function check(tx:Client,p:Principal,owner=false){
  await tx.query('SELECT org_id FROM organization_profiles WHERE org_id=$1 FOR UPDATE',[p.org]);
  const g=await grant(tx,p.id,p.org,p.workspace);
  if(!g?.manage||owner&&!g.owner)throw new ForbiddenException();
  return g;
}
@ApiTags('Organizations')
@Controller('team')
@UseGuards(SessionGuard)
export class TeamController {
  constructor(private readonly store:IdentityStore,private readonly delivery:Delivery){}
  @Post('switch')
  switchWorkspace(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({org:id,workspace:id}),body);
    return this.store.tx(tx=>activate(tx,p,data.org,data.workspace));
  }
  @Post('organization')
  create(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({name,kind:z.enum(['Individual','Company'])}),body);
    return this.store.tx(async tx=>{
      const g=await createOrganization(tx,p.id,data.name,data.kind);
      return activate(tx,p,g.org,g.workspace);
    });
  }
  @Post('branding')
  branding(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({name,color:z.string().regex(/^#[\da-f]{6}$/i)}),body);
    return this.store.tx(async tx=>{
      await check(tx,p,true);
      await tx.query('UPDATE organizations SET name=$1 WHERE id=$2',[data.name,p.org]);
      await tx.query('UPDATE organization_profiles SET color=$1 WHERE org_id=$2',[data.color,p.org]);
      await audit(tx,p,'organization.updated');
      return {ok:true};
    });
  }
  @Post('workspace')
  workspace(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({name}),body);
    return this.store.tx(async tx=>{
      await check(tx,p,true);
      const w=await tx.query('INSERT INTO workspaces(org_id,name) VALUES($1,$2) RETURNING workspace_id',[p.org,data.name]);
      const workspace=w.rows[0].workspace_id;
      await audit(tx,{...p,workspace},'workspace.created');
      return activate(tx,p,p.org,workspace);
    });
  }
  @Get()
  info(@Current() p:Principal){
    return this.store.tx(async tx=>{
      const keys=(await tx.query('SELECT id,name,can_write,expires FROM workspace_keys WHERE account=$1 AND org_id=$2 AND workspace_id=$3 AND expires>now()',[p.id,p.org,p.workspace])).rows;
      if(!p.manage)return {keys,roles:[],members:[],invites:[]};
      const roles=(await tx.query('SELECT id,name,can_write,can_manage,can_review FROM workspace_roles WHERE org_id=$1 ORDER BY name',[p.org])).rows;
      const members=(await tx.query(`SELECT a.id,a.email,m.role FROM workspace_members m JOIN accounts a ON m.account=a.id
        JOIN organization_profiles o ON o.org_id=m.org_id WHERE m.org_id=$1 AND m.workspace_id=$2 AND m.account<>o.account`,[p.org,p.workspace])).rows;
      const invites=(await tx.query(`SELECT email,expires,role,CASE
        WHEN mail_accepted IS NOT NULL THEN 'Accepted by mail server'
        WHEN mail_due IS NOT NULL THEN CASE WHEN mail_attempts=0 THEN 'Queued' ELSE 'Sending or retrying' END
        WHEN mail_attempts>0 THEN 'Delivery failed' ELSE 'Status unavailable' END AS delivery
        FROM workspace_invites WHERE org_id=$1 AND workspace_id=$2 AND expires>now()`,[p.org,p.workspace])).rows;
      return {keys,roles,members,invites};
    });
  }
  @Post('role')
  role(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({name,write:z.boolean(),manage:z.boolean(),review:z.boolean().default(false)}),body);
    return this.store.tx(async tx=>{
      await check(tx,p,true);
      const result=await tx.query('INSERT INTO workspace_roles(org_id,name,can_write,can_manage,can_review) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[p.org,data.name,data.write,data.manage,data.review]);
      if(!result.rowCount)throw new ConflictException('Choose a unique role name');
      await audit(tx,p,'role.created',data.name);
      return {ok:true};
    });
  }
  @Post('invite')
  async invite(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({email,role:id.nullable(),expectedExpiry:z.iso.datetime().optional()}),body);
    const {seed,hash}=issue('invite');
    await this.store.tx(async tx=>{
      const g=await check(tx,p);
      const existing=await tx.query(`SELECT r.can_manage,r.can_write,r.can_review,i.expires FROM workspace_invites i
        JOIN workspace_roles r ON r.id=i.role AND r.org_id=i.org_id
        WHERE i.org_id=$1 AND i.workspace_id=$2 AND i.email=$3`,[p.org,p.workspace,data.email]);
      if(existing.rowCount)authorizeRole(g,existing.rows[0]);
      if(data.expectedExpiry&&(existing.rows[0]?.expires.toISOString()!==data.expectedExpiry||Date.parse(data.expectedExpiry)<=Date.now()))
        throw new ConflictException('Invitation changed or accepted. Refresh the team before continuing.');
      if(!data.role){
        await tx.query('DELETE FROM workspace_invites WHERE org_id=$1 AND workspace_id=$2 AND email=$3',[p.org,p.workspace,data.email]);
        await audit(tx,p,'invite.cancelled',data.email);
        return;
      }
      const role=(await tx.query('SELECT * FROM workspace_roles WHERE org_id=$1 AND id=$2',[p.org,data.role])).rows[0];
      authorizeRole(g,role);
      if(data.email===p.email)throw new BadRequestException('Choose a different email');
      await tx.query(`INSERT INTO workspace_invites(org_id,workspace_id,email,role,digest,account,expires,mail_seed,mail_due)
        VALUES($1,$2,$3,$4,$5,$6,now()+interval '7 days',$7,now())
        ON CONFLICT(org_id,workspace_id,email) DO UPDATE SET role=excluded.role,digest=excluded.digest,account=excluded.account,
          expires=excluded.expires,mail_seed=excluded.mail_seed,mail_due=now(),mail_attempts=0,mail_accepted=NULL`,
        [p.org,p.workspace,data.email,data.role,hash,p.id,seed]);
      await audit(tx,p,existing.rowCount?'invite.resent':'invite.created',data.email);
    });
    if(data.role)this.delivery.wake();
    return {ok:true,queued:!!data.role};
  }
  @Post('accept')
  accept(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({code:z.string().length(64)}),body);
    return this.store.tx(async tx=>{
      // Serialize acceptance with role changes and cancellations for this organization.
      await tx.query(`SELECT org_id FROM organization_profiles WHERE org_id=(
        SELECT org_id FROM workspace_invites WHERE digest=$1 AND email=$2 AND expires>now()) FOR UPDATE`,[digest(data.code),p.email]);
      const i=(await tx.query('DELETE FROM workspace_invites WHERE digest=$1 AND email=$2 AND expires>now() RETURNING *',[digest(data.code),p.email])).rows[0];
      if(!i)throw new ForbiddenException('Invitation invalid, already accepted or for another email');
      const sender=await grant(tx,i.account,i.org_id,i.workspace_id);
      const role=await tx.query(`SELECT r.can_manage,r.can_write,r.can_review FROM workspace_roles r
        JOIN accounts a ON a.id=$3 AND NOT a.disabled
        JOIN subscriptions s ON s.org=r.org_id AND NOT s.suspended
        WHERE r.org_id=$1 AND r.id=$2`,[i.org_id,i.role,i.account]);
      authorizeRole(sender,role.rows[0]);
      await tx.query('INSERT INTO workspace_members(org_id,workspace_id,account,role) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[i.org_id,i.workspace_id,p.id,i.role]);
      await audit(tx,{id:p.id,org:i.org_id,workspace:i.workspace_id},'invite.accepted');
      return activate(tx,p,i.org_id,i.workspace_id);
    });
  }
  @Post('member')
  member(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({account:id,role:id.nullable(),expectedRole:id.optional()}),body);
    return this.store.tx(async tx=>{
      const g=await check(tx,p);
      const target=await grant(tx,data.account,p.org,p.workspace);
      if(!target||target.owner||p.id===data.account||(!g.owner&&(target.manage||target.write&&!g.write||target.review&&!g.review)))throw new ForbiddenException();
      const args=[p.org,p.workspace,data.account];
      if(data.expectedRole){
        const current=await tx.query('SELECT role FROM workspace_members WHERE org_id=$1 AND workspace_id=$2 AND account=$3 FOR UPDATE',args);
        if(current.rows[0]?.role!==data.expectedRole)throw new ConflictException('This role changed. Refresh the team before continuing.');
      }
      if(data.role){
        const role=(await tx.query('SELECT * FROM workspace_roles WHERE org_id=$1 AND id=$2',[p.org,data.role])).rows[0];
        authorizeRole(g,role);
        await tx.query('UPDATE workspace_members SET role=$4 WHERE org_id=$1 AND workspace_id=$2 AND account=$3',[...args,data.role]);
      }else{
        await tx.query('DELETE FROM workspace_members WHERE org_id=$1 AND workspace_id=$2 AND account=$3',args);
        await tx.query('DELETE FROM device_sessions WHERE org_id=$1 AND workspace_id=$2 AND account=$3',args);
      }
      await tx.query('DELETE FROM workspace_keys WHERE org_id=$1 AND workspace_id=$2 AND account=$3',args);
      await tx.query('DELETE FROM workspace_invites WHERE org_id=$1 AND workspace_id=$2 AND (account=$3 OR email=(SELECT email FROM accounts WHERE id=$3))',args);
      await audit(tx,p,data.role?'member.updated':'member.removed',data.account);
      return {ok:true};
    });
  }
  @Post('transfer')
  transfer(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({account:id,password:z.string().max(128)}),body);
    return this.store.tx(async tx=>{
      await check(tx,p,true);
      await reauth(tx,p.id,data.password);
      if(data.account===p.id||!await grant(tx,data.account,p.org,p.workspace))throw new ForbiddenException();
      await tx.query('UPDATE organization_profiles SET account=$1 WHERE org_id=$2 AND account=$3',[data.account,p.org,p.id]);
      await tx.query(`INSERT INTO workspace_members(org_id,workspace_id,account,role)
        SELECT org_id,$2,$3,id FROM workspace_roles WHERE org_id=$1 AND name='Viewer'
        ON CONFLICT(org_id,workspace_id,account) DO UPDATE SET role=excluded.role`,[p.org,p.workspace,p.id]);
      await tx.query('DELETE FROM workspace_keys WHERE org_id=$1 AND account=$2',[p.org,p.id]);
      await tx.query('DELETE FROM workspace_invites WHERE org_id=$1 AND account=$2',[p.org,p.id]);
      await tx.query('DELETE FROM device_sessions WHERE org_id=$1 AND account=$2 AND workspace_id<>$3',[p.org,p.id,p.workspace]);
      await audit(tx,p,'owner.transferred',data.account);
      return {ok:true};
    });
  }
  @Post('key')
  key(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({name,write:z.boolean(),password:z.string().max(128)}),body);
    return this.store.tx(async tx=>{
      await reauth(tx,p.id,data.password);
      if(data.write&&!p.write)throw new ForbiddenException();
      const value='sc_'+token();
      await tx.query(`INSERT INTO workspace_keys(org_id,workspace_id,account,name,digest,can_write,expires)
        VALUES($1,$2,$3,$4,$5,$6,now()+interval '90 days')`,[p.org,p.workspace,p.id,data.name,digest(value),data.write]);
      await audit(tx,p,'key.created',data.name);
      return {value};
    });
  }
  @Post('revoke')
  revoke(@Current() p:Principal,@Body() body:unknown){
    const data=read(z.object({id}),body);
    return this.store.tx(async tx=>{
      await tx.query('DELETE FROM workspace_keys WHERE id=$1 AND account=$2 AND org_id=$3 AND workspace_id=$4',[data.id,p.id,p.org,p.workspace]);
      await audit(tx,p,'key.revoked',data.id);
      return {ok:true};
    });
  }
}
