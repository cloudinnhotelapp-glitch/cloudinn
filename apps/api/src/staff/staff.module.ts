// Staff module: attendance, staff accounts and their ID proofs, dashboard favourites, advertisements (and sending them on WhatsApp), salary, and the
// export and import of the attendance and salary reports.
import { Module } from '@nestjs/common';
import { WhatsAppModule } from '../whatsapp/whatsapp.module.js';
import { AdWhatsAppController, AdWhatsAppService } from './ads/ad-whatsapp.js';
import { AdsController, AdsService } from './ads/ads.controller.js';
import { AttendanceController } from './attendance/attendance.controller.js';
import { AttendanceService } from './attendance/attendance.service.js';
import { StaffAccountsController, StaffAccountsService } from './accounts/staff-accounts.controller.js';
import { StaffDocumentsController, StaffDocumentsService } from './accounts/staff-documents.js';
import { StaffSettingsController, StaffSettingsService } from './accounts/staff-settings.controller.js';
import { FavouritesController, FavouritesService } from './favourites/favourites.controller.js';
import { SalaryController, SalaryService } from './salary/salary.controller.js';
import { StaffTransferController } from './transfer/staff-transfer.controller.js';
import { StaffTransferService } from './transfer/staff-transfer.service.js';

// Registers the staff services and controllers.
@Module({
  imports: [WhatsAppModule],
  controllers: [AttendanceController, FavouritesController, AdWhatsAppController, AdsController, SalaryController, StaffAccountsController, StaffDocumentsController, StaffSettingsController, StaffTransferController],
  providers: [AttendanceService, FavouritesService, AdsService, AdWhatsAppService, SalaryService, StaffAccountsService, StaffDocumentsService, StaffSettingsService, StaffTransferService],
})
export class StaffModule {}
