// Room maintenance (owner request 2026-11-29): issues against a room, out of service until resolved.
import { Module } from '@nestjs/common';
import { MaintenanceController } from './maintenance.controller.js';
import { MaintenanceService } from './maintenance.service.js';

// Registers the maintenance service and controller.
@Module({
  controllers: [MaintenanceController],
  providers: [MaintenanceService],
})
export class MaintenanceModule {}
