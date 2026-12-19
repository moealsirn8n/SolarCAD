import {randomUUID} from 'node:crypto';
import {test,expect,mail} from './authenticated';
import {mailCode} from '../integration/identity.mjs';

test('role summary, custom review access, cancellation and member removal',async({page,request})=>{
  const email=randomUUID()+'@example.test',password=randomUUID(),auth='/api/v1/auth/';
  const post=async(action:string,data:object)=>{
    let result=await request.post(auth+action,{data});
    if(result.status()===429&&action==='register'){
      const delay=(Number(result.headers()['retry-after']||60)+1)*1000;
      test.setTimeout(test.info().timeout+delay+3000);
      await new Promise(resolve=>setTimeout(resolve,delay));
      result=await request.post(auth+action,{data});
    }
    expect(result.status(),await result.text()).toBe(201);
  };
  await post('register',{name:'Review member',email,password,organization:'Second fixture',kind:'Individual'});
  await post('verify',{code:await mailCode(mail,email,'verify')});
  await post('login',{email,password});
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.goto('/team');
  await page.getByText(/Workspace permissions ·/).click();
  await page.getByLabel('Role name').fill('Approver');
  await page.getByRole('combobox',{name:'Review and approve designs'}).selectOption('yes');
  await button('Create role').click();
  await expect(page.getByRole('row').filter({hasText:'Approver'})).toContainText('Yes');
  await page.getByLabel('Email',{exact:true}).fill(email);
  await page.getByRole('combobox',{name:'Workspace role',exact:true}).selectOption({label:'Viewer'});
  await button('Send invitation').click();
  await expect(page.getByText(/Pending · Viewer/)).toBeVisible();
  const first=await mailCode(mail,email,'invite');
  await button('Resend invitation').click();
  await expect(page.getByText('Accepted by mail server')).toBeVisible({timeout:10000});
  const second=await mailCode(mail,email,'invite',[first]);
  const replaced=await request.post('/api/v1/team/accept',{data:{code:first}});
  expect(replaced.status()).toBe(403);
  const accepted=await request.post('/api/v1/team/accept',{data:{code:second}});
  expect(accepted.status()).toBe(201);
  await button('Refresh team').click();
  const role=page.getByRole('combobox',{name:'Role for '+email});
  await role.selectOption({label:'Approver'});
  const modal=page.getByRole('dialog',{name:'Change workspace role'});
  await expect(modal).toContainText('Granted');
  await button('Cancel').click();
  await expect(role.locator(':checked')).toHaveText('Viewer');
  await role.selectOption({label:'Approver'});
  await button('Confirm role change').click();
  await expect(role.locator(':checked')).toHaveText('Approver');
  const me=await (await request.get(auth+'me')).json();
  expect(me.workspaces.find((w:{workspace:string})=>w.workspace===me.active)).toMatchObject({write:false,review:true,manage:false});
  await page.setViewportSize({width:390,height:844});
  await button('Remove').click();
  await expect(page.getByRole('dialog')).toContainText('Remove workspace access');
  await button('Confirm removal').click();
  await expect(role).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
