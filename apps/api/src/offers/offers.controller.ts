// Guest offers (owner request 2026-12-07):
// - /api/v1/offers: the business's offers ("offers.view"), adding and deleting them ("offers.manage"), their images, and
//   each offer's tracking list, its "sent" record, and sending it straight to a guest on WhatsApp ("offers.send"). The business comes from the session.
// - /api/v1/public/offers/:token: the offer's public page and image, without signing in (the token is the key), for the
//   guest and WhatsApp's link preview. Rate-limited per IP.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { OFFER_IMAGE_MAX_BYTES, OFFER_PREVIEW_MAX_BYTES, SESSION_COOKIES, type GuestOfferSummary, type OfferAudienceList, type OfferRecipientList, type OfferRecipientRow, type PublicOffer } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../common/http/private-file.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { CreateOfferDto, OfferRecipientsQueryDto } from './offers.dto.js';
import { OffersService } from './offers.service.js';

@ApiTags('offers')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('offers.view')
@Controller('offers')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Get()
  @ApiOperation({ summary: 'List the offers with their sent and not-sent counts' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<GuestOfferSummary[]> {
    return this.offers.list(auth);
  }

  @Post()
  @RequirePermissions('offers.manage')
  @UseInterceptors(singleFileUpload('image', OFFER_IMAGE_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Add an offer (image, title, description)' })
  create(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: CreateOfferDto, @UploadedFile() file: UploadedFileInput | undefined, @Req() req: Request): Promise<GuestOfferSummary> {
    return this.offers.create(auth, body, file, getClientMeta(req));
  }

  @Get('audience')
  @RequirePermissions('offers.manage')
  @ApiOperation({ summary: 'The guests a new offer can be sent to (agreed to offers, with a usable number)' })
  audience(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: OfferRecipientsQueryDto): Promise<OfferAudienceList> {
    return this.offers.audienceList(auth, query);
  }

  @Get(':offerId/image')
  @ApiOperation({ summary: "View an offer's image" })
  async image(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('offerId', ParseUUIDPipe) offerId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.offers.image(auth, offerId), 'inline');
  }

  @Put(':offerId/preview')
  @HttpCode(204)
  @RequirePermissions('offers.manage')
  @UseInterceptors(singleFileUpload('image', OFFER_PREVIEW_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: "Save the small JPG copy WhatsApp shows as the offer link's preview" })
  async preview(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('offerId', ParseUUIDPipe) offerId: string, @UploadedFile() file: UploadedFileInput | undefined, @Req() req: Request): Promise<void> {
    await this.offers.savePreview(auth, offerId, file, getClientMeta(req));
  }

  @Delete(':offerId')
  @HttpCode(204)
  @RequirePermissions('offers.manage')
  @ApiOperation({ summary: 'Delete an offer (its public page stops working; tracking is kept)' })
  async remove(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('offerId', ParseUUIDPipe) offerId: string, @Req() req: Request): Promise<void> {
    await this.offers.remove(auth, offerId, getClientMeta(req));
  }

  @Get(':offerId/recipients')
  @RequirePermissions('offers.send')
  @ApiOperation({ summary: 'The guests who agreed to offers, with who was sent this offer (filter ALL, UNSENT, SENT)' })
  recipients(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('offerId', ParseUUIDPipe) offerId: string, @Query() query: OfferRecipientsQueryDto): Promise<OfferRecipientList> {
    return this.offers.recipients(auth, offerId, query);
  }

  @Post(':offerId/recipients/:guestId/whatsapp')
  @HttpCode(200)
  @RequirePermissions('offers.send')
  @ApiOperation({ summary: 'Send the offer, with its picture, straight to the guest on WhatsApp (needs WhatsApp Business set up)' })
  sendDirect(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('offerId', ParseUUIDPipe) offerId: string, @Param('guestId', ParseUUIDPipe) guestId: string, @Req() req: Request): Promise<OfferRecipientRow> {
    return this.offers.sendDirect(auth, offerId, guestId, getClientMeta(req));
  }

  @Post(':offerId/recipients/:guestId/sent')
  @HttpCode(200)
  @RequirePermissions('offers.send')
  @ApiOperation({ summary: 'Record that WhatsApp was opened with the offer for a guest (click to chat)' })
  sent(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('offerId', ParseUUIDPipe) offerId: string, @Param('guestId', ParseUUIDPipe) guestId: string, @Req() req: Request): Promise<OfferRecipientRow> {
    return this.offers.markSent(auth, offerId, guestId, getClientMeta(req));
  }
}

@ApiTags('public offers')
@UseGuards(ThrottlerGuard)
@Controller('public/offers')
export class PublicOffersController {
  constructor(private readonly offers: OffersService) {}

  @Get(':token')
  @ApiOperation({ summary: "An offer's public page" })
  page(@Param('token') token: string): Promise<PublicOffer> {
    return this.offers.publicOffer(token);
  }

  @Get(':token/image')
  @ApiOperation({ summary: "An offer's image (for its page)" })
  async image(@Param('token') token: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.offers.publicImage(token), 'inline');
  }

  @Get(':token/preview')
  @ApiOperation({ summary: "An offer's small picture for WhatsApp's link preview (the image itself when there is none)" })
  async preview(@Param('token') token: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.offers.publicPreview(token), 'inline');
  }
}
