// Business management module (Super Admin console endpoints now; business-side views in later phases).
import { Module } from '@nestjs/common';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { BusinessesService } from './businesses.service.js';
import { SuperAdminBusinessesController } from './super-admin-businesses.controller.js';

// Registers the business service and its Super Admin controller.
@Module({
  imports: [ReferralsModule],
  controllers: [SuperAdminBusinessesController],
  providers: [BusinessesService],
  exports: [BusinessesService],
})
export class BusinessesModule {}
