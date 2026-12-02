import { Module } from '@nestjs/common';
import { DailyModule } from '../live/daily/daily.module';
import { LiveModule } from '../live/live.module';
import { EventsAdminController, EventsController, EventsPublicController } from './events.controller';
import { EventsService } from './events.service';

@Module({
  imports: [DailyModule, LiveModule],
  controllers: [EventsPublicController, EventsController, EventsAdminController],
  providers: [EventsService],
})
export class EventsModule {}
