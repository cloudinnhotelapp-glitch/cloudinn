// Business Referral & Cashback Program (owner request 2026-12-12). ReferralProgramService is exported for the modules that
// record payments and refunds (subscriptions), create businesses, keep enquiries (sales leads), and make invoices.
import { Module } from '@nestjs/common';
import { ReferralExpiryService } from './referral-expiry.service.js';
import { ReferralProgramService } from './referral-program.service.js';
import { BusinessReferralsController, PublicReferralsController, SuperAdminReferralsController } from './referrals.controllers.js';

@Module({
  controllers: [PublicReferralsController, BusinessReferralsController, SuperAdminReferralsController],
  providers: [ReferralProgramService, ReferralExpiryService],
  exports: [ReferralProgramService],
})
export class ReferralsModule {}
