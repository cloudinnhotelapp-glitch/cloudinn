// Room maintenance (owner request 2026-11-29): issues against a room, out of service until resolved; scheduled
// maintenance with popup reminders (owner request 2026-12-11).
import { Module } from '@nestjs/common';
import { MaintenanceScheduleController } from './maintenance-schedule.controller.js';
import { MaintenanceScheduleService } from './maintenance-schedule.service.js';
import { MaintenanceController } from './maintenance.controller.js';
import { MaintenanceService } from './maintenance.service.js';

// Registers the maintenance service and controller.
@Module({
  controllers: [MaintenanceController, MaintenanceScheduleController],
  providers: [MaintenanceService, MaintenanceScheduleService],
})
export class MaintenanceModule {}
