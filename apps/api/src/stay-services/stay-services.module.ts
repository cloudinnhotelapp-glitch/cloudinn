// Food & Services module (owner request 2026-11-20): restaurant bills, food orders, and services added to a stay.
import { Module } from '@nestjs/common';
import { StayServicesController } from './stay-services.controller.js';
import { StayServicesService } from './stay-services.service.js';

// Registers the Food & Services service and controller.
@Module({
  controllers: [StayServicesController],
  providers: [StayServicesService],
})
export class StayServicesModule {}
