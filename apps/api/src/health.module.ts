import {broker,shared} from './operations/redis';
import {SkipThrottle} from '@nestjs/throttler';
import {Controller,Get,Headers,Module,ForbiddenException,ServiceUnavailableException} from '@nestjs/common';
import {ApiSecurity} from '@nestjs/swagger';
import {timingSafeEqual} from 'node:crypto';
import {Database} from './database';

@SkipThrottle()
@Controller('health')
class HealthController {
  constructor(private readonly db:Database){}
  @Get('live')
  live(){return {data:{service:'solarcad-api',status:'ok'}};}

  private authorize(token?:string){
    const expected=Buffer.from(process.env.READINESS_TOKEN??'');
    const actual=Buffer.from(token??'');
    if(!expected.length||actual.length!==expected.length||!timingSafeEqual(expected,actual))throw new ForbiddenException();
  }
  @Get('release')
  @ApiSecurity('probe')
  async release(@Headers('x-readiness-token') token?:string){
    this.authorize(token);
    return {data:await this.db.release()};
  }
  @Get('ready')
  @ApiSecurity('probe')
  async ready(@Headers('x-readiness-token') token?:string){
    this.authorize(token);
    if(broker)await shared(r=>r.ping());
    if(!await this.db.ready().catch(()=>false))throw new ServiceUnavailableException();
    return {data:{status:'ready'}};
  }
}
@Module({controllers:[HealthController]})
export class HealthModule {}
