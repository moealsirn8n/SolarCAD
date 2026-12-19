import {BadRequestException,Body,Controller,ForbiddenException,Get,Headers,Post,Req,Res,UnauthorizedException,UseGuards} from '@nestjs/common';
import {ApiTags} from '@nestjs/swagger';
import {Throttle} from '@nestjs/throttler';
import type {Request,Response} from 'express';
import {z} from 'zod';
import * as argon from 'argon2';
import {cookies,Current,session,SessionGuard} from './access';
import {checkInvitation} from './invitation';
import {Delivery,issue} from './delivery';
import {IdentityStore,createOrganization,digest,token,seal,totp,grants,type Principal,type Client} from './store';

export const name=z.string().trim().min(1).max(80);
export const email=z.string().trim().toLowerCase().email().max(254);
const password=z.string().min(12).max(128);
const code=z.string().trim().max(100);
export function read<T>(schema:z.ZodType<T>,value:unknown):T{
  const parsed=schema.safeParse(value);
  if(!parsed.success)throw new BadRequestException(parsed.error.issues.map(i=>i.path.join('.')+' '+i.message).join(', '));
  return parsed.data;
}
async function hash(value:string){return argon.hash(value,{type:argon.argon2id,memoryCost:32768,timeCost:3,parallelism:1});}
const inbox=Number(process.env.LOCAL_INBOX_PORT);
const neutral={message:'Check your email for the next step.',
  ...(Number.isInteger(inbox)&&inbox>0&&inbox<=65535&&/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(process.env.WEB_ORIGIN??'')?
    {localInbox:'http://localhost:'+inbox+'/'}:{})};
export async function reauth(tx:Client,id:string,value:string){
  const user=(await tx.query('SELECT * FROM accounts WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!user||!await argon.verify(user.password,value))throw new ForbiddenException('Confirm your password');
  return user;
}
async function ticket(tx:Client,id:string,purpose:'verify'|'reset'){
  const {seed,hash}=issue(purpose);
  await tx.query(`INSERT INTO account_tickets(account,purpose,digest,expires,mail_seed,mail_due)
    VALUES($1,$2,$3,now()+interval '30 minutes',$4,now())
    ON CONFLICT(account,purpose) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,
      mail_seed=excluded.mail_seed,mail_due=now(),mail_attempts=0,mail_accepted=NULL`,[id,purpose,hash,seed]);
}
async function redeem(tx:Client,purpose:string,raw:string){
  const row=await tx.query('DELETE FROM account_tickets WHERE digest=$1 AND purpose=$2 AND expires>now() RETURNING account',[digest(raw),purpose]);
  if(!row.rowCount)throw new BadRequestException('Link expired or already used');
  return row.rows[0].account;
}
@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly store:IdentityStore,private readonly delivery:Delivery){}
  @Get('enrollment')
  enrollment(){return {inviteOnly:process.env.SOLARCAD_INVITE_ONLY==='1'};}
  @Post('register')
  @Throttle({default:{limit:30,ttl:60000}})
  async register(@Body() body:unknown){
    const data=read(z.object({email,password,name,organization:name,kind:z.enum(['Individual','Company']),invite:z.string().max(100).optional()}),body);
    const restricted=this.enrollment().inviteOnly;
    if(restricted&&!data.invite)throw new ForbiddenException('Open your invitation to join the private beta.');
    const pass=await hash(data.password);
    await this.store.tx(async tx=>{
      // Keep the invitation for the separate, verified membership acceptance.
      if(restricted)await checkInvitation(tx,data.email,data.invite!);
      const result=await tx.query('INSERT INTO accounts(email,name,password) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id',[data.email,data.name,pass]);
      if(!result.rowCount)return;
      const id=result.rows[0].id;
      await createOrganization(tx,id,data.organization,data.kind);
      return ticket(tx,id,'verify');
    });
    this.delivery.wake();
    return neutral;
  }
  @Post('request-link')
  @Throttle({default:{limit:10,ttl:60000}})
  async request(@Body() body:unknown){
    const data=read(z.object({email,purpose:z.enum(['verify','reset'])}),body);
    await this.store.tx(async tx=>{
      const result=await tx.query('SELECT id FROM accounts WHERE email=$1 AND verified=$2 AND NOT disabled',[data.email,data.purpose==='reset']);
      if(result.rowCount)return ticket(tx,result.rows[0].id,data.purpose);
    });
    this.delivery.wake();
    return neutral;
  }
  @Post('verify')
  async verify(@Body() body:unknown){
    const input=read(z.object({code}),body);
    await this.store.tx(async tx=>{
      const id=await redeem(tx,'verify',input.code);
      await tx.query('UPDATE accounts SET verified=true WHERE id=$1',[id]);
    });
    return {message:'Email verified. Sign in to continue.'};
  }
  @Post('reset')
  async reset(@Body() body:unknown){
    const input=read(z.object({code,password}),body);
    await this.store.tx(async tx=>{
      const id=await redeem(tx,'reset',input.code);
      await tx.query('UPDATE accounts SET password=$1,pending=NULL WHERE id=$2',[await hash(input.password),id]);
      await tx.query('DELETE FROM device_sessions WHERE account=$1',[id]);
      await tx.query('DELETE FROM workspace_keys WHERE account=$1',[id]);
    });
    return {message:'Password updated. Sign in again.'};
  }
  @Post('login')
  @Throttle({default:{limit:45,ttl:60000}})
  async login(@Body() body:unknown,@Headers('user-agent') device:string,@Res({passthrough:true}) res:Response){
    const input=read(z.object({email,password:z.string().max(128),code:code.optional()}),body);
    const result=await this.store.tx(async tx=>{
      const user=(await tx.query('SELECT * FROM accounts WHERE email=$1 FOR UPDATE',[input.email])).rows[0];
      if(!user||!await argon.verify(user.password,input.password))throw new UnauthorizedException('Incorrect email or password');
      if(user.disabled)throw new ForbiddenException('Account suspended. Contact the platform operator.');
      if(!user.verified)throw new ForbiddenException('Verify your email first');
      if(user.mfa){
        if(!input.code)throw new UnauthorizedException('Enter your authenticator or recovery code');
        if(user.recovery===digest(input.code)){
          await tx.query('UPDATE accounts SET recovery=NULL,mfa=NULL,pending=NULL WHERE id=$1',[user.id]);
          await tx.query('DELETE FROM workspace_keys WHERE account=$1',[user.id]);
          await tx.query('DELETE FROM device_sessions WHERE account=$1',[user.id]);
        }
        else if(totp(user.email,user.mfa).validate({token:input.code,window:1})===null)throw new UnauthorizedException('Invalid authenticator code');
      }
      const recovered=!!user.mfa&&!!input.code&&user.recovery===digest(input.code);
      return {recovered,...await session(tx,user.id,device??'Browser')};
    });
    cookies(res,result.sid,result.refresh);
    return {ok:true,recovered:result.recovered};
  }
  @Post('refresh')
  async refresh(@Req() req:Request,@Res({passthrough:true}) res:Response){
    const next=token();
    const id=await this.store.tx(async tx=>{
      const result=await tx.query('UPDATE device_sessions SET digest=$1 WHERE digest=$2 AND expires>now() RETURNING id',
        [digest(next),digest(req.cookies.sc_refresh??'')]);
      if(!result.rowCount)throw new UnauthorizedException();
      return result.rows[0].id;
    });
    cookies(res,id,next);
    return {ok:true};
  }
  @Post('logout')
  async logout(@Req() req:Request,@Res({passthrough:true}) res:Response){
    await this.store.tx(tx=>tx.query('DELETE FROM device_sessions WHERE digest=$1',[digest(req.cookies.sc_refresh??'')]));
    res.clearCookie('sc_refresh',{path:'/api/v1/auth'});res.clearCookie('sc_access',{path:'/api/v1'});
    return {ok:true};
  }
  @Get('me') @UseGuards(SessionGuard)
  me(@Current() p:Principal){
    return this.store.tx(async tx=>{
      const {rows}=await tx.query(grants+' ORDER BY o.name,w.name',[p.id]);
      const user=await tx.query('SELECT mfa IS NOT NULL enabled FROM accounts WHERE id=$1',[p.id]);
      return {name:p.name,email:p.email,id:p.id,mfa:user.rows[0].enabled,active:p.workspace,org:p.org,workspaces:rows};
    });
  }
  @Get('devices') @UseGuards(SessionGuard)
  devices(@Current() p:Principal){
    return this.store.tx(async tx=>(await tx.query('SELECT id,device,created,id=$2 AS current FROM device_sessions WHERE account=$1 AND expires>now() ORDER BY created DESC',[p.id,p.sid])).rows);
  }
  @Post('revoke') @UseGuards(SessionGuard)
  async revoke(@Current() p:Principal,@Body() body:unknown){
    const {id}=read(z.object({id:z.uuid()}),body);
    await this.store.tx(tx=>tx.query('DELETE FROM device_sessions WHERE id=$1 AND account=$2',[id,p.id]));
    return {ok:true};
  }
  @Post('mfa') @UseGuards(SessionGuard)
  mfa(@Current() p:Principal,@Body() body:unknown){
    const input=read(z.object({action:z.enum(['begin','enable','disable']),password,code:code.optional()}),body);
    return this.store.tx(async tx=>{
      const user=await reauth(tx,p.id,input.password);
      if(input.action==='begin'&&!user.mfa){
        const seed=totp(p.email).secret.base32;
        await tx.query('UPDATE accounts SET pending=$1 WHERE id=$2',[seal(seed),p.id]);
        return {seed};
      }
      const enable=input.action==='enable';
      const encrypted=enable?user.pending:user.mfa;
      if(!encrypted||!input.code||totp(p.email,encrypted).validate({token:input.code,window:1})===null)
        throw new ForbiddenException('Confirm with an authenticator code');
      const recovery=enable?token().slice(0,24):undefined;
      await tx.query('UPDATE accounts SET mfa=$1,recovery=$2,pending=NULL WHERE id=$3',[enable?encrypted:null,recovery?digest(recovery):null,p.id]);
      await tx.query('DELETE FROM device_sessions WHERE account=$1 AND id<>$2',[p.id,p.sid]);
      return {enabled:enable,recovery};
    });
  }
}
