// Business Referral & Cashback Program endpoints (owner request 2026-12-12):
// - public: what a referral link shows on the landing page (rate limited);
// - business: the signed-in Admin's own Refer & Earn page (permission referrals.view, a feature hidden until the Super
//   Admin allows it); the business comes from the session only, so a business can never read another's wallet;
// - Super Admin: the program settings, every referral, cashback approval, wallets, and manual adjustments.
import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  SESSION_COOKIES,
  type BusinessReferralBadge,
  type OwnReferralDashboard,
  type Paginated,
  type PublicReferralInfo,
  type ReferralProgramSettings,
  type ReferralRecordRow,
  type ReferralRecordSummary,
  type ReferralWalletRow,
  type ReferralWalletTransactionRow,
} from '@hms/shared';
import type { BusinessAuthContext, SuperAdminAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, CurrentSuperAdmin, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { PaginationQueryDto } from '../common/http/pagination.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { ReferralProgramService } from './referral-program.service.js';
import { AdjustReferralWalletDto, AttachReferralDto, ReferralListQueryDto, ReferralReasonDto, ReferralWalletListQueryDto, UpdateReferralProgramDto } from './referrals.dto.js';

@ApiTags('public referrals')
@UseGuards(ThrottlerGuard)
@Controller('public/referrals')
export class PublicReferralsController {
  constructor(private readonly referrals: ReferralProgramService) {}

  @Get(':code')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'What a referral link shows: the referring hotel and the joining offer, or not valid' })
  info(@Param('code') code: string): Promise<PublicReferralInfo> {
    return this.referrals.publicInfo(code);
  }
}

@ApiTags('referrals')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('referrals.view')
@Controller('referrals')
export class BusinessReferralsController {
  constructor(private readonly referrals: ReferralProgramService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The business’s Refer & Earn page: code, link, referrals, cashback wallet, and history' })
  dashboard(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<OwnReferralDashboard> {
    return this.referrals.dashboard(auth.businessId);
  }
}

@ApiTags('super admin referrals')
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/referrals')
export class SuperAdminReferralsController {
  constructor(private readonly referrals: ReferralProgramService) {}

  @Get('settings')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The referral program settings' })
  settings(): Promise<ReferralProgramSettings> {
    return this.referrals.settings();
  }

  @Put('settings')
  @ApiOperation({ summary: 'Save the referral program settings (audited)' })
  saveSettings(@Body() body: UpdateReferralProgramDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ReferralProgramSettings> {
    return this.referrals.updateSettings(body, superAdminActor(auth, getClientMeta(req)));
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Every referral, with its offer and cashback (filter by status, search)' })
  list(@Query() query: ReferralListQueryDto): Promise<Paginated<ReferralRecordRow> & { summary: ReferralRecordSummary }> {
    return this.referrals.list(query);
  }

  @Get('wallets')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The businesses’ cashback wallets' })
  wallets(@Query() query: ReferralWalletListQueryDto): Promise<Paginated<ReferralWalletRow>> {
    return this.referrals.wallets(query);
  }

  @Get('wallets/:businessId/transactions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A business’s cashback wallet history' })
  walletTransactions(@Param('businessId', ParseUUIDPipe) businessId: string, @Query() query: PaginationQueryDto): Promise<Paginated<ReferralWalletTransactionRow>> {
    return this.referrals.walletTransactions(businessId, query);
  }

  @Post('wallets/:businessId/adjustments')
  @HttpCode(201)
  @ApiOperation({ summary: 'Add to, deduct from, or use a business’s cashback (audited, with the reason)' })
  adjust(@Param('businessId', ParseUUIDPipe) businessId: string, @Body() body: AdjustReferralWalletDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ReferralWalletRow> {
    return this.referrals.adjustWallet(businessId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Get('businesses/:businessId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The referral of a business (who referred it and the offer its first eligible payment gets)' })
  async badge(@Param('businessId', ParseUUIDPipe) businessId: string): Promise<{ referral: BusinessReferralBadge | null }> {
    return { referral: await this.referrals.badge(businessId) };
  }

  @Post('businesses/:businessId')
  @HttpCode(201)
  @ApiOperation({ summary: 'Link a new business (no payment yet) to a referral code' })
  async attach(@Param('businessId', ParseUUIDPipe) businessId: string, @Body() body: AttachReferralDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<{ referral: BusinessReferralBadge | null }> {
    return { referral: await this.referrals.attachExisting(businessId, body.code, superAdminActor(auth, getClientMeta(req))) };
  }

  @Post(':referralId/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject a pending referral (nothing is rewarded for it)' })
  reject(@Param('referralId', ParseUUIDPipe) referralId: string, @Body() body: ReferralReasonDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ReferralRecordRow> {
    return this.referrals.rejectReferral(referralId, body.reason, superAdminActor(auth, getClientMeta(req)));
  }

  @Post('cashback/:cashbackId/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve cashback waiting for approval (credits the wallet)' })
  approve(@Param('cashbackId', ParseUUIDPipe) cashbackId: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ReferralRecordRow> {
    return this.referrals.approveCashback(cashbackId, superAdminActor(auth, getClientMeta(req)));
  }

  @Post('cashback/:cashbackId/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject cashback waiting for approval' })
  rejectCashback(@Param('cashbackId', ParseUUIDPipe) cashbackId: string, @Body() body: ReferralReasonDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ReferralRecordRow> {
    return this.referrals.rejectCashback(cashbackId, body.reason, superAdminActor(auth, getClientMeta(req)));
  }
}
