// Authentication module: session settings shared by both login types, plus business-user login and its guard.
import { Global, Module } from '@nestjs/common';
import { BusinessAuthController } from './business-auth.controller.js';
import { BusinessAuthService } from './business-auth.service.js';
import { BusinessSessionGuard } from './business-session.guard.js';
import { StaffAuthController } from './staff-auth.controller.js';
import { SessionSettingsService } from './session/session-settings.service.js';
import { SubscriptionAccessService } from '../subscriptions/subscription-access.service.js';

// Global so any later feature module can protect its routes with BusinessSessionGuard.
@Global()
@Module({
  controllers: [BusinessAuthController, StaffAuthController],
  providers: [SessionSettingsService, BusinessAuthService, BusinessSessionGuard, SubscriptionAccessService],
  exports: [SessionSettingsService, BusinessAuthService, BusinessSessionGuard, SubscriptionAccessService],
})
export class AuthModule {}
