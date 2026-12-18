// HTTP endpoints of the Google Business Profile integration (owner request 2026-12-11).
// - /api/v1/google-business/*: the business app. Viewing needs "googleBusiness.view" (Admin, Manager); anything that
//   connects, maps, or changes something on Google needs "googleBusiness.manage" (Admin). No route takes a business id,
//   and location-level routes use the session's active location, so one business cannot reach another's Google data.
// - /api/v1/public/google-business/oauth/callback: where Google sends the browser after consent (no session cookie
//   arrives here, because session cookies are SameSite=strict); the business app then completes the connection.
// - /api/v1/public/google-business/pubsub: Google Pub/Sub push (OIDC-verified).
// - /api/v1/super-admin/google-business/overview: monitoring for the Super Admin (no tokens, no review content).
import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  GOOGLE_PHOTO_MAX_BYTES,
  SESSION_COOKIES,
  type GoogleAccountOption,
  type GoogleAvailableLocation,
  type GoogleBusinessMonitor,
  type GoogleBusinessStatus,
  type GoogleHours,
  type GoogleLodgingView,
  type GoogleMapsView,
  type GoogleMediaRow,
  type GoogleNotificationPreferences,
  type GoogleNotificationRow,
  type GooglePerformanceView,
  type GooglePostRow,
  type GoogleProfile,
  type GoogleReviewHistoryRow,
  type GoogleReviewList,
  type GoogleReviewRow,
  type Paginated,
} from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { singleFileUpload } from '../common/http/private-file.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import {
  AvailableLocationsQueryDto,
  CompleteOAuthDto,
  MapLocationDto,
  NotificationListQueryDto,
  NotificationPreferencesDto,
  PerformanceQueryDto,
  ReplyDto,
  ReviewListQueryDto,
  SaveHoursDto,
  SaveLodgingDto,
  SavePostDto,
  UpdateProfileDto,
  UploadMediaDto,
} from './google-business.dto.js';
import { GoogleConnectionService } from './google-connection.service.js';
import { GoogleContentService } from './google-content.service.js';
import { GoogleProfileService } from './google-profile.service.js';
import { GoogleSyncService } from './google-sync.service.js';

type Profile = GoogleProfile & { stale: string | null };
type Listing<T> = { items: T[]; syncedAt: string | null };

@ApiTags('google business profile')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('googleBusiness.view')
@Controller('google-business')
export class GoogleBusinessController {
  constructor(
    private readonly connection: GoogleConnectionService,
    private readonly profile: GoogleProfileService,
    private readonly content: GoogleContentService,
    private readonly sync: GoogleSyncService,
  ) {}

  // ───────────── Connection and locations ─────────────

  @Get('status')
  @ApiOperation({ summary: 'Connection status, mapped locations, and unread notifications' })
  status(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GoogleBusinessStatus> {
    return this.connection.status(auth);
  }

  @Post('connect')
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Start connecting a Google account (returns the Google consent address)' })
  connect(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<{ url: string }> {
    return this.connection.start(auth);
  }

  @Post('oauth/complete')
  @HttpCode(200)
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Finish connecting after Google sent the browser back' })
  complete(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: CompleteOAuthDto, @Req() req: Request): Promise<GoogleBusinessStatus> {
    return this.connection.complete(auth, body.ref, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('disconnect')
  @HttpCode(200)
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Disconnect the Google account (revokes access; keeps history)' })
  disconnect(@CurrentBusinessUser() auth: BusinessAuthContext, @Req() req: Request): Promise<GoogleBusinessStatus> {
    return this.connection.disconnect(auth, businessUserActor(auth, getClientMeta(req)));
  }

  @Get('accounts')
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Google Business Profile accounts the connected Google user can manage' })
  accounts(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GoogleAccountOption[]> {
    return this.connection.accounts(auth.businessId);
  }

  @Get('available-locations')
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Locations of a Google account, for linking to CloudMyHotel locations' })
  availableLocations(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: AvailableLocationsQueryDto): Promise<GoogleAvailableLocation[]> {
    return this.connection.availableLocations(auth.businessId, query.account);
  }

  @Post('locations')
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Link a Google location to a CloudMyHotel location' })
  map(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: MapLocationDto, @Req() req: Request): Promise<GoogleBusinessStatus> {
    return this.connection.map(auth, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('locations/:mappingId')
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Unlink a Google location (reply and post history is kept)' })
  unmap(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('mappingId', ParseUUIDPipe) mappingId: string, @Req() req: Request): Promise<GoogleBusinessStatus> {
    return this.connection.unmap(auth, mappingId, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('sync')
  @HttpCode(200)
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Synchronize the active location with Google now' })
  syncNow(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<{ ok: boolean; message: string }> {
    return this.sync.manualSync(auth);
  }

  // ───────────── Business profile, maps, hours, hotel information ─────────────

  @Get('profile')
  @RequireActiveLocation()
  @ApiOperation({ summary: 'The Google Business Profile of the active location' })
  getProfile(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<Profile> {
    return this.profile.profile(auth);
  }

  @Patch('profile')
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Update the Google Business Profile (validateOnly checks without saving)' })
  updateProfile(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: UpdateProfileDto, @Req() req: Request): Promise<Profile & { validated?: boolean }> {
    return this.profile.updateProfile(auth, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Get('maps')
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Google Maps details of the active location' })
  maps(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GoogleMapsView> {
    return this.profile.maps(auth);
  }

  @Post('maps/refresh')
  @HttpCode(200)
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Read the Google Maps details again from Google' })
  refreshMaps(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GoogleMapsView> {
    return this.profile.refreshMaps(auth);
  }

  @Get('hours')
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Opening hours, special days, and open status on Google' })
  hours(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GoogleHours & { syncedAt: string }> {
    return this.profile.hours(auth);
  }

  @Patch('hours')
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Save opening hours, special days, and open status on Google' })
  saveHours(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SaveHoursDto, @Req() req: Request): Promise<GoogleHours & { syncedAt: string }> {
    return this.profile.saveHours(auth, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Get('lodging')
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Hotel information (Google lodging attributes)' })
  lodging(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GoogleLodgingView> {
    return this.profile.lodging(auth);
  }

  @Patch('lodging')
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Save the check-in and check-out times on Google' })
  saveLodging(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SaveLodgingDto, @Req() req: Request): Promise<GoogleLodgingView> {
    return this.profile.saveLodging(auth, body, businessUserActor(auth, getClientMeta(req)));
  }

  // ───────────── Reviews ─────────────

  @Get('reviews')
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Google reviews of the active location (filters, search, pages)' })
  reviews(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: ReviewListQueryDto): Promise<GoogleReviewList> {
    return this.content.reviews(auth, query);
  }

  @Post('reviews/refresh')
  @HttpCode(200)
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Read the reviews again from Google' })
  refreshReviews(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GoogleReviewList> {
    return this.content.refreshReviews(auth);
  }

  @Put('reviews/:reviewId/reply')
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Post or update the reply to a review (sent only when the Admin confirms)' })
  reply(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('reviewId', ParseUUIDPipe) reviewId: string, @Body() body: ReplyDto, @Req() req: Request): Promise<GoogleReviewRow> {
    return this.content.reply(auth, reviewId, body.comment, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('reviews/:reviewId/reply')
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Delete the reply to a review' })
  deleteReply(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('reviewId', ParseUUIDPipe) reviewId: string, @Req() req: Request): Promise<GoogleReviewRow> {
    return this.content.deleteReply(auth, reviewId, businessUserActor(auth, getClientMeta(req)));
  }

  @Get('reviews/:reviewId/history')
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Reply history of a review' })
  replyHistory(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('reviewId', ParseUUIDPipe) reviewId: string): Promise<GoogleReviewHistoryRow[]> {
    return this.content.replyHistory(auth, reviewId);
  }

  // ───────────── Photos ─────────────

  @Get('media')
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Photos and videos of the active location on Google' })
  media(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<Listing<GoogleMediaRow>> {
    return this.content.media(auth);
  }

  @Post('media/refresh')
  @HttpCode(200)
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Read the photos again from Google' })
  refreshMedia(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<Listing<GoogleMediaRow>> {
    return this.content.refreshMedia(auth);
  }

  // Multipart: "file" (JPEG or PNG), "category", optional "description".
  @Post('media')
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @UseInterceptors(singleFileUpload('file', GOOGLE_PHOTO_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a photo to Google' })
  upload(@CurrentBusinessUser() auth: BusinessAuthContext, @UploadedFile() file: UploadedFileInput | undefined, @Body() body: UploadMediaDto, @Req() req: Request): Promise<GoogleMediaRow> {
    return this.content.upload(auth, file, body.category, body.description ?? null, businessUserActor(auth, getClientMeta(req)));
  }

  // ───────────── Posts ─────────────

  @Get('posts')
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Google posts of the active location' })
  posts(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<Listing<GooglePostRow>> {
    return this.content.posts(auth);
  }

  @Post('posts/refresh')
  @HttpCode(200)
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Read the posts again from Google' })
  refreshPosts(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<Listing<GooglePostRow>> {
    return this.content.refreshPosts(auth);
  }

  @Post('posts')
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Publish a post on Google (after the Admin confirmed the preview)' })
  createPost(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SavePostDto, @Req() req: Request): Promise<GooglePostRow> {
    return this.content.createPost(auth, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Patch('posts/:postId')
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Update a post on Google' })
  updatePost(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('postId', ParseUUIDPipe) postId: string, @Body() body: SavePostDto, @Req() req: Request): Promise<GooglePostRow> {
    return this.content.updatePost(auth, postId, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('posts/:postId')
  @RequireActiveLocation()
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Delete a post from Google (kept in CloudMyHotel history)' })
  deletePost(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('postId', ParseUUIDPipe) postId: string, @Req() req: Request): Promise<GooglePostRow> {
    return this.content.deletePost(auth, postId, businessUserActor(auth, getClientMeta(req)));
  }

  // ───────────── Performance ─────────────

  @Get('performance')
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Performance figures Google reported for the active location' })
  performance(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: PerformanceQueryDto): Promise<GooglePerformanceView> {
    return this.sync.performance(auth, query);
  }

  @Post('performance/refresh')
  @HttpCode(200)
  @RequireActiveLocation()
  @ApiOperation({ summary: 'Read the performance figures again from Google' })
  refreshPerformance(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: PerformanceQueryDto): Promise<GooglePerformanceView> {
    return this.sync.refreshPerformance(auth, query);
  }

  // ───────────── Notifications ─────────────

  @Get('notifications')
  @ApiOperation({ summary: 'Google notifications of the business' })
  notifications(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: NotificationListQueryDto): Promise<Paginated<GoogleNotificationRow>> {
    return this.sync.notifications(auth, query);
  }

  @Post('notifications/read-all')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark every notification as read' })
  async readAll(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<void> {
    await this.sync.markRead(auth, 'all');
  }

  @Post('notifications/:id/read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark a notification as read' })
  async read(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.sync.markRead(auth, id);
  }

  @Get('notification-preferences')
  @ApiOperation({ summary: 'Which Google notifications the business wants' })
  preferences(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GoogleNotificationPreferences> {
    return this.connection.preferences(auth.businessId);
  }

  @Put('notification-preferences')
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Choose which Google notifications the business wants' })
  savePreferences(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: NotificationPreferencesDto, @Req() req: Request): Promise<GoogleNotificationPreferences> {
    return this.connection.savePreferences(auth.businessId, body.types, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('notifications/subscribe')
  @HttpCode(200)
  @RequirePermissions('googleBusiness.manage')
  @ApiOperation({ summary: 'Register the Pub/Sub topic with Google for the connected accounts' })
  subscribe(@CurrentBusinessUser() auth: BusinessAuthContext, @Req() req: Request): Promise<GoogleBusinessStatus['connection']> {
    return this.connection.registerNotifications(auth.businessId, businessUserActor(auth, getClientMeta(req)));
  }
}

@ApiTags('public google business profile')
@Controller('public/google-business')
export class PublicGoogleBusinessController {
  constructor(
    private readonly connection: GoogleConnectionService,
    private readonly sync: GoogleSyncService,
  ) {}

  @Get('oauth/callback')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Google OAuth redirect target (sends the browser back to the business app)' })
  async callback(@Query() query: Record<string, unknown>, @Res() res: Response): Promise<void> {
    const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 2048) : undefined);
    const target = await this.connection.callback({ code: text(query.code), state: text(query.state), error: text(query.error) });
    // Not a 302: a redirect chain that started on Google is cross-site, so the browser would not send CloudMyHotel's
    // SameSite=Strict session cookie to the settings page and the Admin would land on the sign-in page. This small page
    // (served on CloudMyHotel's own address when GOOGLE_REDIRECT_URI points at the web app) moves on by itself, which the
    // browser treats as a same-site navigation. The target is always CloudMyHotel's own settings page.
    const safe = target.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    res
      .status(200)
      .set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
      .type('html')
      .send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${safe}"><title>CloudMyHotel</title></head><body><p>Returning to CloudMyHotel… <a id="continue" href="${safe}">Continue</a></p></body></html>`);
  }

  @Post('pubsub')
  @HttpCode(204)
  @ApiOperation({ summary: 'Google Pub/Sub push endpoint (OIDC-verified)' })
  async pubsub(@Headers('authorization') authorization: string | undefined, @Body() body: unknown): Promise<void> {
    await this.sync.receivePush(authorization, (body && typeof body === 'object' ? body : {}) as Parameters<GoogleSyncService['receivePush']>[1]);
  }
}

@ApiTags('super-admin google business profile')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/google-business')
export class SuperAdminGoogleBusinessController {
  constructor(private readonly sync: GoogleSyncService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Google Business Profile integration health across businesses (no tokens)' })
  overview(): Promise<GoogleBusinessMonitor> {
    return this.sync.monitor();
  }
}
