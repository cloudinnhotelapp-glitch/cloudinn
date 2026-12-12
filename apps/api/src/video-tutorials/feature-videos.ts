// Feature videos of the public reseller landing page (owner request 2026-12-10: "click on one box display video in this
// section show main features of this web and their video", then "based on these add videos for that"). The page shows
// the six main features (LANDING_FEATURES); each plays one published Help Center tutorial, chosen by the Super Admin.
// Until a choice is saved, each feature plays its default tutorial, found by its English title, when it is published.
// Only the tutorials in use can be listed and played without signing in. The choice is kept in platform_settings under
// one key (no migration); a tutorial that is unpublished or deleted later simply drops off its feature.
import { BadRequestException, Body, Controller, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Put, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import type { Request, Response } from 'express';
import type { Prisma } from '../generated/prisma/client.js';
import {
  LANDING_FEATURE_KEYS,
  LANDING_FEATURES,
  SESSION_COOKIES,
  type FeatureVideoChoice,
  type FeatureVideoSelection,
  type LandingFeatureKey,
  type LandingFeatureVideo,
  type TutorialLanguage,
} from '@hms/shared';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor } from '../super-admin/super-admin-audit.js';
import { LanguagePipe, sendTutorialFile } from './video-tutorials.controller.js';
import { VideoTutorialsService } from './video-tutorials.service.js';

export const FEATURE_VIDEOS_KEY = 'landing_feature_videos';

export class FeatureVideoChoiceDto {
  @ApiProperty({ enum: LANDING_FEATURE_KEYS })
  @IsIn(LANDING_FEATURE_KEYS, { message: 'Choose one of the main features.' })
  feature!: LandingFeatureKey;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Published tutorial ID; null for points only' })
  @IsOptional()
  @IsUUID('all', { message: 'Choose tutorials from the list.' })
  tutorialId?: string | null;
}

export class SaveFeatureVideosDto {
  @ApiProperty({ type: [FeatureVideoChoiceDto], description: 'The tutorial of each main feature; a feature left out shows points only' })
  @IsArray()
  @ArrayMaxSize(LANDING_FEATURES.length)
  @ValidateNested({ each: true })
  @Type(() => FeatureVideoChoiceDto)
  features!: FeatureVideoChoiceDto[];
}

// All six features in page order, each with the tutorial from the given lookup (null when none).
function complete(lookup: (feature: LandingFeatureKey) => string | null | undefined): FeatureVideoChoice[] {
  return LANDING_FEATURE_KEYS.map((feature) => ({ feature, tutorialId: lookup(feature) ?? null }));
}

@Injectable()
export class FeatureVideosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tutorials: VideoTutorialsService,
    private readonly audit: AuditLogService,
  ) {}

  // The saved choice, or null when the Super Admin has not saved one yet (an earlier shape counts as not saved).
  private async saved(): Promise<FeatureVideoChoice[] | null> {
    const row = await this.prisma.platformSetting.findUnique({ where: { key: FEATURE_VIDEOS_KEY } });
    const features = (row?.value as { features?: unknown } | null | undefined)?.features;
    if (!Array.isArray(features)) return null;
    const byFeature = new Map<string, string>();
    for (const entry of features as { feature?: unknown; tutorialId?: unknown }[]) {
      if (typeof entry?.feature === 'string' && typeof entry.tutorialId === 'string') byFeature.set(entry.feature, entry.tutorialId);
    }
    return complete((feature) => byFeature.get(feature));
  }

  // The default tutorials: the published tutorial with each feature's default English title (the first by order).
  private async defaults(): Promise<FeatureVideoChoice[]> {
    const rows = await this.prisma.videoTutorial.findMany({
      where: { deletedAt: null, isPublished: true, title: { in: LANDING_FEATURES.map((feature) => feature.defaultTutorial) } },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, title: true },
    });
    return complete((key) => rows.find((row) => row.title === LANDING_FEATURES.find((feature) => feature.key === key)!.defaultTutorial)?.id);
  }

  // The tutorial of each feature: the saved choice, otherwise the defaults.
  async selection(): Promise<FeatureVideoSelection> {
    return { features: (await this.saved()) ?? (await this.defaults()) };
  }

  async save(dto: SaveFeatureVideosDto, actor: ReturnType<typeof superAdminActor>): Promise<FeatureVideoSelection> {
    if (new Set(dto.features.map((choice) => choice.feature)).size !== dto.features.length) throw new BadRequestException(['Choose one tutorial for each feature.']);
    const features = complete((feature) => dto.features.find((choice) => choice.feature === feature)?.tutorialId);
    // Only published tutorials can be chosen (an unpublished one would not be shown anyway).
    const tutorialIds = [...new Set(features.flatMap((choice) => (choice.tutorialId ? [choice.tutorialId] : [])))];
    const published = await this.prisma.videoTutorial.findMany({ where: { id: { in: tutorialIds }, deletedAt: null, isPublished: true }, select: { id: true } });
    if (published.length !== tutorialIds.length) throw new BadRequestException(['Only published tutorials can be shown on the landing page.']);
    const before = (await this.selection()).features;
    const value = { features: features.map((choice) => ({ feature: choice.feature, tutorialId: choice.tutorialId })) };
    await this.prisma.$transaction(async (tx) => {
      await tx.platformSetting.upsert({ where: { key: FEATURE_VIDEOS_KEY }, create: { key: FEATURE_VIDEOS_KEY, value }, update: { value } });
      await this.audit.record({ ...actor, action: 'feature_videos.updated', entityType: 'FeatureVideos', entityId: null, metadata: { before, after: value.features } as unknown as Prisma.InputJsonObject }, tx);
    });
    return { features };
  }

  // The features that play a tutorial that is still published, in page order, with public playing addresses.
  async list(): Promise<LandingFeatureVideo[]> {
    const shown: LandingFeatureVideo[] = [];
    for (const choice of (await this.selection()).features) {
      if (!choice.tutorialId) continue;
      try {
        shown.push({ feature: choice.feature, tutorial: await this.tutorials.get('landing', choice.tutorialId) });
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
      }
    }
    return shown;
  }

  // Refuses any tutorial that no feature plays (404, as if it did not exist).
  async assertShown(id: string): Promise<void> {
    if (!(await this.selection()).features.some((choice) => choice.tutorialId === id)) throw new NotFoundException('Video not found.');
  }
}

// Public: the landing page lists and plays the chosen videos. Listing is throttled; playing is not, because the browser
// asks for many byte ranges while streaming.
@ApiTags('public feature videos')
@Controller('public/feature-videos')
export class PublicFeatureVideosController {
  constructor(
    private readonly features: FeatureVideosService,
    private readonly tutorials: VideoTutorialsService,
  ) {}

  @Get()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'The main features of the reseller landing page that play a video, in page order' })
  list(): Promise<LandingFeatureVideo[]> {
    return this.features.list();
  }

  @Get(':id/thumbnail')
  @ApiOperation({ summary: 'The thumbnail of a feature video' })
  async thumbnail(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile | undefined> {
    await this.features.assertShown(id);
    return sendTutorialFile(res, await this.tutorials.thumbnail('landing', id));
  }

  @Get(':id/languages/:language/video')
  @ApiOperation({ summary: 'Stream a feature video (supports Range requests)' })
  async video(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('language', LanguagePipe) language: TutorialLanguage,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | undefined> {
    await this.features.assertShown(id);
    return sendTutorialFile(res, await this.tutorials.video('landing', id, language, req.get('range')));
  }

  @Get(':id/languages/:language/subtitles')
  @ApiOperation({ summary: 'The WebVTT subtitles of a feature video' })
  async subtitles(@Param('id', ParseUUIDPipe) id: string, @Param('language', LanguagePipe) language: TutorialLanguage, @Res({ passthrough: true }) res: Response): Promise<StreamableFile | undefined> {
    await this.features.assertShown(id);
    return sendTutorialFile(res, await this.tutorials.subtitles('landing', id, language));
  }
}

// The Super Admin chooses the videos.
@ApiTags('super-admin feature videos')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/feature-videos')
export class SuperAdminFeatureVideosController {
  constructor(private readonly features: FeatureVideosService) {}

  @Get()
  @ApiOperation({ summary: 'The tutorial each main feature of the reseller landing page plays' })
  get(): Promise<FeatureVideoSelection> {
    return this.features.selection();
  }

  @Put()
  @ApiOperation({ summary: 'Choose the tutorial each main feature of the reseller landing page plays' })
  save(@Body() body: SaveFeatureVideosDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<FeatureVideoSelection> {
    return this.features.save(body, superAdminActor(auth, getClientMeta(req)));
  }
}
