import {EstimatesController} from '../projects/estimates';
import {MediaController} from '../projects/media';
import {Module} from '@nestjs/common';
import {DrawingController} from './controllers/drawings';
import {ExportController} from '../exports/controller';
import {ReviewQueueController} from './controllers/review-queue';
import {ReviewsController,PresentationController} from './controllers/reviews';
import {ProjectsController} from '../projects/controller';
import {SimulationController} from './controllers/simulations';
import {LayoutController} from './controllers/layout';
import {DrawingService} from './service';
import {DrawingRepository} from './persistence/repository';

@Module({ controllers:[ReviewQueueController,EstimatesController,ExportController,DrawingController,ReviewsController,PresentationController,ProjectsController,MediaController,LayoutController,SimulationController],providers:[DrawingService,DrawingRepository] })
export class DrawingModule {}
