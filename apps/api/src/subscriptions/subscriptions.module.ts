// Business subscriptions (owner request 2026-12-04): the Super Admin screens, and the business's own read-only history. The access check that every business request
// passes (SubscriptionAccessService) is provided by the global AuthModule, next to the session guard that uses it.
// Recording or refunding a payment also creates or reverses the reseller commission (ResellersModule, 2026-12-07).
import { Module } from '@nestjs/common';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { ResellersModule } from '../resellers/resellers.module.js';
import { BusinessSubscriptionController } from './business-subscription.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { SuperAdminSubscriptionsController } from './super-admin-subscriptions.controller.js';

// Registers the Super Admin subscription controller and service.
@Module({
  imports: [ResellersModule, ReferralsModule],
  controllers: [SuperAdminSubscriptionsController, BusinessSubscriptionController],
  providers: [SubscriptionsService],
})
export class SubscriptionsModule {}
