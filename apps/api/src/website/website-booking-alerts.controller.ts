// New website bookings for staff (owner request 2026-12-21), always for the session's active location; everyone who
// handles reservations ("reservations.manage": Admins, Managers, Receptionists).
import { Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type NewWebsiteBookings } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { WebsiteBookingAlertsService } from './website-booking-alerts.service.js';

@ApiTags('website-bookings')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('reservations.manage')
@Controller('website-bookings')
export class WebsiteBookingAlertsController {
  constructor(private readonly alerts: WebsiteBookingAlertsService) {}

  @Get('new')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Bookings made on the hotel website that staff have not marked as seen' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<NewWebsiteBookings> {
    return this.alerts.list(businessPropertyScope(auth));
  }

  @Post(':reservationId/seen')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark a website booking as seen' })
  async markSeen(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('reservationId', ParseUUIDPipe) reservationId: string, @Req() req: Request): Promise<void> {
    await this.alerts.markSeen(businessPropertyScope(auth), reservationId, businessUserActor(auth, getClientMeta(req)));
  }
}
