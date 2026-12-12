// Sales leads (owner request 2026-12-08): the landing page's Contact us form and the Super Admin's Leads page.
import { Module } from '@nestjs/common';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { PublicSalesLeadsController, SuperAdminSalesLeadsController } from './sales-leads.controllers.js';
import { SalesLeadsService } from './sales-leads.service.js';

@Module({
  imports: [ReferralsModule],
  controllers: [PublicSalesLeadsController, SuperAdminSalesLeadsController],
  providers: [SalesLeadsService],
})
export class SalesLeadsModule {}
