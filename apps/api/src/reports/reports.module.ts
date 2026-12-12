// Reports module (owner request 2026-11-16): basic reports of the active location for Admins and Managers.
import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller.js';
import { DetailedReportsService } from './detailed-reports.service.js';
import { ReportsService } from './reports.service.js';

// Registers the reports service and controller.
@Module({
  controllers: [ReportsController],
  providers: [ReportsService, DetailedReportsService],
  // The AI Assistant reads the same report (owner request 2026-12-09).
  exports: [ReportsService],
})
export class ReportsModule {}
