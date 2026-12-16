import {ArgumentsHost,BadRequestException,Catch,ExceptionFilter,HttpException,ValidationPipe} from '@nestjs/common';
import {ApiProperty,ApiPropertyOptional} from '@nestjs/swagger';
import {IsString,MaxLength,IsBoolean,IsInt,IsObject,IsOptional,IsUUID,Max,Min} from 'class-validator';
import {Type} from 'class-transformer';
import {randomUUID} from 'node:crypto';

export class SaveDto {
  @ApiProperty({minimum:0}) @IsInt() @Min(0) @Max(2147483646) version!:number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() revision?:boolean;
  @ApiProperty({type:'object',additionalProperties:true}) @IsObject() drawing!:Record<string,unknown>;
}
export class PageDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) search?:string;
  @ApiPropertyOptional({type:Number,default:20,maximum:100,minimum:1})
  @IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(100) limit=20;
  @ApiPropertyOptional({format:'uuid'}) @IsOptional() @IsUUID() after?:string;
}
export class SummaryDto {
  @ApiProperty() id!:string;
  @ApiProperty() name!:string;
  @ApiProperty() version!:number;
  @ApiProperty() updated!:string;
}
export class ListDto {
  @ApiProperty({type:[SummaryDto]}) data!:SummaryDto[];
  @ApiProperty({type:String,nullable:true}) next!:string|null;
}
export class WorkspaceDto {
  @ApiProperty() organization!:string;
  @ApiProperty() workspace!:string;
}
export function requestId(req:{headers:Record<string,string>},res:{setHeader:(key:string,value:string)=>void},next:()=>void){
  const raw=req.headers['x-request-id'];
  const id=typeof raw==='string'&&/^[a-zA-Z0-9._-]{1,80}$/.test(raw)?raw:randomUUID();
  req.headers['x-request-id']=id;
  res.setHeader('x-request-id',id);
  next();
}
export const validation=new ValidationPipe({transform:true,whitelist:true,forbidNonWhitelisted:true,
  exceptionFactory:errors=>new BadRequestException({message:'Invalid request',fields:errors.map(e=>({
    path:e.property,message:Object.values(e.constraints??{})[0]??'Invalid value'
  }))})});
@Catch()
export class Errors implements ExceptionFilter {
  catch(error:unknown,host:ArgumentsHost){
    const http=host.switchToHttp();
    const id=http.getRequest().headers['x-request-id'];
    const dbError=(error as {cause?:{code?:string}})?.cause??error;
    if(dbError instanceof Error&&'code' in dbError){
      if(dbError.code==='P4209')error=new HttpException('Plan limit reached for '+dbError.message+'. Check Billing for usage and available plans.',409);
      if(dbError.code==='P4210')error=new HttpException('This feature is unavailable for your organization. Check Billing for '+dbError.message+'.',403);
    }
    const kind=(error as {type?:string})?.type;
    const status=error instanceof HttpException?error.getStatus():kind==='entity.too.large'?413:kind==='encoding.unsupported'?415:kind==='entity.parse.failed'?400:500;
    const body=error instanceof HttpException?error.getResponse():null;
    const detail=typeof body==='object'&&body!==null?body as {message?:string;fields?:unknown[]}:undefined;
    const message=status>=500?'Service unavailable':detail?.message??(status===413?'Request too large':'Invalid request');
    http.getResponse().status(status).json({error:{status,message,fields:detail?.fields??[],requestId:id}});
  }
}

export class DrawingDto {
  @ApiPropertyOptional() archived?:boolean;
  @ApiProperty() id!:string;
  @ApiProperty() version!:number;
  @ApiProperty({type:'object',additionalProperties:true}) drawing!:Record<string,unknown>;
}
export class RevisionDto {
  @ApiProperty() version!:number;
  @ApiProperty() created!:string;
}
export class SnapshotDto extends RevisionDto {
  @ApiProperty({type:'object',additionalProperties:true}) snapshot!:Record<string,unknown>;
}
export class ErrorDto {
  @ApiProperty({type:'object',properties:{
    status:{type:'integer'},message:{type:'string'},requestId:{type:'string'},
    fields:{type:'array',items:{type:'object',properties:{path:{type:'string'},message:{type:'string'}}}}
  }}) error!:object;
}
