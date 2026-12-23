// The background of the role-selection page on /login (owner request 2026-12-23: "add super admin to control styles change
// background color or background image to this page"). The Super Admin chooses the default look, one colour, or an
// uploaded picture, and whether the title is dark or white. Kept in platform_settings (key "login.appearance"), so no
// table is needed. The page reads it without signing in; the picture is public too (it is shown before sign-in), served
// under an address that changes with every upload so browsers may keep it. A JPG or PNG is stored as WebP (at most 2400
// pixels, metadata removed); the old picture is removed on replace or remove. Every change is audited.
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Logger, Module, NotFoundException, Post, Put, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches, ValidateIf } from 'class-validator';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import {
  DEFAULT_LOGIN_APPEARANCE,
  LOGIN_BACKGROUND_MAX_BYTES,
  LOGIN_BACKGROUND_MODES,
  LOGIN_COLOR_PATTERN,
  LOGIN_TITLE_TONES,
  loginBackgroundCss,
  SESSION_COOKIES,
  type LoginAppearance,
  type LoginBackgroundMode,
  type LoginTitleTone,
} from '@hms/shared';
import { AuditLogService, type AuditEntry } from '../audit-logs/audit-log.service.js';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { CurrentSuperAdmin } from '../auth/decorators/auth.decorators.js';
import { toWebp } from '../common/files/webp.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { singleFileUpload } from '../common/http/private-file.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { verifyUploadedFile, type UploadedFileInput } from '../guests/documents/file-checks.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor, type SuperAdminActor } from '../super-admin/super-admin-audit.js';

const SETTING_KEY = 'login.appearance';
const IMAGE_WEBP = { maxSide: 2400, quality: 82 };

// As stored (the picture's storage key never leaves the server).
interface Stored {
  mode: LoginBackgroundMode;
  color: string | null;
  titleTone: LoginTitleTone;
  imageKey: string | null;
  imageUpdatedAt: string | null;
}

export class SaveLoginAppearanceDto {
  @ApiProperty({ enum: LOGIN_BACKGROUND_MODES })
  @IsIn(LOGIN_BACKGROUND_MODES, { message: 'Choose Default, Colour, or Picture.' })
  mode!: LoginBackgroundMode;

  @ApiPropertyOptional({ example: '#059669', nullable: true })
  @ValidateIf((dto: SaveLoginAppearanceDto) => dto.mode === 'COLOR' || (dto.color !== null && dto.color !== undefined))
  @Matches(LOGIN_COLOR_PATTERN, { message: 'Choose a colour like #059669.' })
  color!: string | null;

  @ApiProperty({ enum: LOGIN_TITLE_TONES })
  @IsOptional()
  @IsIn(LOGIN_TITLE_TONES, { message: 'Choose dark or white title text.' })
  titleTone?: LoginTitleTone;
}

@Injectable()
export class LoginAppearanceService {
  private readonly logger = new Logger(LoginAppearanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // The look for the page (anything unreadable falls back to the default look).
  async view(): Promise<LoginAppearance> {
    const stored = await this.stored();
    return { mode: stored.mode, color: stored.color, titleTone: stored.titleTone, imageUpdatedAt: stored.imageKey ? stored.imageUpdatedAt : null };
  }

  // The picture.
  async image(): Promise<Buffer> {
    const { imageKey } = await this.stored();
    const content = imageKey ? await this.storage.read(imageKey) : null;
    if (!content) throw new NotFoundException('No background picture has been added.');
    return content;
  }

  // Saves the choice; a picture must be uploaded before it can be chosen.
  async save(dto: SaveLoginAppearanceDto, actor: SuperAdminActor): Promise<LoginAppearance> {
    const before = await this.stored();
    if (dto.mode === 'IMAGE' && !before.imageKey) throw new BadRequestException(['Upload a picture first.']);
    const next: Stored = { ...before, mode: dto.mode, color: dto.color ? dto.color.toLowerCase() : before.color, titleTone: dto.titleTone ?? before.titleTone };
    await this.write(next, actor, 'platform.login_appearance_updated', { mode: next.mode, color: next.color, titleTone: next.titleTone });
    return this.view();
  }

  // Stores a new picture in place of the old one and shows it.
  async upload(file: UploadedFileInput | undefined, actor: SuperAdminActor): Promise<LoginAppearance> {
    verifyUploadedFile(file, { allowed: ['image/jpeg', 'image/png'], maxBytes: LOGIN_BACKGROUND_MAX_BYTES, unsupported: 'Only JPG and PNG pictures can be uploaded.' });
    const content = await toWebp(file!.buffer, IMAGE_WEBP);
    const imageKey = `platform/login-background/${randomUUID()}`;
    await this.storage.put(imageKey, content);
    const before = await this.stored();
    try {
      // A light title reads best on a picture, unless the Super Admin chose otherwise before.
      const titleTone = before.mode === 'IMAGE' ? before.titleTone : 'LIGHT';
      await this.write({ ...before, mode: 'IMAGE', titleTone, imageKey, imageUpdatedAt: new Date().toISOString() }, actor, 'platform.login_background_uploaded', { sizeBytes: content.length });
    } catch (error) {
      await this.removeFile(imageKey);
      throw error;
    }
    await this.removeFile(before.imageKey);
    return this.view();
  }

  // Removes the picture; a page that showed it goes back to the colour if one was chosen, else to the default look.
  async removeImage(actor: SuperAdminActor): Promise<LoginAppearance> {
    const before = await this.stored();
    if (!before.imageKey) return this.view();
    const mode: LoginBackgroundMode = before.mode !== 'IMAGE' ? before.mode : before.color ? 'COLOR' : 'DEFAULT';
    await this.write({ ...before, mode, imageKey: null, imageUpdatedAt: null }, actor, 'platform.login_background_removed', { mode });
    await this.removeFile(before.imageKey);
    return this.view();
  }

  private async stored(): Promise<Stored> {
    const row = await this.prisma.platformSetting.findUnique({ where: { key: SETTING_KEY } });
    const value = (row?.value ?? {}) as Partial<Record<keyof Stored, unknown>>;
    const text = (v: unknown) => (typeof v === 'string' ? v : null);
    const color = text(value.color);
    return {
      mode: LOGIN_BACKGROUND_MODES.includes(value.mode as LoginBackgroundMode) ? (value.mode as LoginBackgroundMode) : DEFAULT_LOGIN_APPEARANCE.mode,
      color: color && LOGIN_COLOR_PATTERN.test(color) ? color : null,
      titleTone: LOGIN_TITLE_TONES.includes(value.titleTone as LoginTitleTone) ? (value.titleTone as LoginTitleTone) : DEFAULT_LOGIN_APPEARANCE.titleTone,
      imageKey: text(value.imageKey),
      imageUpdatedAt: text(value.imageUpdatedAt),
    };
  }

  private async write(next: Stored, actor: SuperAdminActor, action: string, metadata: AuditEntry['metadata']): Promise<void> {
    const value = { ...next };
    await this.prisma.$transaction(async (tx) => {
      await tx.platformSetting.upsert({ where: { key: SETTING_KEY }, create: { key: SETTING_KEY, value }, update: { value } });
      await this.audit.record({ ...actor, action, entityType: 'PlatformSetting', entityId: SETTING_KEY, metadata }, tx);
    });
  }

  private async removeFile(storageKey: string | null): Promise<void> {
    if (storageKey) await this.storage.delete(storageKey).catch(() => this.logger.warn('Could not remove a stored login background picture.'));
  }
}

// Read by the /login page before anyone signs in.
@ApiTags('login appearance')
@Controller('login-appearance')
export class LoginAppearanceController {
  constructor(private readonly appearance: LoginAppearanceService) {}

  @Get()
  @ApiOperation({ summary: 'The background of the role-selection page' })
  view(): Promise<LoginAppearance> {
    return this.appearance.view();
  }

  // The style sheet the login page loads (empty for the default look). Browsers check it again on every visit (no-cache,
  // with an ETag), so a change shows at the next page load.
  @Get('style.css')
  @ApiOperation({ summary: 'The role page background as a style sheet' })
  async style(@Res({ passthrough: true }) res: Response): Promise<string> {
    const css = loginBackgroundCss(await this.appearance.view());
    res.set({ 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    return css;
  }

  // The address carries the upload time (?v=), so the picture may be kept by browsers for long.
  @Get('image')
  @ApiOperation({ summary: 'The background picture of the role-selection page' })
  async image(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const content = await this.appearance.image();
    res.set({
      'Content-Type': 'image/webp',
      'Content-Length': String(content.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    return new StreamableFile(content);
  }
}

@ApiTags('Super Admin: login page')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/login-appearance')
export class SuperAdminLoginAppearanceController {
  constructor(private readonly appearance: LoginAppearanceService) {}

  @Get()
  @ApiOperation({ summary: 'The background of the role-selection page' })
  view(): Promise<LoginAppearance> {
    return this.appearance.view();
  }

  @Put()
  @ApiOperation({ summary: 'Choose the default look, a colour, or the uploaded picture, and the title colour' })
  save(@Body() body: SaveLoginAppearanceDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<LoginAppearance> {
    return this.appearance.save(body, superAdminActor(auth, getClientMeta(req)));
  }

  // Uploads the picture (multipart field "image") and shows it.
  @Post('image')
  @UseInterceptors(singleFileUpload('image', LOGIN_BACKGROUND_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload or replace the background picture' })
  upload(@UploadedFile() file: UploadedFileInput | undefined, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<LoginAppearance> {
    return this.appearance.upload(file, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete('image')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove the background picture' })
  remove(@CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<LoginAppearance> {
    return this.appearance.removeImage(superAdminActor(auth, getClientMeta(req)));
  }
}

@Module({ controllers: [LoginAppearanceController, SuperAdminLoginAppearanceController], providers: [LoginAppearanceService] })
export class LoginAppearanceModule {}
