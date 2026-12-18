// The business logo (owner request 2026-12-18, "Add business logo on invoice to sett on settings"). Admins (permission
// "location.manage") upload or remove it in Settings → Business Logo; it is printed on the guest invoice. A JPG or PNG is
// stored privately as WebP (no larger than 600 pixels, metadata removed) under a random key; the old file is removed on
// replace or remove. Any signed-in user of the business may view it (it is printed on bills). Routes take the business
// from the session only, so no business can reach another's logo. Uploads and removals are audited.
import { Controller, Delete, Get, HttpCode, Inject, Injectable, Logger, Module, NotFoundException, Post, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { SESSION_COOKIES, type BusinessLogoInfo } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { toWebp } from '../common/files/webp.js';
import { getClientMeta, type ClientMeta } from '../common/http/client-meta.js';
import { sendPrivateFile, singleFileUpload } from '../common/http/private-file.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { verifyUploadedFile, type UploadedFileInput } from '../guests/documents/file-checks.js';
import { PrismaService } from '../prisma/prisma.service.js';

// At most 2 MB uploaded; stored small, as a logo is printed small.
const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_WEBP = { maxSide: 600, quality: 90 };

@Injectable()
export class BusinessLogoService {
  private readonly logger = new Logger(BusinessLogoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // Whether the business has a logo, and when it was last changed.
  async info(businessId: string): Promise<BusinessLogoInfo> {
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { logoStorageKey: true, logoUpdatedAt: true } });
    return { updatedAt: business.logoStorageKey && business.logoUpdatedAt ? business.logoUpdatedAt.toISOString() : null };
  }

  // The logo image.
  async read(businessId: string): Promise<{ fileName: string; contentType: string; content: Buffer }> {
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { logoStorageKey: true } });
    const content = business.logoStorageKey ? await this.storage.read(business.logoStorageKey) : null;
    if (!content) throw new NotFoundException('No logo has been added.');
    return { fileName: 'logo.webp', contentType: 'image/webp', content };
  }

  // Stores a new logo in place of the old one.
  async upload(auth: BusinessAuthContext, file: UploadedFileInput | undefined, meta: ClientMeta): Promise<BusinessLogoInfo> {
    verifyUploadedFile(file, { allowed: ['image/jpeg', 'image/png'], maxBytes: LOGO_MAX_BYTES, unsupported: 'Only JPG and PNG images can be uploaded.' });
    const content = await toWebp(file!.buffer, LOGO_WEBP);
    const storageKey = `logos/${auth.businessId}/${randomUUID()}`;
    await this.storage.put(storageKey, content);
    const before = await this.prisma.business.findUniqueOrThrow({ where: { id: auth.businessId }, select: { logoStorageKey: true } });
    try {
      const updatedAt = new Date();
      await this.prisma.$transaction(async (tx) => {
        await tx.business.update({ where: { id: auth.businessId }, data: { logoStorageKey: storageKey, logoUpdatedAt: updatedAt } });
        await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'business.logo_uploaded', entityType: 'Business', entityId: auth.businessId, metadata: { sizeBytes: content.length } }, tx);
      });
      await this.removeFile(before.logoStorageKey);
      return { updatedAt: updatedAt.toISOString() };
    } catch (error) {
      await this.removeFile(storageKey);
      throw error;
    }
  }

  // Removes the logo (nothing to do when there is none).
  async remove(auth: BusinessAuthContext, meta: ClientMeta): Promise<BusinessLogoInfo> {
    const before = await this.prisma.business.findUniqueOrThrow({ where: { id: auth.businessId }, select: { logoStorageKey: true } });
    if (!before.logoStorageKey) return { updatedAt: null };
    await this.prisma.$transaction(async (tx) => {
      await tx.business.update({ where: { id: auth.businessId }, data: { logoStorageKey: null, logoUpdatedAt: new Date() } });
      await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'business.logo_removed', entityType: 'Business', entityId: auth.businessId }, tx);
    });
    await this.removeFile(before.logoStorageKey);
    return { updatedAt: null };
  }

  private async removeFile(storageKey: string | null): Promise<void> {
    if (storageKey) await this.storage.delete(storageKey).catch(() => this.logger.warn('Could not remove a stored logo file.'));
  }
}

@ApiTags('business logo')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@Controller('business-logo')
export class BusinessLogoController {
  constructor(private readonly logo: BusinessLogoService) {}

  @Get('info')
  @ApiOperation({ summary: 'Whether the business has a logo' })
  info(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<BusinessLogoInfo> {
    return this.logo.info(auth.businessId);
  }

  @Get()
  @ApiOperation({ summary: 'View the business logo' })
  async image(@CurrentBusinessUser() auth: BusinessAuthContext, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return sendPrivateFile(res, await this.logo.read(auth.businessId), 'inline');
  }

  // Uploads the logo (multipart field "image").
  @Post()
  @RequirePermissions('location.manage')
  @UseInterceptors(singleFileUpload('image', LOGO_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload or replace the business logo' })
  upload(@CurrentBusinessUser() auth: BusinessAuthContext, @UploadedFile() file: UploadedFileInput | undefined, @Req() req: Request): Promise<BusinessLogoInfo> {
    return this.logo.upload(auth, file, getClientMeta(req));
  }

  @Delete()
  @HttpCode(200)
  @RequirePermissions('location.manage')
  @ApiOperation({ summary: 'Remove the business logo' })
  remove(@CurrentBusinessUser() auth: BusinessAuthContext, @Req() req: Request): Promise<BusinessLogoInfo> {
    return this.logo.remove(auth, getClientMeta(req));
  }
}

@Module({ controllers: [BusinessLogoController], providers: [BusinessLogoService] })
export class BusinessLogoModule {}
