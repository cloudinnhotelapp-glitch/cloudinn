// Payouts module (owner request 2026-11-27): a location's payouts (expenses), expense types, and payees, for Admins.
import { Module } from '@nestjs/common';
import { PayoutsController } from './payouts.controller.js';
import { PayoutsService } from './payouts.service.js';

// Registers the payout service and controller.
@Module({
  controllers: [PayoutsController],
  providers: [PayoutsService],
})
export class PayoutsModule {}
