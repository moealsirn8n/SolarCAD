import {test as base,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {mailCode} from '../integration/identity.mjs';
export type {Page} from '@playwright/test';
export {expect};
export const mail=process.env.SOLARCAD_MAIL_URL||'http://127.0.0.1:'+(process.env.MAIL_PORT||4182);
export const test=base.extend<{signedIn:void; ribbon:'default'|'compact'|'full'}>({
  ribbon:['compact',{option:true}],
  signedIn:[async({context,ribbon},use)=>{
    if(ribbon!=='default')await context.addInitScript(choice=>{
      if(!localStorage.getItem('sc.cad.ribbon'))localStorage.setItem('sc.cad.ribbon',choice);
    },ribbon);
    const email=randomUUID()+'@example.test',password=randomUUID();
    const send=async(path:string,data:object)=>{
      let result=await context.request.post('/api/v1/auth/'+path,{data});
      // A full acceptance run can register more than 30 isolated accounts in one minute.
      if(path==='register'&&result.status()===429){
        const delay=(Number(result.headers()['retry-after']||60)+1)*1000;
        base.setTimeout(base.info().timeout+delay+3000);
        await new Promise(resolve=>setTimeout(resolve,delay));
        result=await context.request.post('/api/v1/auth/'+path,{data});
      }
      expect(result.status()).toBe(201);
    };
    await send('register',{email,password,name:'Browser test',organization:'Browser fixture',kind:'Individual'});
    await send('verify',{code:await mailCode(mail,email,'verify')});
    await send('login',{email,password});
    await use();
  },{auto:true}]
});
