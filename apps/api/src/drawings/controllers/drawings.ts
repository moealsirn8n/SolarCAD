import {validateSave} from '../validation';
import {electricalReport} from '../engineering';
import {UseGuards} from '@nestjs/common';
import {AccessGuard,WorkspaceScope} from '../../identity/access';
import type {Scope} from '../../database';
import {DrawingService} from '../service';
import { BadRequestException, Body, Controller, Get, Headers, Query, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import {SaveDto,PageDto,ListDto,WorkspaceDto,DrawingDto,RevisionDto,SnapshotDto,ErrorDto} from '../../http';
import {ApiCookieAuth,ApiBearerAuth,ApiOkResponse,ApiTags,ApiBadRequestResponse,ApiConflictResponse,ApiNotFoundResponse} from '@nestjs/swagger';

@ApiTags('Workspace')
@ApiBadRequestResponse({type:ErrorDto})
@ApiNotFoundResponse({type:ErrorDto})
@ApiCookieAuth()
@ApiBearerAuth()
@UseGuards(AccessGuard)
@Controller()
export class DrawingController {
  constructor(private readonly service:DrawingService){}

  @Get('workspace')
  @ApiOkResponse({type:WorkspaceDto})
  async workspace(@WorkspaceScope() scope:Scope){
    return this.service.workspace(scope);
  }

  @Get('drawings')
  @ApiOkResponse({type:ListDto})
  async list(@WorkspaceScope() scope:Scope,@Query() page:PageDto){
    return this.service.list(scope,page);
  }

  @Get('drawings/:id')
  @ApiOkResponse({type:DrawingDto})
  async load(@WorkspaceScope() scope:Scope,@Param('id', ParseUUIDPipe) key:string) {
    return this.service.load(scope,key);
  }

  @Get('drawings/:id/engineering')
  @ApiOkResponse({description:'SC-E1 electrical screening of the saved drawing, including version, assumptions, findings, routes, BOM and review status.'})
  async engineering(@WorkspaceScope() scope:Scope,@Param('id',ParseUUIDPipe) key:string) {
    const saved=await this.service.load(scope,key);
    return {id:key,version:saved.version,...electricalReport(validateSave(saved).drawing)};
  }

  @Get('drawings/:id/sheets')
  @ApiOkResponse({type:[RevisionDto]})
  async history(@WorkspaceScope() scope:Scope,@Param('id',ParseUUIDPipe) key:string) {
    return this.service.history(scope,key);
  }

  @Get('drawings/:id/sheets/:version')
  @ApiOkResponse({type:SnapshotDto})
  async revision(@WorkspaceScope() scope:Scope,@Param('id',ParseUUIDPipe) key:string,@Param('version') version:string) {
    if(!/^[1-9][0-9]{0,8}$/.test(version))throw new BadRequestException();
    return this.service.revision(scope,key,version);
  }

  @Put('drawings/:id')
  @ApiConflictResponse({type:ErrorDto})
  @ApiOkResponse({type:DrawingDto})
  async save(@WorkspaceScope() scope:Scope,@Param('id', ParseUUIDPipe) key:string,@Body() raw:SaveDto) {
    return this.service.save(scope,key,raw);
  }
}
