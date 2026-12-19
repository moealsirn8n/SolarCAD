import {PilotController} from './pilot/controller';
import {apiVersion} from './operations/release';
import {rateStorage} from './operations/redis';
import {observe} from './operations/telemetry';
import {PlatformModule} from './platform/controllers';
import {IdentityModule} from './identity/module';
import {ThrottlerGuard,ThrottlerModule} from '@nestjs/throttler';
import {APP_GUARD} from '@nestjs/core';
import cookieParser from 'cookie-parser';
import type {Request,Response,NextFunction} from 'express';
import {z} from 'zod';
import {DocumentBuilder,SwaggerModule} from '@nestjs/swagger';
import {DatabaseModule} from './database';
import {requestId,Errors,validation} from './http';
import {writeFile} from 'node:fs/promises';
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { HealthModule } from './health.module';

import {drawing,settings} from './drawings/validation';
import { DrawingModule } from './drawings/module';

@Module({ controllers:[PilotController],imports: [ThrottlerModule.forRoot({storage:rateStorage,throttlers:[{ttl:60000,limit:1500}]}),DatabaseModule, IdentityModule, PlatformModule, HealthModule, DrawingModule],providers:[{provide:APP_GUARD,useClass:ThrottlerGuard}] })
class AppModule {}

async function start() {
  const port = Number(process.env.API_PORT ?? 4181);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid API_PORT');
  const app = await NestFactory.create<NestExpressApplication>(AppModule,{rawBody:true});
  app.disable('x-powered-by');
  if(process.env.TRUSTED_PROXY)app.set('trust proxy',process.env.TRUSTED_PROXY);
  app.use(requestId);
  app.use(observe);
  app.use(cookieParser());
  app.use((req:Request,res:Response,next:NextFunction)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    if(!['GET','HEAD','OPTIONS'].includes(req.method)&&(!req.is('application/json')||req.headers['sec-fetch-site']==='cross-site'||(req.cookies.sc_access||req.cookies.sc_refresh)&&req.headers['sec-fetch-site']==='same-site'&&!!req.headers.origin&&req.headers.origin!==process.env.WEB_ORIGIN)){
      res.status(403).json({error:{status:403,message:'Same-site JSON required',requestId:req.headers['x-request-id']}});
      return;
    }
    next();
  });
  app.useGlobalFilters(new Errors());
  app.useGlobalPipes(validation);
  // The equipment forms submit one bounded PDF and one thumbnail with the revision.
  app.useBodyParser('json',{limit:'16mb',inflate:false,type:request=>{
    const req=request as Request;
    return !!req.is('application/json')&&!!(req.cookies.sc_access||req.headers.authorization)&&
      (req.method==='POST'&&req.path==='/api/v1/platform/manage'||req.method==='PUT'&&/^\/api\/v1\/catalog\/[a-f0-9-]{36}$/i.test(req.path));
  }});
  app.useBodyParser('json', { limit:'4mb',inflate:false });
  app.setGlobalPrefix('api/v1');
  const config=new DocumentBuilder().setTitle('SolarCAD workspace API').setVersion(apiVersion)
    .addCookieAuth('sc_access').addBearerAuth().addApiKey({type:'apiKey',in:'header',name:'x-readiness-token'},'probe').build();
  const document=SwaggerModule.createDocument(app,config);
  const schemas=document.components!.schemas!;
  const {$schema,...shape}=z.toJSONSchema(drawing,{target:'openapi-3.0',io:'input'});
  const {$schema:ignored,...options}=z.toJSONSchema(settings,{target:'openapi-3.0',io:'input'});
  schemas.LayoutOptions=options as typeof schemas[string];
  schemas.Drawing=shape as typeof schemas[string];
  for(const [model,key] of [['SaveDto','drawing'],['DrawingDto','drawing'],['SnapshotDto','snapshot']]){
    const schema=schemas[model];
    if('properties' in schema&&schema.properties)schema.properties[key]={$ref:'#/components/schemas/Drawing'};
  }
  for(const path of Object.values(document.paths)){
    for(const operation of [path.get,path.put]){
      for(const param of operation?.parameters??[]){
        if('name' in param&&param.name==='x-request-id')param.required=false;
      }
    }
  }
  if(process.argv.includes('--openapi')){
    await writeFile('apps/api/openapi.json',JSON.stringify(document,null,2)+'\n');
    await app.close();
    return;
  }
  SwaggerModule.setup('api/v1/docs',app,document,{jsonDocumentUrl:'api/v1/openapi.json'});
  app.enableShutdownHooks();
  await app.listen(port, process.env.API_HOST ?? '127.0.0.1');
}

start().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
