import {Injectable,ServiceUnavailableException} from '@nestjs/common';
import {Pool,type PoolClient} from 'pg';
import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {createTransport} from 'nodemailer';
import {TOTP,Secret} from 'otpauth';

export const token=()=>randomBytes(32).toString('hex');
export const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export function secret(){
  const key=process.env.AUTH_SECRET;
  if(!key||!/^[a-f0-9]{64}$/.test(key))throw new ServiceUnavailableException();
  return Buffer.from(key,'hex');
}
export function seal(value:string){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret(),iv);
  return Buffer.concat([iv,cipher.update(value),cipher.final(),cipher.getAuthTag()]).toString('base64');
}
export function totp(email:string,encrypted?:string){
  let seed=new Secret({size:20});
  if(encrypted){
    const data=Buffer.from(encrypted,'base64');
    const cipher=createDecipheriv('aes-256-gcm',secret(),data.subarray(0,12));
    cipher.setAuthTag(data.subarray(-16));
    seed=Secret.fromBase32(Buffer.concat([cipher.update(data.subarray(12,-16)),cipher.final()]).toString());
  }
  return new TOTP({issuer:'SolarCAD',label:email,secret:seed});
}
export type Client=PoolClient;
export type Principal={id:string;email:string;name:string;sid:string;org:string;workspace:string;owner:boolean;
  write:boolean;manage:boolean;review?:boolean;key?:string};
export const grants=`SELECT w.org_id org,w.workspace_id workspace,w.name,o.name organization,p.color,p.kind,
  p.account=$1 owner, (p.account=$1 OR r.can_write) AS write,(p.account=$1 OR r.can_review OR (r.can_manage AND r.can_write)) AS review,(p.account=$1 OR r.can_manage) manage,
  CASE WHEN p.account=$1 THEN 'Owner' ELSE r.name END role
  FROM workspaces w JOIN organizations o ON o.id=w.org_id JOIN organization_profiles p ON p.org_id=o.id
  LEFT JOIN workspace_members m ON m.org_id=o.id AND m.workspace_id=w.workspace_id AND m.account=$1
  LEFT JOIN workspace_roles r ON r.org_id=m.org_id AND r.id=m.role
  WHERE (p.account=$1 OR m.account IS NOT NULL)`;

export async function grant(tx:Client,id:string,org:string,workspace:string){
  return (await tx.query(grants+' AND o.id=$2 AND w.workspace_id=$3',[id,org,workspace])).rows[0];
}
export async function audit(tx:Client,p:Pick<Principal,'id'|'org'|'workspace'>,action:string,target?:string){
  await tx.query('INSERT INTO identity_events(account,org_id,workspace_id,action,target) VALUES($1,$2,$3,$4,$5)',
    [p.id,p.org,p.workspace,action,target??null]);
}
export async function createOrganization(tx:Client,id:string,name:string,kind:string){
  const org=(await tx.query('INSERT INTO organizations(name) VALUES($1) RETURNING id',[name])).rows[0].id;
  await tx.query('INSERT INTO organization_profiles(org_id,account,kind) VALUES($1,$2,$3)',[org,id,kind]);
  await tx.query(`INSERT INTO workspace_roles(org_id,name,can_write,can_manage,can_review)
    VALUES($1,'Viewer',false,false,false),($1,'Designer',true,false,false),($1,'Manager',true,true,false),($1,'Reviewer',false,false,true)`,[org]);
  const workspace=(await tx.query("INSERT INTO workspaces(org_id,name) VALUES($1,'Design studio') RETURNING workspace_id",[org])).rows[0].workspace_id;
  await audit(tx,{id,org,workspace},'organization.created');
  return {org,workspace};
}

@Injectable()
export class IdentityStore {
  private pool=new Pool({user:'sc_identity',password:process.env.IDENTITY_PASSWORD,connectionTimeoutMillis:2500,statement_timeout:6000});
  constructor(){this.pool.on('error',()=>console.warn('Identity database connection lost'));}
  async tx<T>(fn:(tx:Client)=>Promise<T>){
    const tx=await this.pool.connect();
    try{
      await tx.query('BEGIN');
      const value=await fn(tx);
      await tx.query('COMMIT');
      return value;
    }catch(error){await tx.query('ROLLBACK');throw error;}
    finally{tx.release();}
  }
  async mail(to:string,purpose:'verify'|'reset'|'invite',code:string,expires:Date){
    const url=process.env.WEB_ORIGIN+'/account#'+purpose+'='+code;
    const title={verify:'Verify your email',reset:'Reset your password',invite:'Join a workspace'}[purpose];
    const mail=createTransport({host:process.env.SMTP_HOST,port:1025,connectionTimeout:4000,greetingTimeout:4000,socketTimeout:8000});
    try{await mail.sendMail({from:'SolarCAD <accounts@solarcad.local>',to,subject:'SolarCAD · '+title,
      text:title+' in SolarCAD. Open this one-time link in your browser.\n\n'+url+
        '\n\nExpires '+expires.toUTCString()+'. Only the newest link works.\n'+
        (purpose==='invite'?'Sign in with the invited email address. Ask the workspace manager to resend an expired invitation.':
          'If the link expires, request a new one from the sign-in page.')+
        '\n\nIf you did not request this, ignore this message. Never share the link.'});}
    catch{throw new ServiceUnavailableException('Email delivery unavailable');}
  }
  async onModuleDestroy(){await this.pool.end();}
}
