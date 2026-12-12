// Arrival reminder endpoints (owner request 2026-12-09), always for the session's active location; everyone who handles
// reservations ("reservations.manage": Admins, Managers, Receptionists).
import { Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type ArrivalReminders } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { ArrivalRemindersService } from './arrival-reminders.service.js';

@ApiTags('arrival-reminders')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('reservations.manage')
@Controller('arrival-reminders')
export class ArrivalRemindersController {
  constructor(private readonly reminders: ArrivalRemindersService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Advance bookings due for their WhatsApp arrival reminder (2 days before check-in)' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<ArrivalReminders> {
    return this.reminders.list(businessPropertyScope(auth));
  }

  @Post(':reservationId/sent')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark the arrival reminder as sent (WhatsApp was opened with it)' })
  async markSent(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('reservationId', ParseUUIDPipe) reservationId: string, @Req() req: Request): Promise<void> {
    await this.reminders.markSent(businessPropertyScope(auth), reservationId, businessUserActor(auth, getClientMeta(req)));
  }
}
