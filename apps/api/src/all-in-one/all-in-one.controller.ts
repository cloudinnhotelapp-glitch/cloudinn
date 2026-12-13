// Routes of the All-in-One QR builder (owner request 2026-12-10).
// /api/v1/all-in-one: the signed-in Admin's own page (its own permission "allInOne.manage", apart from the website since 2026-12-13); no route takes a business
// or page id, so an Admin cannot reach another business's page by changing an address. Images are addressed by id and
// checked against the session's business.
// /api/v1/public/all-in-one/:slug: the published page for visitors (no sign-in): the page, its logo, and its contact card.
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { SESSION_COOKIES, WEBSITE_IMAGE_MAX_BYTES, type AllInOneView, type PublicAllInOne } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../common/http/private-file.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { SaveAllInOneDto } from './all-in-one.dto.js';
import { AllInOneService } from './all-in-one.service.js';

const SLUG_PARAM = /^[a-z0-9-]{1,63}$/;

@ApiTags('all-in-one')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('allInOne.manage')
@Controller('all-in-one')
export class AllInOneController {
  constructor(private readonly pages: AllInOneService) {}

  @Get()
  @ApiOperation({ summary: "The business's All-in-One page (filled in from its details before the first save)" })
  view(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<AllInOneView> {
    return this.pages.view(auth);
  }

  @Put()
  @ApiOperation({ summary: 'Save the All-in-One page draft' })
  save(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SaveAllInOneDto, @Req() req: Request): Promise<AllInOneView> {
    return this.pages.save(auth, body, getClientMeta(req));
  }

  @Post('publish')
  @ApiOperation({ summary: 'Publish the saved draft (the public link starts working)' })
  publish(@CurrentBusinessUser() auth: BusinessAuthContext, @Req() req: Request): Promise<AllInOneView> {
    return this.pages.publish(auth, getClientMeta(req));
  }

  @Post('unpublish')
  @ApiOperation({ summary: 'Take the All-in-One page offline' })
  unpublish(@CurrentBusinessUser() auth: BusinessAuthContext, @Req() req: Request): Promise<AllInOneView> {
    return this.pages.unpublish(auth, getClientMeta(req));
  }

  // Uploads the logo (multipart field "image").
  @Post('files')
  @UseInterceptors(singleFileUpload('image', WEBSITE_IMAGE_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload the logo of the All-in-One page' })
  upload(@CurrentBusinessUser() auth: BusinessAuthContext, @UploadedFile() file: UploadedFileInput | undefined, @Req() req: Request): Promise<AllInOneView['files'][number]> {
    return this.pages.upload(auth, file, getClientMeta(req));
  }

  @Get('files/:fileId')
  @ApiOperation({ summary: 'View an image of the All-in-One page' })
  async file(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('fileId', ParseUUIDPipe) fileId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.pages.file(auth, fileId), 'inline');
  }
}

@ApiTags('public all-in-one')
@Controller('public/all-in-one')
export class PublicAllInOneController {
  constructor(private readonly pages: AllInOneService) {}

  @Get(':slug')
  @ApiOperation({ summary: 'A published All-in-One page' })
  page(@Param('slug') slug: string): Promise<PublicAllInOne> {
    return this.pages.publicPage(checkSlug(slug));
  }

  @Get(':slug/files/:fileId')
  @ApiOperation({ summary: 'The logo of a published All-in-One page' })
  async file(@Param('slug') slug: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.pages.publicFile(checkSlug(slug), fileId), 'inline');
  }

  // "Save contact": the business as a contact card (vCard).
  @Get(':slug/contact.vcf')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'The business of a published All-in-One page as a contact card (vCard)' })
  async contact(@Param('slug') slug: string, @Res({ passthrough: true }) res: Response): Promise<string> {
    const card = await this.pages.contactCard(checkSlug(slug));
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${card.fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    return card.content;
  }
}

function checkSlug(slug: string): string {
  const value = slug.toLowerCase();
  return SLUG_PARAM.test(value) ? value : '\u0000';
}
