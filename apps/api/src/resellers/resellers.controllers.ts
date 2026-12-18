// HTTP endpoints for Reseller Management (owner request 2026-12-07):
// - /api/v1/super-admin/resellers/*: the console (Super Admin session only).
// - /api/v1/public/reseller-*: checking a coupon and submitting a referral without signing in (rate-limited per IP).
// - /api/v1/reseller/*: the reseller's own app (reseller session only); every query is limited to the signed-in reseller.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  SESSION_COOKIES,
  type Paginated,
  type ResellerAccountDetail,
  type ResellerAccountRow,
  type ResellerApplicationDetail,
  type ResellerApplicationRow,
  type ResellerCommissionRow,
  type ResellerCouponCheck,
  type ResellerCouponView,
  type ResellerDashboard,
  type ResellerNotificationFeed,
  type ResellerNotificationView,
  type ResellerOwnReferral,
  type ResellerPricing,
  type ResellerProfile,
  type ResellerTransactionRow,
  type ResellerWalletView,
  type ResellerWithdrawalRow,
  type SuperAdminResellerDashboard,
} from '@hms/shared';
import type { ResellerAuthContext, SuperAdminAuthContext } from '../auth/auth-context.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { CurrentReseller, ResellerSessionGuard } from './auth/reseller-session.guard.js';
import { ResellerAccountsService } from './reseller-accounts.service.js';
import { ResellerApplicationsService } from './reseller-applications.service.js';
import { ResellerCouponsService } from './reseller-coupons.service.js';
import { ResellerMoneyService } from './reseller-money.service.js';
import { ResellerOverviewService } from './reseller-overview.service.js';
import { ApproveReferralDto } from './reseller-management.dto.js';
import { ResellerPricingService } from './reseller-pricing.service.js';
import {
  AccountListQueryDto,
  ApplicationListQueryDto,
  CommissionListQueryDto,
  ConsoleNotificationQueryDto,
  CouponListQueryDto,
  CreateResellerAccountDto,
  LinkBusinessDto,
  ManualAdjustmentDto,
  PayWithdrawalDto,
  RejectApplicationDto,
  RejectWithdrawalDto,
  RequestWithdrawalDto,
  ReviewApplicationDto,
  SaveCouponDto,
  SaveResellerPricingDto,
  SetResellerPasswordDto,
  SubmitApplicationDto,
  TransactionListQueryDto,
  UpdateOwnProfileDto,
  UpdateResellerAccountDto,
  WithdrawalListQueryDto,
} from './resellers.dto.js';

const actor = (auth: SuperAdminAuthContext, req: Request) => superAdminActor(auth, getClientMeta(req));

// ───────────── Console ─────────────

@ApiTags('super-admin resellers')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/resellers')
export class SuperAdminResellersController {
  constructor(
    private readonly coupons: ResellerCouponsService,
    private readonly applications: ResellerApplicationsService,
    private readonly accounts: ResellerAccountsService,
    private readonly money: ResellerMoneyService,
    private readonly overview: ResellerOverviewService,
    private readonly pricing: ResellerPricingService,
  ) {}

  // Pricing of referred businesses
  @Get('pricing')
  @ApiOperation({ summary: 'The package price of referred businesses (pricing is null until set)' })
  async getPricing(): Promise<{ pricing: ResellerPricing | null }> {
    return { pricing: await this.pricing.get() };
  }

  @Patch('pricing')
  @ApiOperation({ summary: 'Set the package price and the price per extra room' })
  savePricing(@Body() body: SaveResellerPricingDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerPricing> {
    return this.pricing.save(body, actor(auth, req));
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Reseller Dashboard counts, totals per currency, and notifications' })
  dashboard(): Promise<SuperAdminResellerDashboard> {
    return this.overview.consoleDashboard();
  }

  @Get('notifications')
  @ApiOperation({ summary: 'The latest console notifications and the unread count (header buttons), of one topic (leads or reseller) or all' })
  notifications(@Query() query: ConsoleNotificationQueryDto): Promise<ResellerNotificationFeed> {
    return this.overview.consoleNotifications(query.topic);
  }

  @Post('notifications/read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark the console notifications of one topic (leads or reseller), or all, read' })
  async readNotifications(@Query() query: ConsoleNotificationQueryDto): Promise<void> {
    await this.overview.markConsoleRead(query.topic);
  }

  // Coupons
  @Get('coupons')
  @ApiOperation({ summary: 'Coupons with their usage' })
  listCoupons(@Query() query: CouponListQueryDto): Promise<Paginated<ResellerCouponView>> {
    return this.coupons.list(query);
  }

  @Post('coupons')
  @ApiOperation({ summary: 'Create a coupon with its commission rules' })
  createCoupon(@Body() body: SaveCouponDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerCouponView> {
    return this.coupons.create(body, actor(auth, req));
  }

  @Get('coupons/:couponId')
  @ApiOperation({ summary: 'One coupon with its usage' })
  coupon(@Param('couponId', ParseUUIDPipe) couponId: string): Promise<ResellerCouponView> {
    return this.coupons.detail(couponId);
  }

  @Patch('coupons/:couponId')
  @ApiOperation({ summary: 'Edit, activate, or deactivate a coupon (linked referrals keep their rules)' })
  updateCoupon(@Param('couponId', ParseUUIDPipe) couponId: string, @Body() body: SaveCouponDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerCouponView> {
    return this.coupons.update(couponId, body, actor(auth, req));
  }

  // Applications
  @Get('applications')
  @ApiOperation({ summary: 'Business referrals (filter by status, search)' })
  listApplications(@Query() query: ApplicationListQueryDto): Promise<Paginated<ResellerApplicationRow>> {
    return this.applications.list(query);
  }

  @Get('applications/:applicationId')
  @ApiOperation({ summary: 'A referral with its history' })
  application(@Param('applicationId', ParseUUIDPipe) applicationId: string): Promise<ResellerApplicationDetail> {
    return this.applications.detail(applicationId);
  }

  @Post('applications/:applicationId/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve a referral; with a known reseller this creates the business, its locations (Pending subscriptions), and the referral link' })
  approve(@Param('applicationId', ParseUUIDPipe) applicationId: string, @Body() body: ApproveReferralDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerApplicationDetail> {
    return this.applications.approve(applicationId, body, actor(auth, req));
  }

  @Post('applications/:applicationId/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject a referral with a reason' })
  reject(@Param('applicationId', ParseUUIDPipe) applicationId: string, @Body() body: RejectApplicationDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerApplicationDetail> {
    return this.applications.reject(applicationId, body, actor(auth, req));
  }

  @Patch('applications/:applicationId/remarks')
  @ApiOperation({ summary: 'Save internal remarks' })
  remarks(@Param('applicationId', ParseUUIDPipe) applicationId: string, @Body() body: ReviewApplicationDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerApplicationDetail> {
    return this.applications.remarks(applicationId, body, actor(auth, req));
  }

  @Post('applications/:applicationId/account')
  @ApiOperation({ summary: 'Create the reseller login account from an approved application, with the password the Super Admin chooses' })
  createAccount(@Param('applicationId', ParseUUIDPipe) applicationId: string, @Body() body: CreateResellerAccountDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerAccountDetail> {
    return this.accounts.createFromApplication(applicationId, body, actor(auth, req));
  }

  @Post('applications/:applicationId/link')
  @HttpCode(200)
  @ApiOperation({ summary: 'Link an approved referral to the CloudMyHotel business it became (fixes the attribution)' })
  link(@Param('applicationId', ParseUUIDPipe) applicationId: string, @Body() body: LinkBusinessDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerApplicationDetail> {
    return this.applications.link(applicationId, body, actor(auth, req));
  }

  @Post('applications/:applicationId/unlink')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove the link to a business (only while it has no commission under this link)' })
  unlink(@Param('applicationId', ParseUUIDPipe) applicationId: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerApplicationDetail> {
    return this.applications.unlink(applicationId, actor(auth, req));
  }

  @Delete('applications/:applicationId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a referral (refused once commission was earned under its link; a link without commission is removed with it)' })
  async removeApplication(@Param('applicationId', ParseUUIDPipe) applicationId: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    await this.applications.remove(applicationId, actor(auth, req));
  }

  // Accounts
  @Get('accounts')
  @ApiOperation({ summary: 'Reseller accounts' })
  listAccounts(@Query() query: AccountListQueryDto): Promise<Paginated<ResellerAccountRow>> {
    return this.accounts.list(query);
  }

  @Get('accounts/:resellerId')
  @ApiOperation({ summary: 'One reseller with wallets' })
  account(@Param('resellerId', ParseUUIDPipe) resellerId: string): Promise<ResellerAccountDetail> {
    return this.accounts.detail(resellerId);
  }

  @Patch('accounts/:resellerId')
  @ApiOperation({ summary: 'Edit a reseller, enable, or disable (disabling signs them out)' })
  updateAccount(@Param('resellerId', ParseUUIDPipe) resellerId: string, @Body() body: UpdateResellerAccountDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerAccountDetail> {
    return this.accounts.update(resellerId, body, actor(auth, req));
  }

  @Post('accounts/:resellerId/reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Set a new password chosen by the Super Admin (the reseller is signed out everywhere)' })
  resetPassword(@Param('resellerId', ParseUUIDPipe) resellerId: string, @Body() body: SetResellerPasswordDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerAccountDetail> {
    return this.accounts.resetPassword(resellerId, body, actor(auth, req));
  }

  @Delete('accounts/:resellerId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a reseller account (only with no linked business, commission, wallet entry, or withdrawal)' })
  async removeAccount(@Param('resellerId', ParseUUIDPipe) resellerId: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    await this.accounts.remove(resellerId, actor(auth, req));
  }

  // Commissions
  @Get('commissions')
  @ApiOperation({ summary: 'Commissions (filter by status, reseller, currency)' })
  commissions(@Query() query: CommissionListQueryDto): Promise<Paginated<ResellerCommissionRow>> {
    return this.money.commissions(query);
  }

  @Post('commissions/:commissionId/approve')
  @HttpCode(204)
  @ApiOperation({ summary: "Approve a pending commission (credits the reseller's wallet)" })
  async approveCommission(@Param('commissionId', ParseUUIDPipe) commissionId: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    await this.money.approveCommission(commissionId, actor(auth, req));
  }

  // Wallets and payouts
  @Get('wallets')
  @ApiOperation({ summary: "Every reseller's wallets (one per currency)" })
  wallets(@Query() query: WithdrawalListQueryDto): Promise<Paginated<ResellerWalletView & { reseller: { id: string; name: string } }>> {
    return this.money.allWallets(query);
  }

  @Post('wallets/adjustments')
  @ApiOperation({ summary: 'Manual adjustment of an available balance, with a reason' })
  adjust(@Body() body: ManualAdjustmentDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerWalletView> {
    return this.money.adjust(body, actor(auth, req));
  }

  @Get('withdrawals')
  @ApiOperation({ summary: 'Withdrawal requests (filter by status)' })
  withdrawals(@Query() query: WithdrawalListQueryDto): Promise<Paginated<ResellerWithdrawalRow>> {
    return this.money.withdrawals(query);
  }

  @Post('withdrawals/:withdrawalId/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve a withdrawal request' })
  approveWithdrawal(@Param('withdrawalId', ParseUUIDPipe) withdrawalId: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerWithdrawalRow> {
    return this.money.approveWithdrawal(withdrawalId, actor(auth, req));
  }

  @Post('withdrawals/:withdrawalId/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject a withdrawal request (the amount returns to the available balance)' })
  rejectWithdrawal(@Param('withdrawalId', ParseUUIDPipe) withdrawalId: string, @Body() body: RejectWithdrawalDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerWithdrawalRow> {
    return this.money.rejectWithdrawal(withdrawalId, body, actor(auth, req));
  }

  @Post('withdrawals/:withdrawalId/paid')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record the payment of an approved withdrawal' })
  payWithdrawal(@Param('withdrawalId', ParseUUIDPipe) withdrawalId: string, @Body() body: PayWithdrawalDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<ResellerWithdrawalRow> {
    return this.money.payWithdrawal(withdrawalId, body, actor(auth, req));
  }

  @Get('transactions')
  @ApiOperation({ summary: 'The wallet ledger of every reseller' })
  transactions(@Query() query: TransactionListQueryDto): Promise<Paginated<ResellerTransactionRow>> {
    return this.money.transactions(query);
  }
}

// ───────────── Public ─────────────

@ApiTags('public resellers')
@UseGuards(ThrottlerGuard)
@Controller('public')
export class PublicResellersController {
  constructor(
    private readonly coupons: ResellerCouponsService,
    private readonly applications: ResellerApplicationsService,
    private readonly pricing: ResellerPricingService,
  ) {}

  @Get('reseller-pricing')
  @ApiOperation({ summary: 'The package price used to quote a referred business (pricing is null until set)' })
  async getPricing(): Promise<{ pricing: ResellerPricing | null }> {
    return { pricing: await this.pricing.get() };
  }

  @Get('reseller-coupons/:code')
  @ApiOperation({ summary: 'Check whether a coupon code can be used' })
  check(@Param('code') code: string): Promise<ResellerCouponCheck> {
    return this.coupons.check(code.slice(0, 40));
  }

  @Post('reseller-applications')
  @ApiOperation({ summary: 'Submit a business referral with a coupon (Pending Review; creates no account)' })
  submit(@Body() body: SubmitApplicationDto, @Req() req: Request): Promise<{ id: string; status: 'PENDING_REVIEW' }> {
    return this.applications.submit(body, { kind: 'public', meta: getClientMeta(req) });
  }
}

// ───────────── Reseller app ─────────────

@ApiTags('reseller')
@ApiCookieAuth(SESSION_COOKIES.reseller.session)
@UseGuards(ResellerSessionGuard)
@Controller('reseller')
export class ResellerPortalController {
  constructor(
    private readonly coupons: ResellerCouponsService,
    private readonly applications: ResellerApplicationsService,
    private readonly accounts: ResellerAccountsService,
    private readonly money: ResellerMoneyService,
    private readonly overview: ResellerOverviewService,
    private readonly pricing: ResellerPricingService,
  ) {}

  @Get('pricing')
  @ApiOperation({ summary: 'The package price used to quote a business (pricing is null until set)' })
  async getPricing(): Promise<{ pricing: ResellerPricing | null }> {
    return { pricing: await this.pricing.get() };
  }

  @Get('dashboard')
  @ApiOperation({ summary: "The reseller's counts, wallets, and recent notifications" })
  dashboard(@CurrentReseller() auth: ResellerAuthContext): Promise<ResellerDashboard> {
    return this.overview.resellerDashboard(auth.resellerId);
  }

  @Get('coupons/:code')
  @ApiOperation({ summary: 'Check a coupon code' })
  check(@Param('code') code: string): Promise<ResellerCouponCheck> {
    return this.coupons.check(code.slice(0, 40));
  }

  @Post('referrals')
  @ApiOperation({ summary: 'Register a new business (Pending Review)' })
  submit(@CurrentReseller() auth: ResellerAuthContext, @Body() body: SubmitApplicationDto, @Req() req: Request): Promise<{ id: string; status: 'PENDING_REVIEW' }> {
    return this.applications.submit(body, { kind: 'reseller', resellerId: auth.resellerId, meta: getClientMeta(req) });
  }

  @Get('referrals')
  @ApiOperation({ summary: "The reseller's own referrals" })
  referrals(@CurrentReseller() auth: ResellerAuthContext, @Query() query: ApplicationListQueryDto): Promise<Paginated<ResellerOwnReferral>> {
    return this.applications.own(auth.resellerId, query);
  }

  @Get('wallets')
  @ApiOperation({ summary: "The reseller's wallets (one per currency)" })
  wallets(@CurrentReseller() auth: ResellerAuthContext): Promise<ResellerWalletView[]> {
    return this.money.wallets(auth.resellerId);
  }

  @Get('commissions')
  @ApiOperation({ summary: "The reseller's commissions" })
  commissions(@CurrentReseller() auth: ResellerAuthContext, @Query() query: CommissionListQueryDto): Promise<Paginated<ResellerCommissionRow>> {
    return this.money.commissions(query, auth.resellerId);
  }

  @Get('transactions')
  @ApiOperation({ summary: "The reseller's wallet ledger" })
  transactions(@CurrentReseller() auth: ResellerAuthContext, @Query() query: TransactionListQueryDto): Promise<Paginated<ResellerTransactionRow>> {
    return this.money.transactions(query, auth.resellerId);
  }

  @Get('withdrawals')
  @ApiOperation({ summary: "The reseller's withdrawal requests" })
  withdrawals(@CurrentReseller() auth: ResellerAuthContext, @Query() query: WithdrawalListQueryDto): Promise<Paginated<ResellerWithdrawalRow>> {
    return this.money.withdrawals(query, auth.resellerId);
  }

  @Post('withdrawals')
  @ApiOperation({ summary: 'Request a withdrawal from the available balance' })
  requestWithdrawal(@CurrentReseller() auth: ResellerAuthContext, @Body() body: RequestWithdrawalDto, @Req() req: Request): Promise<ResellerWithdrawalRow> {
    return this.money.requestWithdrawal(auth.resellerId, body, getClientMeta(req));
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update phone, address, and payout details' })
  updateProfile(@CurrentReseller() auth: ResellerAuthContext, @Body() body: UpdateOwnProfileDto, @Req() req: Request): Promise<ResellerProfile> {
    return this.accounts.updateOwn(auth.resellerId, body, getClientMeta(req));
  }

  @Get('notifications')
  @ApiOperation({ summary: "The reseller's notifications" })
  notifications(@CurrentReseller() auth: ResellerAuthContext): Promise<ResellerNotificationView[]> {
    return this.overview.resellerNotifications(auth.resellerId);
  }

  @Post('notifications/read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark all notifications read' })
  async readNotifications(@CurrentReseller() auth: ResellerAuthContext): Promise<void> {
    await this.overview.markResellerRead(auth.resellerId);
  }
}
