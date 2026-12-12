// Reseller Management (owner request 2026-12-07): coupons, referrals, reseller accounts and sign-in, commissions, wallets,
// and withdrawals; plus (owner request 2026-12-11) reseller types, subscription pricing, location subscriptions, Add Location
// requests, and reseller packages. Exports the money service, which the subscriptions module calls when a payment is recorded or refunded.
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
import { LocationSubscriptionsService } from './location-subscriptions.service.js';
import { PublicSubscriptionPricingController, ResellerManagementPortalController, SuperAdminResellerManagementController } from './reseller-management.controllers.js';
import { ResellerLocationRequestsService } from './reseller-location-requests.service.js';
import { ResellerPackagesService } from './reseller-packages.service.js';
import { ResellerPortfolioService } from './reseller-portfolio.service.js';
import { SubscriptionPricingService } from './subscription-pricing.service.js';

@Module({
  controllers: [ResellerAuthController, SuperAdminResellersController, PublicResellersController, ResellerPortalController, SuperAdminResellerManagementController, PublicSubscriptionPricingController, ResellerManagementPortalController],
  providers: [ResellerAuthService, ResellerSessionGuard, ResellerCouponsService, ResellerApplicationsService, ResellerAccountsService, ResellerMoneyService, ResellerOverviewService, ResellerPricingService, SubscriptionPricingService, LocationSubscriptionsService, ResellerLocationRequestsService, ResellerPackagesService, ResellerPortfolioService],
  exports: [ResellerMoneyService, LocationSubscriptionsService, SubscriptionPricingService],
})
export class ResellersModule {}
