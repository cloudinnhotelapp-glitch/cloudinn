// The business's own subscription transaction details (/api/v1/business-subscription, owner request 2026-12-04: "Business
// admin & manager can view transaction details"): read-only, for Admins and Managers ("subscription.view"). The business
// comes from the session, never from the request. These routes stay open while the subscription does not allow access,
// so an Admin or Manager can still see what was paid and when it ended.
import { Controller, Get, Param, ParseUUIDPipe, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { SESSION_COOKIES, type OwnSubscriptionHistory } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { AllowInactiveSubscription, CurrentBusinessUser, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { sendPrivateFile } from '../common/http/private-file.js';
import { SubscriptionsService } from './subscriptions.service.js';

@ApiTags('business subscription')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('subscription.view')
@AllowInactiveSubscription()
@Controller('business-subscription')
export class BusinessSubscriptionController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get()
  @ApiOperation({ summary: "The business's subscriptions and payments" })
  history(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<OwnSubscriptionHistory> {
    return this.subscriptions.ownHistory(auth.businessId);
  }

  @Get('payments/:paymentId/receipt')
  @ApiOperation({ summary: 'View the receipt of one of the business payments' })
  async receipt(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('paymentId', ParseUUIDPipe) paymentId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.subscriptions.readOwnReceipt(auth.businessId, paymentId), 'inline');
  }
}
