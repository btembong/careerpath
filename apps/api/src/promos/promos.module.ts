import { Module } from '@nestjs/common';
import { PromosAdminController, PromosController, PromosPublicController } from './promos.controller';
import { PromosService } from './promos.service';

@Module({
  controllers: [PromosPublicController, PromosController, PromosAdminController],
  providers: [PromosService],
})
export class PromosModule {}
