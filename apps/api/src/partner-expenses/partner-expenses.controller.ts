// Partner expenses (owner request 2026-12-09 "Partner-wise expense management in Super Admin"): Super Admin only.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { PartnerExpenseList, PartnerExpenseRow, PartnerSummary } from '@hms/shared';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { PartnerExpenseDto, PartnerExpenseListQueryDto, PartnerPeriodQueryDto } from './partner-expenses.dto.js';
import { PartnerExpensesService } from './partner-expenses.service.js';

@ApiTags('super admin partner expenses')
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/partner-expenses')
export class PartnerExpensesController {
  constructor(private readonly expenses: PartnerExpensesService) {}

  @Get()
  @ApiOperation({ summary: 'Expenses (filter by period, partner, search), with the totals of all matching expenses' })
  list(@Query() query: PartnerExpenseListQueryDto): Promise<PartnerExpenseList> {
    return this.expenses.list(query);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Per partner for a period: expenses paid, subscription payments received, and the balance' })
  summary(@Query() query: PartnerPeriodQueryDto): Promise<PartnerSummary> {
    return this.expenses.summary(query);
  }

  @Get('partners')
  @ApiOperation({ summary: 'Every partner name in use (expenses, payments received, subscriptions added)' })
  partners(): Promise<string[]> {
    return this.expenses.partnerNames();
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Record an expense' })
  create(@Body() body: PartnerExpenseDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<PartnerExpenseRow> {
    return this.expenses.create(body, superAdminActor(auth, getClientMeta(req)));
  }

  @Put(':expenseId')
  @ApiOperation({ summary: 'Change an expense' })
  update(@Param('expenseId', ParseUUIDPipe) expenseId: string, @Body() body: PartnerExpenseDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<PartnerExpenseRow> {
    return this.expenses.update(expenseId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete(':expenseId')
  @ApiOperation({ summary: 'Delete an expense (kept in the audit trail)' })
  remove(@Param('expenseId', ParseUUIDPipe) expenseId: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<{ deleted: true }> {
    return this.expenses.remove(expenseId, superAdminActor(auth, getClientMeta(req)));
  }
}
