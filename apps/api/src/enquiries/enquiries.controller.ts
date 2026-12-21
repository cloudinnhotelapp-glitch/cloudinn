// Enquiry endpoints (owner request 2026-11-30), always for the session's active location; Admins, Managers, and
// Receptionists ("enquiries.manage").
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type EnquiryList, type EnquiryReminders, type EnquiryRoomTypeOption, type EnquiryView } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { EnquiryDto, EnquiryListQueryDto, EnquiryStatusDto, FollowUpDto } from './dto/enquiry.dto.js';
import { EnquiriesService } from './enquiries.service.js';

@ApiTags('enquiries')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('enquiries.manage')
@Controller('enquiries')
export class EnquiriesController {
  constructor(private readonly enquiries: EnquiriesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Enquiries of the active location, with counters' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: EnquiryListQueryDto): Promise<EnquiryList> {
    return this.enquiries.list(businessPropertyScope(auth), query);
  }

  @Get('reminders')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Enquiries due for a follow-up (the reminder bell)' })
  reminders(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<EnquiryReminders> {
    return this.enquiries.reminders(businessPropertyScope(auth));
  }

  @Get('room-types')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Room types the enquiry form offers' })
  roomTypes(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<EnquiryRoomTypeOption[]> {
    return this.enquiries.roomTypes(businessPropertyScope(auth));
  }

  @Post()
  @ApiOperation({ summary: 'Record an enquiry (reminder 3 days later unless another date is chosen)' })
  create(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: EnquiryDto, @Req() req: Request): Promise<EnquiryView> {
    return this.enquiries.create(businessPropertyScope(auth), body, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }

  @Put(':enquiryId')
  @ApiOperation({ summary: 'Save all the values of an enquiry' })
  update(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('enquiryId', ParseUUIDPipe) enquiryId: string, @Body() body: EnquiryDto, @Req() req: Request): Promise<EnquiryView> {
    return this.enquiries.update(businessPropertyScope(auth), enquiryId, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete(':enquiryId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an enquiry' })
  remove(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('enquiryId', ParseUUIDPipe) enquiryId: string, @Req() req: Request): Promise<void> {
    return this.enquiries.remove(businessPropertyScope(auth), enquiryId, businessUserActor(auth, getClientMeta(req)));
  }

  @Post(':enquiryId/follow-up')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record a WhatsApp follow-up (clears the reminder, or sets the next one)' })
  followUp(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('enquiryId', ParseUUIDPipe) enquiryId: string, @Body() body: FollowUpDto, @Req() req: Request): Promise<EnquiryView> {
    return this.enquiries.followUp(businessPropertyScope(auth), enquiryId, body.remindAgainOn ?? null, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }

  @Post(':enquiryId/status')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark an enquiry booked, closed, or open again' })
  setStatus(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('enquiryId', ParseUUIDPipe) enquiryId: string, @Body() body: EnquiryStatusDto, @Req() req: Request): Promise<EnquiryView> {
    return this.enquiries.setStatus(businessPropertyScope(auth), enquiryId, body.status, businessUserActor(auth, getClientMeta(req)));
  }
}
