// Checkout endpoints for business users (Phase 6.6), always for the active location from the session. Permissions
// (docs/permissions.md): every route needs "stays.checkInOut" (Admin, Manager, Receptionist); additional charges need
// "billing.manage", payments need "payments.record", and leaving an unpaid balance needs "checkout.allowOutstanding"
// (Admin, Manager) with a reason; the service checks those only when they are used.
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type CheckedOutStay, type CheckOutPreview, type CheckOutResult, type InHouseStay, type Paginated, type RewardCheck, type BillFeedbackInvite } from '@hms/shared';
import { RewardCodeDto } from '../guest-engagement/dto/guest-engagement.dto.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import { locationScope } from '../common/tenancy/tenant-scope.js';
import type { ReservationAccess } from '../reservations/reservations.service.js';
import { CheckOutService } from './check-out.service.js';
import { CheckedOutQueryDto, CheckOutDto, InHouseQueryDto } from './dto/check-out.dto.js';

// Business, active location, and role from the session.
function access(auth: BusinessAuthContext): ReservationAccess {
  return { ...locationScope(auth), role: auth.role, permissions: auth.permissions };
}

// Guests in house, checkout preview, and checkout.
@ApiTags('check-out')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('stays.checkInOut')
@Controller('check-out')
export class CheckOutController {
  constructor(private readonly checkOut: CheckOutService) {}

  // Stays in house now.
  @Get('stays')
  @ApiOperation({ summary: 'Stays in house (for checkout)' })
  inHouse(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: InHouseQueryDto): Promise<InHouseStay[]> {
    return this.checkOut.inHouse(access(auth), query);
  }

  // One stay with its draft bill.
  // Checked-out stays, newest first (owner request 2026-11-29). Declared before stays/:stayId.
  @Get('checked-out')
  @ApiOperation({ summary: 'Checked-out stays of the active location, newest first' })
  checkedOut(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: CheckedOutQueryDto): Promise<Paginated<CheckedOutStay>> {
    return this.checkOut.checkedOut(access(auth), query);
  }

  @Get('stays/:stayId')
  @ApiOperation({ summary: 'Checkout preview with the draft bill' })
  preview(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('stayId', ParseUUIDPipe) stayId: string): Promise<CheckOutPreview> {
    return this.checkOut.preview(access(auth), stayId);
  }

  // The spin wheel discounts the guest won and can use on this bill (owner request 2026-12-14: applied without a code).
  @Get('stays/:stayId/rewards')
  @ApiOperation({ summary: "The guest's unused spin wheel discounts that fit this stay's bill, best first" })
  rewards(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('stayId', ParseUUIDPipe) stayId: string): Promise<RewardCheck[]> {
    return this.checkOut.guestRewards(access(auth), stayId);
  }

  // Checks a spin wheel reward code for this stay (owner request 2026-12-06); nothing is saved.
  @Post('stays/:stayId/reward-check')
  @HttpCode(200)
  @ApiOperation({ summary: 'Check a reward code against this stay and show its discount' })
  rewardCheck(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('stayId', ParseUUIDPipe) stayId: string, @Body() body: RewardCodeDto): Promise<RewardCheck> {
    return this.checkOut.checkReward(access(auth), stayId, body.code);
  }

  // Creates the guest's review and spin wheel link before checkout, to send it on WhatsApp (owner request 2026-12-06).
  @Post('stays/:stayId/feedback-invite')
  @HttpCode(200)
  @RequirePermissions('stays.checkInOut', 'billing.manage')
  @ApiOperation({ summary: "Create (or return) the guest's feedback and spin wheel link for this stay" })
  feedbackInvite(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('stayId', ParseUUIDPipe) stayId: string, @Req() req: Request): Promise<BillFeedbackInvite> {
    return this.checkOut.createInvite(access(auth), stayId, businessUserActor(auth, getClientMeta(req)));
  }

  // Checks one stay out.
  @Post('stays/:stayId')
  @HttpCode(201)
  @ApiOperation({ summary: 'Check out one room (stay)' })
  checkOutStay(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('stayId', ParseUUIDPipe) stayId: string, @Body() body: CheckOutDto, @Req() req: Request): Promise<CheckOutResult> {
    return this.checkOut.checkOut(access(auth), stayId, body, businessUserActor(auth, getClientMeta(req)));
  }
}
