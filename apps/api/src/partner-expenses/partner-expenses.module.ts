// Partner expenses (owner request 2026-12-09): the Super Admin's Partner Expenses page.
import { Module } from '@nestjs/common';
import { PartnerExpensesController } from './partner-expenses.controller.js';
import { PartnerExpensesService } from './partner-expenses.service.js';

@Module({
  controllers: [PartnerExpensesController],
  providers: [PartnerExpensesService],
})
export class PartnerExpensesModule {}
