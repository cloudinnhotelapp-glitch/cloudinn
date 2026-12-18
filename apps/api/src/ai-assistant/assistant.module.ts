// The AI Assistant (owner request 2026-12-12): chat with tools over the normal CloudMyHotel services, so it never has its own
// booking or billing logic. The Super Admin sets the Gemini key and models (AssistantSettingsService).
import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { DashboardModule } from '../dashboard/dashboard.module.js';
import { GuestsModule } from '../guests/guests.module.js';
import { HousekeepingModule } from '../housekeeping/housekeeping.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { ReservationsModule } from '../reservations/reservations.module.js';
import { RoomsModule } from '../rooms/rooms.module.js';
import { StaysModule } from '../stays/stays.module.js';
import { AssistantSettingsService } from './assistant-settings.service.js';
import { AssistantToolsService } from './assistant-tools.service.js';
import { AssistantController } from './assistant.controller.js';
import { AssistantService } from './assistant.service.js';
import { GeminiClient } from './gemini.client.js';
import { SuperAdminAssistantController } from './super-admin-assistant.controller.js';

@Module({
  imports: [AuditLogsModule, BillingModule, DashboardModule, GuestsModule, HousekeepingModule, ReportsModule, ReservationsModule, RoomsModule, StaysModule],
  controllers: [AssistantController, SuperAdminAssistantController],
  providers: [AssistantSettingsService, GeminiClient, AssistantToolsService, AssistantService],
})
export class AssistantModule {}
