// Sales leads (owner request 2026-12-08): the public Contact us form of the landing page (/home), rate limited per IP like
// the login endpoints, and the Super Admin's lead list and follow-up.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import type { Paginated, SalesLeadRow } from '@hms/shared';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { SalesLeadListQueryDto, SubmitSalesLeadDto, UpdateSalesLeadDto } from './sales-leads.dto.js';
import { SalesLeadsService } from './sales-leads.service.js';

@ApiTags('public sales leads')
@UseGuards(ThrottlerGuard)
@Controller('public')
export class PublicSalesLeadsController {
  constructor(private readonly leads: SalesLeadsService) {}

  @Post('sales-leads')
  @HttpCode(201)
  @ApiOperation({ summary: 'Contact us from the landing page (saved for the Super Admin to follow up)' })
  submit(@Body() body: SubmitSalesLeadDto, @Req() req: Request): Promise<{ received: true }> {
    return this.leads.submit(body, getClientMeta(req));
  }
}

@ApiTags('super admin sales leads')
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/sales-leads')
export class SuperAdminSalesLeadsController {
  constructor(private readonly leads: SalesLeadsService) {}

  @Get()
  @ApiOperation({ summary: 'Leads from the landing page (filter by status, search)' })
  list(@Query() query: SalesLeadListQueryDto): Promise<Paginated<SalesLeadRow>> {
    return this.leads.list(query);
  }

  @Patch(':leadId')
  @ApiOperation({ summary: "Change a lead's status or the internal notes" })
  update(@Param('leadId', ParseUUIDPipe) leadId: string, @Body() body: UpdateSalesLeadDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<SalesLeadRow> {
    return this.leads.update(leadId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete(':leadId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a lead (a business created from it, its demo, and its referral stay)' })
  remove(@Param('leadId', ParseUUIDPipe) leadId: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    return this.leads.remove(leadId, superAdminActor(auth, getClientMeta(req)));
  }
}
