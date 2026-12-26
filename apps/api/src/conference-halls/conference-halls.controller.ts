// Conference hall endpoints (owner request 2026-11-27), always for the active location from the session, plus the Super
// Admin's hall setup for any location. Permissions (docs/permissions.md): the hall list needs "property.view" (every
// front-desk role, to book); adding, editing, activating, and deactivating halls need "conferenceHalls.manage" (Admin,
// Manager); bookings need "reservations.manage" (Admin, Manager, Receptionist); cancelling also "reservations.cancel".
import { Body, Controller, Delete, ForbiddenException, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SESSION_COOKIES, type ConferenceHallView, type HallBookingDetail, type HallBookingList, type HallPricing } from '@hms/shared';
import type { BusinessAuthContext, SuperAdminAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, CurrentSuperAdmin, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor, superAdminPropertyScope } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import {
  CancelHallBookingDto,
  CompleteHallBookingDto,
  CreateConferenceHallDto,
  CreateHallBookingDto,
  HallBookingListQueryDto,
  UpdateConferenceHallDto,
  UpdateHallBookingDto,
} from './dto/conference-halls.dto.js';
import { ConferenceHallsService } from './conference-halls.service.js';

// Halls of the business user's active location.
@ApiTags('conference halls')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('conference-halls')
export class ConferenceHallsController {
  constructor(private readonly halls: ConferenceHallsService) {}

  // Lists the halls.
  @Get()
  @RequirePermissions('property.view')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Conference halls of the active location' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<ConferenceHallView[]> {
    return this.halls.listHalls(businessPropertyScope(auth));
  }

  // Conference halls are added only by the Super Admin (owner request 2026-12-24 "only super admin can add"), through
  // /super-admin/locations/:locationId/conference-halls; business users keep editing and booking their halls.
  @Post()
  @RequirePermissions('conferenceHalls.manage')
  @ApiOperation({ summary: 'Add a conference hall (refused: only the Super Admin adds halls)' })
  create(@Body() _body: CreateConferenceHallDto): Promise<ConferenceHallView> {
    throw new ForbiddenException('Only the Super Admin can add conference halls. Contact CloudMyHotel support to add a hall.');
  }

  // Edits a hall.
  @Patch(':hallId')
  @RequirePermissions('conferenceHalls.manage')
  @ApiOperation({ summary: 'Edit a conference hall' })
  update(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('hallId', ParseUUIDPipe) hallId: string, @Body() body: UpdateConferenceHallDto, @Req() req: Request): Promise<ConferenceHallView> {
    return this.halls.updateHall(businessPropertyScope(auth), hallId, body, businessUserActor(auth, getClientMeta(req)));
  }

  // Deletes a hall that was never booked.
  @Delete(':hallId')
  @HttpCode(204)
  @RequirePermissions('conferenceHalls.manage')
  @ApiOperation({ summary: 'Delete a conference hall that was never booked' })
  remove(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('hallId', ParseUUIDPipe) hallId: string, @Req() req: Request): Promise<void> {
    return this.halls.deleteHall(businessPropertyScope(auth), hallId, businessUserActor(auth, getClientMeta(req)));
  }

  // Activates a hall.
  @Post(':hallId/activate')
  @HttpCode(200)
  @RequirePermissions('conferenceHalls.manage')
  @ApiOperation({ summary: 'Activate a conference hall' })
  activate(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('hallId', ParseUUIDPipe) hallId: string, @Req() req: Request): Promise<ConferenceHallView> {
    return this.halls.setHallActive(businessPropertyScope(auth), hallId, true, businessUserActor(auth, getClientMeta(req)));
  }

  // Deactivates a hall (refused while it has bookings ahead).
  @Post(':hallId/deactivate')
  @HttpCode(200)
  @RequirePermissions('conferenceHalls.manage')
  @ApiOperation({ summary: 'Deactivate a conference hall' })
  deactivate(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('hallId', ParseUUIDPipe) hallId: string, @Req() req: Request): Promise<ConferenceHallView> {
    return this.halls.setHallActive(businessPropertyScope(auth), hallId, false, businessUserActor(auth, getClientMeta(req)));
  }
}

// Bookings of the active location's halls.
@ApiTags('conference halls')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('conference-hall-bookings')
export class HallBookingsController {
  constructor(private readonly halls: ConferenceHallsService) {}

  // Bookings matching the filters.
  @Get()
  @RequirePermissions('reservations.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Conference hall bookings of the active location' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: HallBookingListQueryDto): Promise<HallBookingList> {
    return this.halls.listBookings(businessPropertyScope(auth), query);
  }

  // The location's tax rate, currency, and today, for the booking form (declared before ":bookingId").
  @Get('pricing')
  @RequirePermissions('reservations.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Tax rate and currency for hall bookings' })
  pricing(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<HallPricing> {
    return this.halls.pricing(businessPropertyScope(auth));
  }

  // One booking, with the hall bill details.
  @Get(':bookingId')
  @RequirePermissions('reservations.manage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One conference hall booking' })
  detail(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('bookingId', ParseUUIDPipe) bookingId: string): Promise<HallBookingDetail> {
    return this.halls.bookingDetail(businessPropertyScope(auth), bookingId);
  }

  // Books a hall.
  @Post()
  @RequirePermissions('reservations.manage')
  @ApiOperation({ summary: 'Book a conference hall' })
  create(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: CreateHallBookingDto, @Req() req: Request): Promise<HallBookingDetail> {
    return this.halls.createBooking(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }

  // Edits a confirmed booking.
  @Patch(':bookingId')
  @RequirePermissions('reservations.manage')
  @ApiOperation({ summary: 'Edit a conference hall booking' })
  update(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() body: UpdateHallBookingDto,
    @Req() req: Request,
  ): Promise<HallBookingDetail> {
    return this.halls.updateBooking(businessPropertyScope(auth), bookingId, body, businessUserActor(auth, getClientMeta(req)));
  }

  // Deletes a cancelled booking without payments.
  @Delete(':bookingId')
  @HttpCode(204)
  @RequirePermissions('reservations.manage', 'reservations.cancel')
  @ApiOperation({ summary: 'Delete a cancelled conference hall booking' })
  remove(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('bookingId', ParseUUIDPipe) bookingId: string, @Req() req: Request): Promise<void> {
    return this.halls.deleteBooking(businessPropertyScope(auth), bookingId, businessUserActor(auth, getClientMeta(req)));
  }

  // Marks a confirmed booking completed.
  @Post(':bookingId/complete')
  @HttpCode(200)
  @RequirePermissions('reservations.manage')
  @ApiOperation({ summary: 'Mark a conference hall booking completed' })
  complete(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() body: CompleteHallBookingDto,
    @Req() req: Request,
  ): Promise<HallBookingDetail> {
    return this.halls.completeBooking(businessPropertyScope(auth), bookingId, body, businessUserActor(auth, getClientMeta(req)));
  }

  // Cancels a confirmed booking with a reason.
  @Post(':bookingId/cancel')
  @HttpCode(200)
  @RequirePermissions('reservations.manage', 'reservations.cancel')
  @ApiOperation({ summary: 'Cancel a conference hall booking' })
  cancel(
    @CurrentBusinessUser() auth: BusinessAuthContext,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() body: CancelHallBookingDto,
    @Req() req: Request,
  ): Promise<HallBookingDetail> {
    return this.halls.cancelBooking(businessPropertyScope(auth), bookingId, body, businessUserActor(auth, getClientMeta(req)));
  }
}

// Halls of any location, for the Super Admin console.
@ApiTags('super-admin property')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/locations/:locationId/conference-halls')
export class SuperAdminConferenceHallsController {
  constructor(
    private readonly halls: ConferenceHallsService,
    private readonly prisma: PrismaService,
  ) {}

  // Lists the location's halls.
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Conference halls of a location' })
  async list(@Param('locationId', ParseUUIDPipe) locationId: string): Promise<ConferenceHallView[]> {
    return this.halls.listHalls(await superAdminPropertyScope(this.prisma, locationId));
  }

  // Adds a hall to the location.
  @Post()
  @ApiOperation({ summary: 'Add a conference hall to a location' })
  async create(
    @Param('locationId', ParseUUIDPipe) locationId: string,
    @Body() body: CreateConferenceHallDto,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<ConferenceHallView> {
    return this.halls.createHall(await superAdminPropertyScope(this.prisma, locationId), body, superAdminActor(auth, getClientMeta(req)));
  }

  // Edits a hall of the location.
  @Patch(':hallId')
  @ApiOperation({ summary: 'Edit a conference hall of a location' })
  async update(
    @Param('locationId', ParseUUIDPipe) locationId: string,
    @Param('hallId', ParseUUIDPipe) hallId: string,
    @Body() body: UpdateConferenceHallDto,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<ConferenceHallView> {
    return this.halls.updateHall(await superAdminPropertyScope(this.prisma, locationId), hallId, body, superAdminActor(auth, getClientMeta(req)));
  }

  // Deletes a hall of the location that was never booked.
  @Delete(':hallId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a conference hall of a location that was never booked' })
  async remove(
    @Param('locationId', ParseUUIDPipe) locationId: string,
    @Param('hallId', ParseUUIDPipe) hallId: string,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<void> {
    return this.halls.deleteHall(await superAdminPropertyScope(this.prisma, locationId), hallId, superAdminActor(auth, getClientMeta(req)));
  }

  // Activates a hall of the location.
  @Post(':hallId/activate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Activate a conference hall of a location' })
  async activate(
    @Param('locationId', ParseUUIDPipe) locationId: string,
    @Param('hallId', ParseUUIDPipe) hallId: string,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<ConferenceHallView> {
    return this.halls.setHallActive(await superAdminPropertyScope(this.prisma, locationId), hallId, true, superAdminActor(auth, getClientMeta(req)));
  }

  // Deactivates a hall of the location.
  @Post(':hallId/deactivate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Deactivate a conference hall of a location' })
  async deactivate(
    @Param('locationId', ParseUUIDPipe) locationId: string,
    @Param('hallId', ParseUUIDPipe) hallId: string,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<ConferenceHallView> {
    return this.halls.setHallActive(await superAdminPropertyScope(this.prisma, locationId), hallId, false, superAdminActor(auth, getClientMeta(req)));
  }
}
