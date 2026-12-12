// Video Tutorials routes (owner request 2026-12-05).
// - /api/v1/video-tutorials: business users with "tutorials.view" (Admin, Manager, Receptionist) read and play published
//   tutorials. The session guard also applies the business's subscription check, so an expired subscription follows the
//   usual renewal restriction. Read-only: there are no business routes that change anything.
// - /api/v1/super-admin/video-tutorials: the Super Admin manages the library (Super Admin session only).
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  type PipeTransform,
} from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  SESSION_COOKIES,
  TUTORIAL_LANGUAGES,
  TUTORIAL_SUBTITLE_MAX_BYTES,
  TUTORIAL_THUMBNAIL_MAX_BYTES,
  TUTORIAL_VIDEO_MAX_BYTES,
  type TutorialLanguage,
  type VideoTutorialCategory,
  type VideoTutorialSummary,
} from '@hms/shared';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentSuperAdmin, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { singleFileUpload } from '../common/http/private-file.js';
import type { UploadedFileInput } from '../guests/documents/file-checks.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { diskFileUpload, type DiskUploadedFile } from './tutorial-files.js';
import { AdminListTutorialsQueryDto, ListTutorialsQueryDto, SaveLanguageDto, SaveTutorialDto } from './video-tutorials.dto.js';
import { VideoTutorialsService, type TutorialAudience } from './video-tutorials.service.js';

// Accepts "en" or "ml" in the address.
@Injectable()
export class LanguagePipe implements PipeTransform<string, TutorialLanguage> {
  // Refuses any other language code.
  transform(value: string): TutorialLanguage {
    if (!(TUTORIAL_LANGUAGES as readonly string[]).includes(value)) throw new BadRequestException(['Choose English (en) or Malayalam (ml).']);
    return value as TutorialLanguage;
  }
}

// Sends a stored tutorial file privately; videos answer byte-range requests (206) so the browser can stream and seek.
export async function sendTutorialFile(
  res: Response,
  opened: Awaited<ReturnType<VideoTutorialsService['video']>>,
): Promise<StreamableFile | undefined> {
  res.set({
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Accept-Ranges': 'bytes',
  });
  if (opened === 'unsatisfiable') {
    res.status(416);
    return undefined;
  }
  res.set('Content-Type', opened.contentType);
  if (opened.range) {
    res.status(206);
    res.set({ 'Content-Range': `bytes ${opened.range.start}-${opened.range.end}/${opened.size}`, 'Content-Length': String(opened.range.end - opened.range.start + 1) });
  } else {
    res.set('Content-Length', String(opened.size));
  }
  return new StreamableFile(opened.stream);
}

// The read routes shared by both audiences.
abstract class TutorialReadRoutes {
  protected abstract readonly audience: TutorialAudience;
  constructor(protected readonly tutorials: VideoTutorialsService) {}

  @Get('categories')
  @ApiOperation({ summary: 'Tutorial categories with their tutorial counts' })
  categories(): Promise<VideoTutorialCategory[]> {
    return this.tutorials.categories(this.audience);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One tutorial' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<VideoTutorialSummary> {
    return this.tutorials.get(this.audience, id);
  }

  @Get(':id/languages')
  @ApiOperation({ summary: 'The language versions of one tutorial' })
  async languages(@Param('id', ParseUUIDPipe) id: string): Promise<VideoTutorialSummary['languages']> {
    return (await this.tutorials.get(this.audience, id)).languages;
  }

  @Get(':id/thumbnail')
  @ApiOperation({ summary: 'The thumbnail image' })
  async thumbnail(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile | undefined> {
    return sendTutorialFile(res, await this.tutorials.thumbnail(this.audience, id));
  }

  @Get(':id/languages/:language/video')
  @ApiOperation({ summary: 'Stream an uploaded video (supports Range requests)' })
  async video(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('language', LanguagePipe) language: TutorialLanguage,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | undefined> {
    return sendTutorialFile(res, await this.tutorials.video(this.audience, id, language, req.get('range')));
  }

  @Get(':id/languages/:language/subtitles')
  @ApiOperation({ summary: 'The WebVTT subtitles of one language' })
  async subtitles(@Param('id', ParseUUIDPipe) id: string, @Param('language', LanguagePipe) language: TutorialLanguage, @Res({ passthrough: true }) res: Response): Promise<StreamableFile | undefined> {
    return sendTutorialFile(res, await this.tutorials.subtitles(this.audience, id, language));
  }
}

// Business users: published tutorials only, read-only.
@ApiTags('video tutorials')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('tutorials.view')
@Controller('video-tutorials')
export class VideoTutorialsController extends TutorialReadRoutes {
  protected readonly audience = 'business' as const;

  constructor(tutorials: VideoTutorialsService) {
    super(tutorials);
  }

  @Get()
  @ApiOperation({ summary: 'Published tutorials, with search, category, and language filters' })
  list(@Query() query: ListTutorialsQueryDto): Promise<VideoTutorialSummary[]> {
    return this.tutorials.list('business', query);
  }
}

// The Super Admin's tutorial library.
@ApiTags('super-admin video tutorials')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/video-tutorials')
export class SuperAdminVideoTutorialsController extends TutorialReadRoutes {
  protected readonly audience = 'super-admin' as const;

  constructor(tutorials: VideoTutorialsService) {
    super(tutorials);
  }

  @Get()
  @ApiOperation({ summary: 'All tutorials (published and unpublished), with filters' })
  list(@Query() query: AdminListTutorialsQueryDto): Promise<VideoTutorialSummary[]> {
    return this.tutorials.list('super-admin', query);
  }

  @Post()
  @ApiOperation({ summary: 'Add a tutorial (unpublished)' })
  create(@Body() body: SaveTutorialDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<VideoTutorialSummary> {
    return this.tutorials.create(body, superAdminActor(auth, getClientMeta(req)));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a tutorial’s details' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: SaveTutorialDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<VideoTutorialSummary> {
    return this.tutorials.update(id, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a tutorial (hidden at once, files removed, record kept for the audit trail)' })
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    await this.tutorials.remove(id, superAdminActor(auth, getClientMeta(req)));
  }

  @Patch(':id/publish')
  @ApiOperation({ summary: 'Publish (needs at least one language version)' })
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<VideoTutorialSummary> {
    return this.tutorials.setPublished(id, true, superAdminActor(auth, getClientMeta(req)));
  }

  @Patch(':id/unpublish')
  @ApiOperation({ summary: 'Unpublish' })
  unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<VideoTutorialSummary> {
    return this.tutorials.setPublished(id, false, superAdminActor(auth, getClientMeta(req)));
  }

  @Put(':id/thumbnail')
  @UseInterceptors(singleFileUpload('file', TUTORIAL_THUMBNAIL_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: 'Upload the thumbnail (JPG or PNG, up to 2 MB)' })
  setThumbnail(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: UploadedFileInput | undefined, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<VideoTutorialSummary> {
    return this.tutorials.setThumbnail(id, file, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete(':id/thumbnail')
  @ApiOperation({ summary: 'Remove the thumbnail' })
  removeThumbnail(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<VideoTutorialSummary> {
    return this.tutorials.removeThumbnail(id, superAdminActor(auth, getClientMeta(req)));
  }

  @Put(':id/languages/:language')
  @UseInterceptors(diskFileUpload('file', TUTORIAL_VIDEO_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' }, videoUrl: { type: 'string' }, durationSeconds: { type: 'integer' } },
    },
  })
  @ApiOperation({ summary: 'Add or replace one language version: upload an MP4/WebM (up to 500 MB) or give an https link; set the duration' })
  saveLanguage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('language', LanguagePipe) language: TutorialLanguage,
    @Body() body: SaveLanguageDto,
    @UploadedFile() file: DiskUploadedFile | undefined,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<VideoTutorialSummary> {
    return this.tutorials.saveLanguage(id, language, body, file, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete(':id/languages/:language')
  @ApiOperation({ summary: 'Remove one language version with its files' })
  removeLanguage(@Param('id', ParseUUIDPipe) id: string, @Param('language', LanguagePipe) language: TutorialLanguage, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<VideoTutorialSummary> {
    return this.tutorials.removeLanguage(id, language, superAdminActor(auth, getClientMeta(req)));
  }

  @Put(':id/languages/:language/subtitles')
  @UseInterceptors(singleFileUpload('file', TUTORIAL_SUBTITLE_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: 'Upload subtitles (WebVTT or SubRip, UTF-8, up to 1 MB)' })
  setSubtitles(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('language', LanguagePipe) language: TutorialLanguage,
    @UploadedFile() file: UploadedFileInput | undefined,
    @CurrentSuperAdmin() auth: SuperAdminAuthContext,
    @Req() req: Request,
  ): Promise<VideoTutorialSummary> {
    return this.tutorials.setSubtitles(id, language, file, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete(':id/languages/:language/subtitles')
  @ApiOperation({ summary: 'Remove the subtitles of one language' })
  removeSubtitles(@Param('id', ParseUUIDPipe) id: string, @Param('language', LanguagePipe) language: TutorialLanguage, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<VideoTutorialSummary> {
    return this.tutorials.removeSubtitles(id, language, superAdminActor(auth, getClientMeta(req)));
  }
}
