import {Injectable} from '@nestjs/common';
import type {Scope} from '../database';
import type {PageDto,SaveDto} from '../http';
import {DrawingRepository} from './persistence/repository';
import {validateSave} from './validation';

@Injectable()
export class DrawingService {
  constructor(private readonly repository:DrawingRepository){}
  workspace(scope:Scope){
    return this.repository.workspace(scope);
  }
  list(scope:Scope,page:PageDto){
    return this.repository.list(scope,page);
  }
  load(scope:Scope,key:string){
    return this.repository.load(scope,key);
  }
  history(scope:Scope,key:string){
    return this.repository.history(scope,key);
  }
  revision(scope:Scope,key:string,version:string){
    return this.repository.revision(scope,key,version);
  }
  save(scope:Scope,key:string,raw:SaveDto){
    return this.repository.save(scope,key,validateSave(raw));
  }
}
