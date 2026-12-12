// Super Admin endpoints for business subscriptions (under /api/v1/super-admin/subscriptions); every route requires a Super
// Admin session, so business users can never add, change, suspend, or renew a subscription or see payments.
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  SESSION_COOKIES,
  SUBSCRIPTION_RECEIPT_MAX_BYTES,
  type BusinessSubscriptionDetail,
  type BusinessSubscriptionRow,
  type CreateSubscriptionResult,
  type Paginated,
  type SubscriptionPaymentView,
  type SubscriptionSummary,
  type SubscriptionsEndingSoon,
} from '@hms/shared';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../common/http/private-file.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { CreateSubscriptionDto, ListSubscriptionsQueryDto, SuspendSubscriptionDto, UpdateSubscriptionDto } from './dto/subscription.dto.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { RefundPaymentDto } from '../resellers/resellers.dto.js';

// Controller for the subscription dashboard, list, history, payments, and receipts.
@ApiTags('super-admin subscriptions')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/subscriptions')
export class SuperAdminSubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Subscription dashboard counts and payments received' })
  summary(): Promise<SubscriptionSummary> {
    return this.subscriptions.summary();
  }

  @Get('ending-soon')
  @ApiOperation({ summary: 'Active subscriptions ending within 10 days with no renewal recorded, soonest first (the console bell)' })
  endingSoon(): Promise<SubscriptionsEndingSoon> {
    return this.subscriptions.endingSoon();
  }

  @Get()
  @ApiOperation({ summary: 'Businesses with their subscription status (filter and search)' })
  list(@Query() query: ListSubscriptionsQueryDto): Promise<Paginated<BusinessSubscriptionRow>> {
    return this.subscriptions.list(query);
  }

  @Get('businesses/:businessId')
  @ApiOperation({ summary: "One business's subscription and payment history" })
  detail(@Param('businessId', ParseUUIDPipe) businessId: string): Promise<BusinessSubscriptionDetail> {
    return this.subscriptions.detail(businessId);
  }

  @Post('businesses/:businessId')
  @ApiOperation({ summary: 'Record a payment and the subscription it pays for (new or renewal)' })
  create(
    @Param('businessId', ParseUUIDPipe) businessId: string,
    @Body() body: CreateSubscriptionDto,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<CreateSubscriptionResult> {
    return this.subscriptions.create(businessId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Patch(':subscriptionId')
  @ApiOperation({ summary: "Edit a subscription's plan and dates (its status follows the new end date)" })
  update(
    @Param('subscriptionId', ParseUUIDPipe) subscriptionId: string,
    @Body() body: UpdateSubscriptionDto,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<BusinessSubscriptionDetail> {
    return this.subscriptions.update(subscriptionId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Post(':subscriptionId/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suspend a subscription (blocks the business at once)' })
  suspend(
    @Param('subscriptionId', ParseUUIDPipe) subscriptionId: string,
    @Body() body: SuspendSubscriptionDto,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<BusinessSubscriptionDetail> {
    return this.subscriptions.suspend(subscriptionId, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Post(':subscriptionId/reactivate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reactivate a suspended subscription' })
  reactivate(@Param('subscriptionId', ParseUUIDPipe) subscriptionId: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessSubscriptionDetail> {
    return this.subscriptions.reactivate(subscriptionId, superAdminActor(auth, getClientMeta(req)));
  }

  @Post('payments/:paymentId/refund')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark a payment refunded (cancels or reverses the reseller commission it earned)' })
  refund(@Param('paymentId', ParseUUIDPipe) paymentId: string, @Body() body: RefundPaymentDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<BusinessSubscriptionDetail> {
    return this.subscriptions.refundPayment(paymentId, body.reason, superAdminActor(auth, getClientMeta(req)));
  }

  @Post('payments/:paymentId/receipt')
  @UseInterceptors(singleFileUpload('file', SUBSCRIPTION_RECEIPT_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: 'Upload the payment receipt (JPG, PNG, or PDF, up to 5 MB)' })
  uploadReceipt(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @UploadedFile() file: UploadedFileInput | undefined,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<SubscriptionPaymentView['receipt']> {
    return this.subscriptions.uploadReceipt(paymentId, file, superAdminActor(auth, getClientMeta(req)));
  }

  @Get('payments/:paymentId/receipt')
  @ApiOperation({ summary: 'View the payment receipt' })
  async receipt(@Param('paymentId', ParseUUIDPipe) paymentId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.subscriptions.readReceipt(paymentId), 'inline');
  }
}
