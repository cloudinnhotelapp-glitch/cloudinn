// Routes of the hotel website builder (owner request 2026-11-29 "Create Website").
// /api/v1/website: the signed-in Admin's own website ("website.manage"); no route takes a business or website id, so an
// Admin cannot reach another business's website by changing an address. Images are addressed by id and checked against
// the session's business.
// /api/v1/public/websites/:slug: the published website for visitors (no sign-in); only published websites of active
// businesses, and only the images they use.
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { SESSION_COOKIES, WEBSITE_IMAGE_MAX_BYTES, type PublicWebsite, type WebsiteFileView, type WebsiteView } from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../common/http/private-file.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { SaveWebsiteDto, UploadWebsiteFileDto } from './dto/website.dto.js';
import { WebsiteService } from './website.service.js';

// Website addresses as they appear in public routes (anything else is simply not found).
const SLUG_PARAM = /^[a-z0-9-]{1,63}$/;

// The signed-in Admin's website.
@ApiTags('website')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('website.manage')
@Controller('website')
export class WebsiteController {
  constructor(private readonly website: WebsiteService) {}

  @Get()
  @ApiOperation({ summary: "The business's website (filled in from its details before the first save)" })
  view(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<WebsiteView> {
    return this.website.view(auth);
  }

  @Put()
  @ApiOperation({ summary: 'Save the website draft' })
  save(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: SaveWebsiteDto, @Req() req: Request): Promise<WebsiteView> {
    return this.website.save(auth, body, getClientMeta(req));
  }

  @Post('publish')
  @ApiOperation({ summary: 'Publish the saved draft' })
  publish(@CurrentBusinessUser() auth: BusinessAuthContext, @Req() req: Request): Promise<WebsiteView> {
    return this.website.publish(auth, getClientMeta(req));
  }

  @Post('unpublish')
  @ApiOperation({ summary: 'Take the website offline' })
  unpublish(@CurrentBusinessUser() auth: BusinessAuthContext, @Req() req: Request): Promise<WebsiteView> {
    return this.website.unpublish(auth, getClientMeta(req));
  }

  @Get('preview')
  @ApiOperation({ summary: 'The website as the saved draft would show it' })
  preview(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<PublicWebsite> {
    return this.website.preview(auth);
  }

  // Uploads one image (multipart field "image", with the field "kind").
  @Post('files')
  @UseInterceptors(singleFileUpload('image', WEBSITE_IMAGE_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a website image' })
  upload(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: UploadWebsiteFileDto, @UploadedFile() file: UploadedFileInput | undefined, @Req() req: Request): Promise<WebsiteFileView> {
    return this.website.upload(auth, body.kind, file, getClientMeta(req));
  }

  @Get('files/:fileId')
  @ApiOperation({ summary: 'View an image of the website' })
  async file(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('fileId', ParseUUIDPipe) fileId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.website.file(auth, fileId), 'inline');
  }
}

// Published hotel websites, for visitors.
@ApiTags('public websites')
@Controller('public/websites')
export class PublicWebsiteController {
  constructor(private readonly website: WebsiteService) {}

  @Get(':slug')
  @ApiOperation({ summary: 'A published hotel website' })
  site(@Param('slug') slug: string): Promise<PublicWebsite> {
    return this.website.publicSite(checkSlug(slug));
  }

  @Get(':slug/files/:fileId')
  @ApiOperation({ summary: 'An image of a published hotel website' })
  async file(@Param('slug') slug: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.website.publicFile(checkSlug(slug), fileId), 'inline');
  }
}

// Lower-cases an address from the URL; one that cannot be a website address is not found.
function checkSlug(slug: string): string {
  const value = slug.toLowerCase();
  return SLUG_PARAM.test(value) ? value : '\u0000';
}
