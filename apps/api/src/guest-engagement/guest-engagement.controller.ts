// Guest Engagement endpoints (owner request 2026-12-06):
// - /api/v1/spin-wheel: offers, wheel settings, publishing, rewards (marking free items as given), and the report, for
//   "spinWheel.manage" (business Admins).
// - /api/v1/guest-feedback/:id/whatsapp-opened: staff opened WhatsApp with the guest's spin wheel link.
// - /api/v1/public/feedback/:token: the guest's spin page and spin, without signing in (the token is the key).
// Guest feedback (the form, ratings, and the staff verification list) was removed (owner request 2026-12-06 "remove guest
// feedback and related functionalities only keep google review link").
// Business-app writes need the CSRF header like every other write; the public writes are rate-limited per IP.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { SESSION_COOKIES, type BillFeedbackInvite, type PublicFeedbackPage, type SpinResult, type SpinWheelOfferView, type SpinWheelReport, type SpinWheelRewardList, type SpinWheelRewardRow, type SpinWheelView } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { SpinWheelOfferDto, SpinWheelReportQueryDto, SpinWheelRewardsQueryDto, SpinWheelSettingsDto } from './dto/guest-engagement.dto.js';
import { GuestFeedbackService } from './guest-feedback.service.js';
import { PublicFeedbackService } from './public-feedback.service.js';
import { SpinWheelService } from './spin-wheel.service.js';

@ApiTags('spin wheel')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('spinWheel.manage')
@Controller('spin-wheel')
export class SpinWheelController {
  constructor(
    private readonly wheel: SpinWheelService,
    private readonly feedback: GuestFeedbackService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The spin wheel of the active location: settings, segments, and offers' })
  view(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<SpinWheelView> {
    return this.wheel.view(businessPropertyScope(auth));
  }

  @Put()
  @ApiOperation({ summary: 'Save the wheel settings and segments (chances total 100%)' })
  save(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SpinWheelSettingsDto, @Req() req: Request): Promise<SpinWheelView> {
    return this.wheel.saveWheel(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Publish the wheel (guests with the link can spin)' })
  publish(@CurrentBusinessUser() auth: BusinessAuthContext, @Req() req: Request): Promise<SpinWheelView> {
    return this.wheel.setPublished(businessPropertyScope(auth), true, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('unpublish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Unpublish the wheel' })
  unpublish(@CurrentBusinessUser() auth: BusinessAuthContext, @Req() req: Request): Promise<SpinWheelView> {
    return this.wheel.setPublished(businessPropertyScope(auth), false, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('offers')
  @ApiOperation({ summary: 'Add an offer' })
  createOffer(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SpinWheelOfferDto, @Req() req: Request): Promise<SpinWheelOfferView> {
    return this.wheel.createOffer(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }

  @Put('offers/:offerId')
  @ApiOperation({ summary: 'Edit an offer (activate or deactivate it with isActive)' })
  updateOffer(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('offerId', ParseUUIDPipe) offerId: string, @Body() body: SpinWheelOfferDto, @Req() req: Request): Promise<SpinWheelOfferView> {
    return this.wheel.updateOffer(businessPropertyScope(auth), offerId, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('offers/:offerId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an offer that was never used' })
  deleteOffer(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('offerId', ParseUUIDPipe) offerId: string, @Req() req: Request): Promise<void> {
    return this.wheel.deleteOffer(businessPropertyScope(auth), offerId, businessUserActor(auth, getClientMeta(req)));
  }

  @Get('report')
  @ApiOperation({ summary: 'Spin wheel report for a date range' })
  report(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: SpinWheelReportQueryDto): Promise<SpinWheelReport> {
    return this.wheel.report(businessPropertyScope(auth), query);
  }

  @Get('rewards')
  @ApiOperation({ summary: 'Rewards won at the active location, newest first (search by code, guest, phone, room, or bill)' })
  rewards(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: SpinWheelRewardsQueryDto): Promise<SpinWheelRewardList> {
    return this.feedback.rewards(businessPropertyScope(auth), query);
  }

  @Post('rewards/:rewardId/redeem')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark a free-item reward as given' })
  redeem(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('rewardId', ParseUUIDPipe) id: string, @Req() req: Request): Promise<SpinWheelRewardRow> {
    return this.feedback.markRewardRedeemed(businessPropertyScope(auth), id, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('rewards/:rewardId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a reward that was never used (a redeemed reward is kept)' })
  deleteReward(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('rewardId', ParseUUIDPipe) id: string, @Req() req: Request): Promise<void> {
    return this.feedback.deleteReward(businessPropertyScope(auth), id, businessUserActor(auth, getClientMeta(req)));
  }
}

// Recording that WhatsApp was opened with the link belongs to checkout work (the checkout page's "Send review & spin wheel
// link").
@ApiTags('guest feedback')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('guest-feedback')
export class GuestFeedbackWhatsAppController {
  constructor(private readonly feedback: GuestFeedbackService) {}

  @Post(':feedbackId/whatsapp-opened')
  @HttpCode(200)
  @RequirePermissions('billing.manage')
  @ApiOperation({ summary: 'Record that WhatsApp was opened with the spin wheel link (click to chat)' })
  opened(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('feedbackId', ParseUUIDPipe) id: string, @Req() req: Request): Promise<BillFeedbackInvite> {
    return this.feedback.whatsappOpened(businessPropertyScope(auth), id, businessUserActor(auth, getClientMeta(req)));
  }
}

@ApiTags('public feedback')
@Controller('public/feedback')
export class PublicFeedbackController {
  constructor(private readonly feedback: PublicFeedbackService) {}

  @Get(':token')
  @ApiOperation({ summary: "The guest's spin page" })
  page(@Param('token') token: string): Promise<PublicFeedbackPage> {
    return this.feedback.page(token);
  }

  @Post(':token/spin')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @ApiOperation({ summary: 'Spin the wheel (no feedback needed); the server picks the result' })
  spin(@Param('token') token: string): Promise<SpinResult> {
    return this.feedback.spin(token);
  }
}
