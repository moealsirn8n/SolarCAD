import {Global,Module} from '@nestjs/common';
import {AuthController} from './auth';
import {TeamController} from './team';
import {AccessGuard,SessionGuard} from './access';
import {Delivery} from './delivery';
import {IdentityStore} from './store';
@Global()
@Module({controllers:[AuthController,TeamController],providers:[IdentityStore,Delivery,AccessGuard,SessionGuard],
  exports:[AccessGuard,SessionGuard,IdentityStore]})
export class IdentityModule {}
