// Reseller Management (owner request 2026-12-07): coupons, referrals, reseller accounts and sign-in, commissions, wallets,
// and withdrawals. Exports the money service, which the subscriptions module calls when a payment is recorded or refunded.
import { Module } from '@nestjs/common';
import { ResellerAuthController } from './auth/reseller-auth.controller.js';
import { ResellerAuthService } from './auth/reseller-auth.service.js';
import { ResellerSessionGuard } from './auth/reseller-session.guard.js';
import { ResellerAccountsService } from './reseller-accounts.service.js';
import { ResellerApplicationsService } from './reseller-applications.service.js';
import { ResellerCouponsService } from './reseller-coupons.service.js';
import { ResellerMoneyService } from './reseller-money.service.js';
import { ResellerOverviewService } from './reseller-overview.service.js';
import { ResellerPricingService } from './reseller-pricing.service.js';
import { PublicResellersController, ResellerPortalController, SuperAdminResellersController } from './resellers.controllers.js';

@Module({
  controllers: [ResellerAuthController, SuperAdminResellersController, PublicResellersController, ResellerPortalController],
  providers: [ResellerAuthService, ResellerSessionGuard, ResellerCouponsService, ResellerApplicationsService, ResellerAccountsService, ResellerMoneyService, ResellerOverviewService, ResellerPricingService],
  exports: [ResellerMoneyService],
})
export class ResellersModule {}
