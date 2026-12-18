// Channel Manager routes (owner request 2026-12-18).
// - /channel-manager/*: the business's dashboard and settings ("channels.view" to look, "channels.manage" to change);
//   writes need the CSRF header like every business-app write.
// - /public/channels/:id/webhook: bookings from a channel, signed with the channel's secret over the exact bytes sent
//   (no session; the signature is the authentication).
// - /public/booking/:id/*: the hotel website's availability and booking form (rate limited per IP).
import { Body, Controller, Delete, Get, Headers, HttpCode, Module, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, UseGuards, type RawBodyRequest } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  CHANNEL_SIGNATURE_HEADER,
  SESSION_COOKIES,
  type BookingChannelView,
  type BookingChannelWithSecret,
  type ChannelBookingRow,
  type ChannelEventRow,
  type ChannelOverview,
  type ChannelSyncJobRow,
  type ChannelSyncLogRow,
  type ChannelWebhookResult,
  type OnlineAvailability,
  type PublicBookingAvailability,
} from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { AvailabilityModule } from '../availability/availability.module.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { BookingChannelsService } from './booking-channels.service.js';
import { ChannelBookingService } from './channel-booking.service.js';
import { ChannelInventoryService } from './channel-inventory.service.js';
import { ChannelSyncService } from './channel-sync.service.js';
import { AvailabilityRangeQueryDto, MoveRoomsDto, OverviewQueryDto, PublicAvailabilityQueryDto, PublicBookingDto, SaveChannelDto } from './dto/channel-manager.dto.js';

@ApiTags('channel manager')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@Controller('channel-manager')
export class ChannelManagerController {
  constructor(
    private readonly inventory: ChannelInventoryService,
    private readonly channels: BookingChannelsService,
    private readonly sync: ChannelSyncService,
  ) {}

  @Get('overview')
  @RequirePermissions('channels.view')
  @ApiOperation({ summary: 'Every room’s state on one night, by online and direct pool' })
  overview(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: OverviewQueryDto): Promise<ChannelOverview> {
    return this.inventory.overview(businessPropertyScope(auth), query.date);
  }

  @Get('availability')
  @RequirePermissions('channels.view')
  @ApiOperation({ summary: 'Free online rooms per room type and night (what channels are sent)' })
  availability(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: AvailabilityRangeQueryDto): Promise<OnlineAvailability> {
    return this.inventory.onlineAvailability(businessPropertyScope(auth), query.from, query.to);
  }

  @Put('allocation')
  @RequirePermissions('channels.manage')
  @ApiOperation({ summary: 'Move rooms to the online or direct pool (bookings are never changed)' })
  move(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: MoveRoomsDto, @Req() req: Request): Promise<{ moved: number; withBookings: number }> {
    return this.inventory.moveRooms(businessPropertyScope(auth), body.roomIds, body.pool, businessUserActor(auth, getClientMeta(req)));
  }

  @Get('channels')
  @RequirePermissions('channels.view')
  @ApiOperation({ summary: 'Booking channels of the location' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<BookingChannelView[]> {
    return this.channels.list(businessPropertyScope(auth));
  }

  @Post('channels')
  @RequirePermissions('channels.manage')
  @ApiOperation({ summary: 'Add a channel (its secret is shown once)' })
  create(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SaveChannelDto, @Req() req: Request): Promise<BookingChannelWithSecret> {
    return this.channels.create(businessPropertyScope(auth), body, businessUserActor(auth, getClientMeta(req)));
  }

  @Put('channels/:id')
  @RequirePermissions('channels.manage')
  @ApiOperation({ summary: 'Edit a channel' })
  update(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() body: SaveChannelDto, @Req() req: Request): Promise<BookingChannelView> {
    return this.channels.update(businessPropertyScope(auth), id, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('channels/:id/secret')
  @RequirePermissions('channels.manage')
  @ApiOperation({ summary: 'Replace the channel’s secret (shown once)' })
  rotate(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<BookingChannelWithSecret> {
    return this.channels.rotateSecret(businessPropertyScope(auth), id, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('channels/:id')
  @HttpCode(204)
  @RequirePermissions('channels.manage')
  @ApiOperation({ summary: 'Remove a channel (its bookings and logs are kept)' })
  archive(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<void> {
    return this.channels.archive(businessPropertyScope(auth), id, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('channels/:id/sync')
  @RequirePermissions('channels.manage')
  @ApiOperation({ summary: 'Send the channel the whole availability window now' })
  syncNow(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string): Promise<{ jobId: string }> {
    return this.sync.syncNow(businessPropertyScope(auth), id);
  }

  @Get('bookings')
  @RequirePermissions('channels.view')
  @ApiOperation({ summary: 'Latest bookings received from channels' })
  bookings(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<ChannelBookingRow[]> {
    return this.channels.bookings(businessPropertyScope(auth));
  }

  @Get('events')
  @RequirePermissions('channels.view')
  @ApiOperation({ summary: 'Latest webhook events received from channels' })
  events(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<ChannelEventRow[]> {
    return this.channels.events(businessPropertyScope(auth));
  }

  @Get('sync-jobs')
  @RequirePermissions('channels.view')
  @ApiOperation({ summary: 'Latest availability pushes to channels' })
  syncJobs(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<ChannelSyncJobRow[]> {
    return this.channels.syncJobs(businessPropertyScope(auth));
  }

  @Get('sync-logs')
  @RequirePermissions('channels.view')
  @ApiOperation({ summary: 'Latest attempts of availability pushes' })
  syncLogs(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<ChannelSyncLogRow[]> {
    return this.channels.syncLogs(businessPropertyScope(auth));
  }

  @Post('sync-jobs/:id/retry')
  @HttpCode(204)
  @RequirePermissions('channels.manage')
  @ApiOperation({ summary: 'Retry a failed availability push' })
  retry(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.sync.retry(businessPropertyScope(auth), id);
  }
}

@ApiTags('public channel webhook')
@Controller('public/channels')
export class ChannelWebhookController {
  constructor(private readonly bookings: ChannelBookingService) {}

  @Post(':channelId/webhook')
  @ApiOperation({ summary: 'Booking created, changed, or cancelled on a channel (HMAC-SHA256 signed body)' })
  async webhook(
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers(CHANNEL_SIGNATURE_HEADER) signature: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChannelWebhookResult> {
    const { status, body } = await this.bookings.receiveWebhook(channelId, req.rawBody, signature);
    res.status(status);
    return body;
  }
}

@ApiTags('public website booking')
@UseGuards(ThrottlerGuard)
@Controller('public/booking')
export class PublicBookingController {
  constructor(private readonly bookings: ChannelBookingService) {}

  @Get(':channelId/availability')
  @ApiOperation({ summary: 'Room types with free online rooms for the dates (hotel website)' })
  availability(@Param('channelId', ParseUUIDPipe) channelId: string, @Query() query: PublicAvailabilityQueryDto): Promise<PublicBookingAvailability> {
    return this.bookings.websiteAvailability(channelId, query.checkInDate, query.checkOutDate);
  }

  @Post(':channelId/reservations')
  @ApiOperation({ summary: 'Book on the hotel website (send an Idempotency-Key header so a repeated submit books once)' })
  async book(
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Body() body: PublicBookingDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChannelWebhookResult> {
    const { status, body: result } = await this.bookings.bookFromWebsite(channelId, body, idempotencyKey);
    res.status(status);
    return result;
  }
}

@Module({
  imports: [AvailabilityModule],
  controllers: [ChannelManagerController, ChannelWebhookController, PublicBookingController],
  providers: [ChannelInventoryService, ChannelBookingService, BookingChannelsService, ChannelSyncService],
  exports: [ChannelInventoryService, ChannelSyncService],
})
export class ChannelManagerModule {}
