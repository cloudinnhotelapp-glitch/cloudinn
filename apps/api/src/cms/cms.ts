// CMS pages and the page builder (owner requests 2026-12-24 "add cms pages menu in super admin leftsidebar to edit /home and
// /reseller pages like page builder and add option to add new pages", "cms page builder like wordpress elementor"). The
// Super Admin edits a page's blocks (widgets) in the builder: Save keeps the draft, Publish copies the draft to the published
// columns, which are all the public site reads. The system pages "home" and "reseller" always exist (their rows are created
// on first use) and cannot be deleted or renamed; until they are published the coded /home and /reseller pages are shown.
// New pages are shown at /pages/<slug>. Every block is checked by the server (checkCmsBlocks: known types, lengths, and
// safe links and pictures only). Pictures uploaded in the builder are stored as WebP and served publicly. All changes are
// audited.
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Inject, Injectable, Logger, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import sharp from 'sharp';
import { checkCmsBlocks, CMS_SLUG_PATTERN, CMS_SYSTEM_SLUGS, cmsPagePath, SESSION_COOKIES, type CmsMediaItem, type CmsPageDetail, type CmsPageSummary, type PublicCmsPage } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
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

const MEDIA_MAX_BYTES = 5 * 1024 * 1024;
const MEDIA_WEBP = { maxSide: 2000, quality: 84 };
const SYSTEM_TITLES: Record<(typeof CMS_SYSTEM_SLUGS)[number], string> = { home: 'Home', reseller: 'Reseller programme' };

// The body of a create or save. The blocks are checked by checkCmsBlocks.
export class SaveCmsPageDto {
  @ApiProperty({ example: 'About us', maxLength: 120 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2, { message: 'Enter the page title (at least 2 characters).' })
  @MaxLength(120, { message: 'The page title can have at most 120 characters.' })
  title!: string;

  @ApiProperty({ example: 'about-us', description: 'Small letters, digits and dashes; the page is shown at /pages/<slug>' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @Matches(CMS_SLUG_PATTERN, { message: 'Page address: use small letters, digits and dashes (for example about-us).' })
  slug!: string;

  @ApiProperty({ example: 'Who we are and what we do', maxLength: 300 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value ?? ''))
  @IsString()
  @MaxLength(300, { message: 'The description for search engines can have at most 300 characters.' })
  metaDescription!: string;

  @ApiProperty({ type: 'array', items: { type: 'object' } })
  @IsArray({ message: 'The page content is not a list of blocks.' })
  blocks!: unknown[];
}

type PageRow = Prisma.CmsPageGetPayload<object>;

function summary(row: PageRow): CmsPageSummary {
  const changed = row.publishedBlocks !== null && (JSON.stringify(row.publishedBlocks) !== JSON.stringify(row.draftBlocks) || row.publishedTitle !== row.title || row.publishedMetaDescription !== row.metaDescription);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    path: cmsPagePath(row.slug),
    isSystem: row.isSystem,
    status: row.publishedBlocks === null ? 'DRAFT' : changed ? 'CHANGED' : 'PUBLISHED',
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const mediaUrl = (id: string) => `/api/v1/public/cms-media/${id}`;

@Injectable()
export class CmsService {
  private readonly logger = new Logger(CmsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // All pages, the system pages first (created on first use, empty and unpublished).
  async list(): Promise<CmsPageSummary[]> {
    for (const slug of CMS_SYSTEM_SLUGS) {
      await this.prisma.cmsPage.upsert({ where: { slug }, create: { slug, title: SYSTEM_TITLES[slug], isSystem: true }, update: {} });
    }
    const rows = await this.prisma.cmsPage.findMany({ orderBy: [{ isSystem: 'desc' }, { title: 'asc' }] });
    return rows.map(summary);
  }

  async get(id: string): Promise<CmsPageDetail> {
    const row = await this.prisma.cmsPage.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Page not found.');
    return this.detail(row);
  }

  async create(dto: SaveCmsPageDto, actor: SuperAdminActor): Promise<CmsPageDetail> {
    const blocks = this.blocksOf(dto.blocks);
    this.assertSlugFree(dto.slug);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.cmsPage.create({ data: { slug: dto.slug, title: dto.title, metaDescription: dto.metaDescription, draftBlocks: blocks as unknown as Prisma.InputJsonValue } });
        await this.audit.record({ ...actor, action: 'cms_page.created', entityType: 'CmsPage', entityId: created.id, metadata: { slug: created.slug, title: created.title } }, tx);
        return created;
      });
      return this.detail(row);
    } catch (error) {
      throw this.slugTaken(error, dto.slug);
    }
  }

  // Saves the draft (the public page changes only on Publish).
  async save(id: string, dto: SaveCmsPageDto, actor: SuperAdminActor): Promise<CmsPageDetail> {
    const blocks = this.blocksOf(dto.blocks);
    const before = await this.prisma.cmsPage.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Page not found.');
    if (before.isSystem && dto.slug !== before.slug) throw new BadRequestException([`The address of the ${before.title} page cannot be changed.`]);
    if (dto.slug !== before.slug) this.assertSlugFree(dto.slug);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.cmsPage.update({ where: { id }, data: { slug: dto.slug, title: dto.title, metaDescription: dto.metaDescription, draftBlocks: blocks as unknown as Prisma.InputJsonValue } });
        await this.audit.record({ ...actor, action: 'cms_page.saved', entityType: 'CmsPage', entityId: id, metadata: { slug: saved.slug, blocks: blocks.length, ...(before.slug !== saved.slug ? { previousSlug: before.slug } : {}) } }, tx);
        return saved;
      });
      return this.detail(row);
    } catch (error) {
      throw this.slugTaken(error, dto.slug);
    }
  }

  // Makes the saved draft the public page.
  async publish(id: string, actor: SuperAdminActor): Promise<CmsPageDetail> {
    const row = await this.prisma.$transaction(async (tx) => {
      const page = await tx.cmsPage.findUnique({ where: { id } });
      if (!page) throw new NotFoundException('Page not found.');
      const { blocks, problems } = checkCmsBlocks(page.draftBlocks);
      if (problems.length > 0) throw new BadRequestException(problems);
      if (blocks.length === 0) throw new BadRequestException(['Add at least one block before publishing.']);
      const published = await tx.cmsPage.update({
        where: { id },
        data: { publishedBlocks: blocks as unknown as Prisma.InputJsonValue, publishedTitle: page.title, publishedMetaDescription: page.metaDescription, publishedAt: new Date() },
      });
      await this.audit.record({ ...actor, action: 'cms_page.published', entityType: 'CmsPage', entityId: id, metadata: { slug: page.slug, blocks: blocks.length } }, tx);
      return published;
    });
    return this.detail(row);
  }

  // Takes the page off the site (a system page then shows its coded page again). The draft is kept.
  async unpublish(id: string, actor: SuperAdminActor): Promise<CmsPageDetail> {
    const row = await this.prisma.$transaction(async (tx) => {
      const page = await tx.cmsPage.findUnique({ where: { id } });
      if (!page) throw new NotFoundException('Page not found.');
      const updated = await tx.cmsPage.update({ where: { id }, data: { publishedBlocks: Prisma.DbNull, publishedTitle: null, publishedMetaDescription: null, publishedAt: null } });
      await this.audit.record({ ...actor, action: 'cms_page.unpublished', entityType: 'CmsPage', entityId: id, metadata: { slug: page.slug } }, tx);
      return updated;
    });
    return this.detail(row);
  }

  async remove(id: string, actor: SuperAdminActor): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const page = await tx.cmsPage.findUnique({ where: { id } });
      if (!page) throw new NotFoundException('Page not found.');
      if (page.isSystem) throw new BadRequestException([`The ${page.title} page cannot be deleted. Unpublish it to show the standard page again.`]);
      await tx.cmsPage.delete({ where: { id } });
      await this.audit.record({ ...actor, action: 'cms_page.deleted', entityType: 'CmsPage', entityId: id, metadata: { slug: page.slug, title: page.title } }, tx);
    });
  }

  // The published page at an address, for the public site (null when there is none).
  async published(slug: string): Promise<PublicCmsPage | null> {
    if (!CMS_SLUG_PATTERN.test(slug)) return null;
    const row = await this.prisma.cmsPage.findUnique({ where: { slug } });
    if (!row || row.publishedBlocks === null) return null;
    return { slug: row.slug, title: row.publishedTitle ?? row.title, metaDescription: row.publishedMetaDescription ?? '', blocks: checkCmsBlocks(row.publishedBlocks).blocks };
  }

  // ── Pictures ──

  async media(): Promise<CmsMediaItem[]> {
    const rows = await this.prisma.cmsMedia.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
    return rows.map((row) => ({ id: row.id, url: mediaUrl(row.id), fileName: row.fileName, width: row.width, height: row.height, createdAt: row.createdAt.toISOString() }));
  }

  async upload(file: UploadedFileInput | undefined, actor: SuperAdminActor): Promise<CmsMediaItem> {
    verifyUploadedFile(file, { allowed: ['image/jpeg', 'image/png'], maxBytes: MEDIA_MAX_BYTES, unsupported: 'Only JPG and PNG pictures can be uploaded.' });
    const content = await toWebp(file!.buffer, MEDIA_WEBP);
    const size = await sharp(content).metadata().catch(() => ({ width: undefined, height: undefined }));
    const id = randomUUID();
    const storageKey = `platform/cms-media/${id}`;
    await this.storage.put(storageKey, content);
    const fileName = (file!.originalname || 'picture').replace(/[^\w.\- ]+/g, '').slice(0, 180) || 'picture';
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.cmsMedia.create({ data: { id, storageKey, fileName, width: size.width ?? null, height: size.height ?? null, sizeBytes: content.length } });
        await this.audit.record({ ...actor, action: 'cms_media.uploaded', entityType: 'CmsMedia', entityId: id, metadata: { fileName, sizeBytes: content.length } }, tx);
        return created;
      });
      return { id: row.id, url: mediaUrl(row.id), fileName: row.fileName, width: row.width, height: row.height, createdAt: row.createdAt.toISOString() };
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async removeMedia(id: string, actor: SuperAdminActor): Promise<void> {
    const row = await this.prisma.cmsMedia.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Picture not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.cmsMedia.delete({ where: { id } });
      await this.audit.record({ ...actor, action: 'cms_media.deleted', entityType: 'CmsMedia', entityId: id, metadata: { fileName: row.fileName } }, tx);
    });
    await this.storage.delete(row.storageKey).catch(() => this.logger.warn('Could not remove a stored CMS picture.'));
  }

  async mediaContent(id: string): Promise<Buffer> {
    const row = await this.prisma.cmsMedia.findUnique({ where: { id } });
    const content = row ? await this.storage.read(row.storageKey) : null;
    if (!content) throw new NotFoundException('Picture not found.');
    return content;
  }

  private detail(row: PageRow): CmsPageDetail {
    return { ...summary(row), metaDescription: row.metaDescription, blocks: checkCmsBlocks(row.draftBlocks).blocks };
  }

  private blocksOf(input: unknown[]) {
    const { blocks, problems } = checkCmsBlocks(input);
    if (problems.length > 0) throw new BadRequestException(problems.slice(0, 20));
    return blocks;
  }

  // New pages live at /pages/<slug>; the system addresses are taken by the system pages.
  private assertSlugFree(slug: string): void {
    if ((CMS_SYSTEM_SLUGS as readonly string[]).includes(slug)) throw new ConflictException([`The address ${slug} is used by a standard page. Choose another address.`]);
  }

  private slugTaken(error: unknown, slug: string): unknown {
    if (typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002') return new ConflictException([`Another page already uses the address ${slug}. Choose another address.`]);
    return error;
  }
}

// The Super Admin's page builder.
@ApiTags('Super Admin: CMS pages')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/cms')
export class SuperAdminCmsController {
  constructor(private readonly cms: CmsService) {}

  @Get('pages')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'All CMS pages' })
  list(): Promise<CmsPageSummary[]> {
    return this.cms.list();
  }

  @Post('pages')
  @ApiOperation({ summary: 'Add a page' })
  create(@Body() body: SaveCmsPageDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<CmsPageDetail> {
    return this.cms.create(body, superAdminActor(auth, getClientMeta(req)));
  }

  @Get('pages/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A page with its draft blocks' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<CmsPageDetail> {
    return this.cms.get(id);
  }

  @Put('pages/:id')
  @ApiOperation({ summary: 'Save the draft of a page' })
  save(@Param('id', ParseUUIDPipe) id: string, @Body() body: SaveCmsPageDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<CmsPageDetail> {
    return this.cms.save(id, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Post('pages/:id/publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Publish the saved draft' })
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<CmsPageDetail> {
    return this.cms.publish(id, superAdminActor(auth, getClientMeta(req)));
  }

  @Post('pages/:id/unpublish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take a page off the site' })
  unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<CmsPageDetail> {
    return this.cms.unpublish(id, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete('pages/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a page (not the system pages)' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    return this.cms.remove(id, superAdminActor(auth, getClientMeta(req)));
  }

  @Get('media')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Uploaded pictures' })
  media(): Promise<CmsMediaItem[]> {
    return this.cms.media();
  }

  // Uploads a picture (multipart field "image").
  @Post('media')
  @UseInterceptors(singleFileUpload('image', MEDIA_MAX_BYTES))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a picture' })
  upload(@UploadedFile() file: UploadedFileInput | undefined, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<CmsMediaItem> {
    return this.cms.upload(file, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete('media/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an uploaded picture' })
  removeMedia(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    return this.cms.removeMedia(id, superAdminActor(auth, getClientMeta(req)));
  }
}

// Read by the public site without signing in: published pages only, and the pictures they show.
@ApiTags('public CMS pages')
@Controller('public')
export class PublicCmsController {
  constructor(private readonly cms: CmsService) {}

  @Get('cms-pages/:slug')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A published CMS page' })
  async page(@Param('slug') slug: string): Promise<PublicCmsPage> {
    const page = await this.cms.published(slug.toLowerCase());
    if (!page) throw new NotFoundException('Page not found.');
    return page;
  }

  // A picture never changes under its address, so browsers may keep it.
  @Get('cms-media/:id')
  @ApiOperation({ summary: 'A picture shown on CMS pages' })
  async media(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const content = await this.cms.mediaContent(id);
    res.set({ 'Content-Type': 'image/webp', 'Content-Length': String(content.length), 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
    return new StreamableFile(content);
  }
}

@Module({ controllers: [SuperAdminCmsController, PublicCmsController], providers: [CmsService] })
export class CmsModule {}
