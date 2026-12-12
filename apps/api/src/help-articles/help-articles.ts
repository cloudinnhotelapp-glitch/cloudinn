// Help Center Knowledge Base (owner request 2026-12-05): help articles in English and Malayalam.
// - /api/v1/help-articles: business users with "tutorials.view" (Admin, Manager, Receptionist) read published articles;
//   the session guard also applies the subscription check. Read-only.
// - /api/v1/super-admin/help-articles: the Super Admin writes, edits, publishes, unpublishes, and deletes articles.
// Unpublished and deleted articles do not exist for business users (404). Every change is audited.
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import type { Request } from 'express';
import { HELP_ARTICLE_BODY_MAX, SESSION_COOKIES, type HelpArticleCategory, type HelpArticleSummary } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentSuperAdmin, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import type { SuperAdminAuthContext } from '../auth/auth-context.js';
import { trimOrNull } from '../businesses/dto/business.dto.js';
import { getClientMeta } from '../common/http/client-meta.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SuperAdminSessionGuard } from '../super-admin/auth/super-admin-session.guard.js';
import { superAdminActor, type SuperAdminActor } from '../super-admin/super-admin-audit.js';

// Keeps line breaks (they carry the headings, lists, and paragraphs) and trims the ends; empty becomes null.
const trimBody = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() || null : value);

// Filters of the article lists.
export class ListArticlesQueryDto {
  @ApiPropertyOptional({ description: 'Matches the title, summary, or text, in English or Malayalam' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: ['published', 'unpublished'], description: 'Super Admin only' })
  @IsOptional()
  @IsIn(['published', 'unpublished'])
  status?: 'published' | 'unpublished';
}

// An article's content.
export class SaveArticleDto {
  @ApiProperty({ minLength: 3, maxLength: 200 })
  @Transform(trimOrNull)
  @IsString()
  @MinLength(3, { message: 'Enter a title of at least 3 characters.' })
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ maxLength: 400 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(400)
  titleMl?: string | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string | null;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  summaryMl?: string | null;

  @ApiProperty({ maxLength: HELP_ARTICLE_BODY_MAX, description: 'Plain text: "## " headings, "- " bullets, blank lines between paragraphs' })
  @Transform(trimBody)
  @IsString({ message: 'Write the article text.' })
  @MinLength(10, { message: 'Write at least a sentence of article text.' })
  @MaxLength(HELP_ARTICLE_BODY_MAX)
  body!: string;

  @ApiPropertyOptional({ maxLength: HELP_ARTICLE_BODY_MAX })
  @Transform(trimBody)
  @IsOptional()
  @IsString()
  @MaxLength(HELP_ARTICLE_BODY_MAX)
  bodyMl?: string | null;

  @ApiProperty()
  @IsUUID('all', { message: 'Choose a category.' })
  categoryId!: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 9999 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  displayOrder?: number;
}

type Audience = 'business' | 'super-admin';
const WITH_CATEGORY = { category: { select: { id: true, name: true, nameMl: true, slug: true } } } as const satisfies Prisma.HelpArticleInclude;
type ArticleRow = Prisma.HelpArticleGetPayload<{ include: typeof WITH_CATEGORY }>;

// What each audience may see: business users published articles of active categories only.
function visibleTo(audience: Audience): Prisma.HelpArticleWhereInput {
  return audience === 'business' ? { deletedAt: null, isPublished: true, category: { isActive: true } } : { deletedAt: null };
}

// Converts a row into the API shape.
function toSummary(row: ArticleRow): HelpArticleSummary {
  return {
    id: row.id,
    title: row.title,
    titleMl: row.titleMl,
    summary: row.summary,
    summaryMl: row.summaryMl,
    body: row.body,
    bodyMl: row.bodyMl,
    category: row.category,
    displayOrder: row.displayOrder,
    isPublished: row.isPublished,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

// The article rules for both audiences.
@Injectable()
export class HelpArticlesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The active categories with their article counts.
  async categories(audience: Audience): Promise<HelpArticleCategory[]> {
    const rows = await this.prisma.videoTutorialCategory.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
      include: { _count: { select: { articles: { where: visibleTo(audience) } } } },
    });
    return rows.map((row) => ({ id: row.id, name: row.name, nameMl: row.nameMl, slug: row.slug, displayOrder: row.displayOrder, articleCount: row._count.articles }));
  }

  // The articles matching the filters, in category order and then the Super Admin's order.
  async list(audience: Audience, query: ListArticlesQueryDto): Promise<HelpArticleSummary[]> {
    const search = query.search ?? undefined;
    const rows = await this.prisma.helpArticle.findMany({
      where: {
        ...visibleTo(audience),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(audience === 'super-admin' && query.status ? { isPublished: query.status === 'published' } : {}),
        ...(search ? { OR: (['title', 'titleMl', 'summary', 'summaryMl', 'body', 'bodyMl'] as const).map((field) => ({ [field]: { contains: search, mode: 'insensitive' as const } })) } : {}),
      },
      include: WITH_CATEGORY,
      orderBy: [{ category: { displayOrder: 'asc' } }, { displayOrder: 'asc' }, { title: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toSummary);
  }

  // One article.
  async get(audience: Audience, id: string): Promise<HelpArticleSummary> {
    return toSummary(await this.findOrThrow(audience, id));
  }

  // Adds an unpublished article.
  async create(dto: SaveArticleDto, actor: SuperAdminActor): Promise<HelpArticleSummary> {
    await this.assertCategory(dto.categoryId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.helpArticle.create({ data: contentData(dto), include: WITH_CATEGORY });
      await this.audit.record({ ...actor, action: 'help_article.created', entityType: 'HelpArticle', entityId: row.id, metadata: { title: row.title } }, tx);
      return toSummary(row);
    });
  }

  // Changes the content.
  async update(id: string, dto: SaveArticleDto, actor: SuperAdminActor): Promise<HelpArticleSummary> {
    const existing = await this.findOrThrow('super-admin', id);
    await this.assertCategory(dto.categoryId);
    const data = contentData(dto);
    const changed = (Object.keys(data) as (keyof typeof data)[]).filter((key) => data[key] !== undefined && data[key] !== existing[key]);
    if (changed.length === 0) return toSummary(existing);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.helpArticle.update({ where: { id }, data, include: WITH_CATEGORY });
      await this.audit.record({ ...actor, action: 'help_article.updated', entityType: 'HelpArticle', entityId: id, metadata: { changedFields: changed } }, tx);
      return toSummary(row);
    });
  }

  // Publishes or unpublishes.
  async setPublished(id: string, published: boolean, actor: SuperAdminActor): Promise<HelpArticleSummary> {
    const existing = await this.findOrThrow('super-admin', id);
    if (existing.isPublished === published) return toSummary(existing);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.helpArticle.update({ where: { id }, data: { isPublished: published, publishedAt: published ? new Date() : existing.publishedAt }, include: WITH_CATEGORY });
      await this.audit.record({ ...actor, action: published ? 'help_article.published' : 'help_article.unpublished', entityType: 'HelpArticle', entityId: id }, tx);
      return toSummary(row);
    });
  }

  // Deletes an article: hidden everywhere at once; the record stays for the audit trail.
  async remove(id: string, actor: SuperAdminActor): Promise<void> {
    const existing = await this.findOrThrow('super-admin', id);
    await this.prisma.$transaction(async (tx) => {
      await tx.helpArticle.update({ where: { id }, data: { deletedAt: new Date(), isPublished: false } });
      await this.audit.record({ ...actor, action: 'help_article.deleted', entityType: 'HelpArticle', entityId: id, metadata: { title: existing.title } }, tx);
    });
  }

  // An article the audience may see, or a 404.
  private async findOrThrow(audience: Audience, id: string): Promise<ArticleRow> {
    const row = await this.prisma.helpArticle.findFirst({ where: { id, ...visibleTo(audience) }, include: WITH_CATEGORY });
    if (!row) throw new NotFoundException('Article not found.');
    return row;
  }

  // Refuses a category that does not exist or is switched off.
  private async assertCategory(categoryId: string): Promise<void> {
    const category = await this.prisma.videoTutorialCategory.findFirst({ where: { id: categoryId, isActive: true }, select: { id: true } });
    if (!category) throw new BadRequestException(['Choose a category.']);
  }
}

// The stored content fields from a request.
function contentData(dto: SaveArticleDto) {
  return {
    title: dto.title,
    titleMl: dto.titleMl ?? null,
    summary: dto.summary ?? null,
    summaryMl: dto.summaryMl ?? null,
    body: dto.body,
    bodyMl: dto.bodyMl ?? null,
    categoryId: dto.categoryId,
    ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
  };
}

// Business users: published articles, read-only.
@ApiTags('help articles')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequirePermissions('tutorials.view')
@Controller('help-articles')
export class HelpArticlesController {
  constructor(private readonly articles: HelpArticlesService) {}

  @Get()
  @ApiOperation({ summary: 'Published help articles, with search and category filters' })
  list(@Query() query: ListArticlesQueryDto): Promise<HelpArticleSummary[]> {
    return this.articles.list('business', { search: query.search, categoryId: query.categoryId });
  }

  @Get('categories')
  @ApiOperation({ summary: 'Help categories with their published article counts' })
  categories(): Promise<HelpArticleCategory[]> {
    return this.articles.categories('business');
  }

  @Get(':id')
  @ApiOperation({ summary: 'One published article' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<HelpArticleSummary> {
    return this.articles.get('business', id);
  }
}

// The Super Admin's articles.
@ApiTags('super-admin help articles')
@ApiCookieAuth(SESSION_COOKIES.superAdmin.session)
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin/help-articles')
export class SuperAdminHelpArticlesController {
  constructor(private readonly articles: HelpArticlesService) {}

  @Get()
  @ApiOperation({ summary: 'All articles (published and unpublished), with filters' })
  list(@Query() query: ListArticlesQueryDto): Promise<HelpArticleSummary[]> {
    return this.articles.list('super-admin', query);
  }

  @Get('categories')
  @ApiOperation({ summary: 'Help categories with their article counts' })
  categories(): Promise<HelpArticleCategory[]> {
    return this.articles.categories('super-admin');
  }

  @Get(':id')
  @ApiOperation({ summary: 'One article' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<HelpArticleSummary> {
    return this.articles.get('super-admin', id);
  }

  @Post()
  @ApiOperation({ summary: 'Add an article (unpublished)' })
  create(@Body() body: SaveArticleDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<HelpArticleSummary> {
    return this.articles.create(body, superAdminActor(auth, getClientMeta(req)));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change an article' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: SaveArticleDto, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<HelpArticleSummary> {
    return this.articles.update(id, body, superAdminActor(auth, getClientMeta(req)));
  }

  @Patch(':id/publish')
  @ApiOperation({ summary: 'Publish' })
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<HelpArticleSummary> {
    return this.articles.setPublished(id, true, superAdminActor(auth, getClientMeta(req)));
  }

  @Patch(':id/unpublish')
  @ApiOperation({ summary: 'Unpublish' })
  unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<HelpArticleSummary> {
    return this.articles.setPublished(id, false, superAdminActor(auth, getClientMeta(req)));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an article (hidden at once, record kept for the audit trail)' })
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentSuperAdmin() auth: SuperAdminAuthContext, @Req() req: Request): Promise<void> {
    await this.articles.remove(id, superAdminActor(auth, getClientMeta(req)));
  }
}

// Registers the Knowledge Base service and controllers.
@Module({
  controllers: [HelpArticlesController, SuperAdminHelpArticlesController],
  providers: [HelpArticlesService],
  // The AI Assistant answers from the same articles (owner request 2026-12-09).
  exports: [HelpArticlesService],
})
export class HelpArticlesModule {}
