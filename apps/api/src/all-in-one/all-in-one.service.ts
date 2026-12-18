// All-in-One QR page builder (owner requests 2026-12-10: "all in one Qr … abc.cloudinn.com/go", then "create this page
// like we did on create website adding links and preview after publishing link generate"). One page per business, built
// like Create Website: a draft filled in from the business's details, saved and published by its Admin, shown to the
// public at <CloudMyHotel address>/<address>/go only while published. The business always comes from the signed-in Admin's
// session, never from the request. The public side reads only published pages of active businesses, and only the logo
// the published page uses.
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import {
  ALL_IN_ONE_DEFAULT_COLOR,
  ALL_IN_ONE_SOCIAL_KEYS,
  RESERVED_WEBSITE_SLUGS,
  WEBSITE_IMAGE_MAX_BYTES,
  allInOneUrl,
  allInOneVCard,
  resolveAllInOne,
  slugifyHotelName,
  websiteUrl,
  type AllInOneContent,
  type AllInOneView,
  type PublicAllInOne,
  type WebsiteContent,
} from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import { DISPLAY_WEBP, toWebp, webpFileName } from '../common/files/webp.js';
import type { ClientMeta } from '../common/http/client-meta.js';
import type { PrivateFile } from '../common/http/private-file.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import type { Env } from '../config/env.validation.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { Prisma } from '../generated/prisma/client.js';
import { displayFileName, verifyUploadedFile, type UploadedFileInput } from '../guests/documents/file-checks.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SaveAllInOneDto } from './all-in-one.dto.js';

// Most images one page may keep (the logo, and a margin for replaced ones).
const MAX_FILES = 20;
// Images neither the draft nor the published page uses are removed once they are this old (a fresh upload is not yet in
// the saved draft).
const UNUSED_FILE_GRACE_MS = 60 * 60 * 1000;

type PageRow = { id: string; businessId: string; slug: string; status: 'DRAFT' | 'PUBLISHED'; draft: Prisma.JsonValue; published: Prisma.JsonValue | null; publishedAt: Date | null; updatedAt: Date };

@Injectable()
export class AllInOneService {
  private readonly logger = new Logger(AllInOneService.name);
  private readonly baseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config.get('WEBSITE_BASE_URL', { infer: true }) ?? config.get('FRONTEND_ORIGIN', { infer: true });
  }

  // The builder's view: the saved page, or (before the first save) content filled in from the business and its website.
  async view(auth: BusinessAuthContext): Promise<AllInOneView> {
    const page = await this.findPage(auth.businessId);
    if (page) return this.toView(page);
    const { content, slug } = await this.defaults(auth.businessId);
    return { exists: false, slug, url: allInOneUrl(slug, this.baseUrl), status: 'DRAFT', publishedAt: null, updatedAt: null, hasUnpublishedChanges: false, content, files: [] };
  }

  // Saves the draft (creating the page on the first save); the public page changes only when it is published.
  async save(auth: BusinessAuthContext, dto: SaveAllInOneDto, meta: ClientMeta): Promise<AllInOneView> {
    const content = normalize(dto.content);
    const existing = await this.findPage(auth.businessId);
    if (content.logoFileId) {
      const found = existing ? await this.prisma.allInOneFile.count({ where: { id: content.logoFileId, pageId: existing.id, businessId: auth.businessId } }) : 0;
      if (found !== 1) throw new BadRequestException(['The logo is not available any more. Upload it again.']);
    }
    const slug = dto.slug ?? existing?.slug ?? (await this.defaults(auth.businessId)).slug;
    if (slug !== existing?.slug) await this.checkSlugFree(slug, auth.businessId);
    try {
      const page = await this.prisma.$transaction(async (tx) => {
        const json = content as unknown as Prisma.InputJsonValue;
        const saved = existing ? await tx.allInOnePage.update({ where: { id: existing.id }, data: { draft: json, slug } }) : await tx.allInOnePage.create({ data: { businessId: auth.businessId, slug, draft: json } });
        await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: existing ? 'all_in_one.saved' : 'all_in_one.created', entityType: 'AllInOnePage', entityId: saved.id, metadata: { slug } }, tx);
        return saved;
      });
      await this.removeUnusedFiles(page.id);
      return this.toView(page);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('This address is already used by another hotel. Choose a different one.');
      throw error;
    }
  }

  // Publishes the saved draft: the public page shows it from now on, at its link.
  async publish(auth: BusinessAuthContext, meta: ClientMeta): Promise<AllInOneView> {
    const existing = await this.findPage(auth.businessId);
    if (!existing) throw new BadRequestException(['Save the page before publishing it.']);
    const page = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.allInOnePage.update({ where: { id: existing.id }, data: { status: 'PUBLISHED', published: existing.draft as Prisma.InputJsonValue, publishedAt: new Date() } });
      await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'all_in_one.published', entityType: 'AllInOnePage', entityId: saved.id, metadata: { slug: saved.slug } }, tx);
      return saved;
    });
    await this.removeUnusedFiles(page.id);
    return this.toView(page);
  }

  // Takes the page offline; the draft is kept.
  async unpublish(auth: BusinessAuthContext, meta: ClientMeta): Promise<AllInOneView> {
    const existing = await this.findPage(auth.businessId);
    if (!existing) throw new NotFoundException('This business has no All-in-One page yet.');
    const page = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.allInOnePage.update({ where: { id: existing.id }, data: { status: 'DRAFT', published: Prisma.DbNull, publishedAt: null } });
      await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'all_in_one.unpublished', entityType: 'AllInOnePage', entityId: saved.id, metadata: { slug: saved.slug } }, tx);
      return saved;
    });
    await this.removeUnusedFiles(page.id);
    return this.toView(page);
  }

  // Stores an uploaded logo (the page must have been saved once, which fixes its address).
  async upload(auth: BusinessAuthContext, file: UploadedFileInput | undefined, meta: ClientMeta): Promise<AllInOneView['files'][number]> {
    verifyUploadedFile(file, { allowed: ['image/jpeg', 'image/png'], maxBytes: WEBSITE_IMAGE_MAX_BYTES, unsupported: 'Only JPG and PNG images can be uploaded.' });
    const page = await this.findPage(auth.businessId);
    if (!page) throw new BadRequestException(['Save the page before adding a logo.']);
    if ((await this.prisma.allInOneFile.count({ where: { pageId: page.id } })) >= MAX_FILES) throw new BadRequestException([`This page already has ${MAX_FILES} images. Save the page, then try again in an hour.`]);
    const content = await toWebp(file!.buffer, DISPLAY_WEBP);
    const storageKey = `all-in-one/${auth.businessId}/${randomUUID()}`;
    await this.storage.put(storageKey, content);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.allInOneFile.create({ data: { pageId: page.id, businessId: auth.businessId, storageKey, contentType: 'image/webp', sizeBytes: content.length, sha256: createHash('sha256').update(content).digest('hex'), originalFileName: webpFileName(displayFileName(file!.originalname)) } });
        await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'all_in_one.image_uploaded', entityType: 'AllInOneFile', entityId: created.id, metadata: { contentType: 'image/webp', sizeBytes: content.length } }, tx);
        return created;
      });
      return { id: row.id, url: builderFileUrl(row.id), name: row.originalFileName };
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => this.logger.warn('Could not remove a stored All-in-One image after a failed save.'));
      throw error;
    }
  }

  // An image of the caller's own page (for the builder and its preview).
  async file(auth: BusinessAuthContext, fileId: string): Promise<PrivateFile> {
    const row = await this.prisma.allInOneFile.findFirst({ where: { id: fileId, businessId: auth.businessId } });
    if (!row) throw new NotFoundException('Image not found.');
    return this.readFile(row);
  }

  // The public page at an address, if it is published and its business is active.
  async publicPage(slug: string): Promise<PublicAllInOne> {
    const page = await this.findPublished(slug);
    return this.resolve(page.published as unknown as AllInOneContent, page.slug, (id) => publicFileUrl(page.slug, id));
  }

  // The logo of a published page, only when the published page uses it.
  async publicFile(slug: string, fileId: string): Promise<PrivateFile> {
    const page = await this.findPublished(slug);
    if ((page.published as unknown as AllInOneContent).logoFileId !== fileId) throw new NotFoundException('Image not found.');
    const row = await this.prisma.allInOneFile.findFirst({ where: { id: fileId, pageId: page.id } });
    if (!row) throw new NotFoundException('Image not found.');
    return this.readFile(row);
  }

  // The business as a contact card ("Save contact"), only while the published page shows that button.
  async contactCard(slug: string): Promise<{ fileName: string; content: string }> {
    const page = await this.findPublished(slug);
    const content = page.published as unknown as AllInOneContent;
    if (!content.saveContact) throw new NotFoundException('Page not found.');
    return { fileName: `${page.slug}.vcf`, content: allInOneVCard(content, allInOneUrl(page.slug, this.baseUrl)) };
  }

  private resolve(content: AllInOneContent, slug: string, fileUrl: (id: string) => string): PublicAllInOne {
    return resolveAllInOne(content, { slug, url: allInOneUrl(slug, this.baseUrl), fileUrl, contactCardUrl: `/api/v1/public/all-in-one/${slug}/contact.vcf` });
  }

  // Loads a published page of an active, not archived business, or answers 404 (the same for every reason).
  private async findPublished(slug: string) {
    const page = await this.prisma.allInOnePage.findFirst({ where: { slug: slug.toLowerCase(), status: 'PUBLISHED', business: { status: 'ACTIVE', archivedAt: null } } });
    if (!page || page.published === null) throw new NotFoundException('Page not found.');
    return page;
  }

  private async readFile(row: { id: string; contentType: string; storageKey: string }): Promise<PrivateFile> {
    const content = await this.storage.read(row.storageKey);
    if (!content) throw new NotFoundException('This image is no longer available.');
    return { fileName: `logo-${row.id}.webp`, contentType: row.contentType, content };
  }

  private findPage(businessId: string): Promise<PageRow | null> {
    return this.prisma.allInOnePage.findUnique({ where: { businessId } });
  }

  // Content and address for a business without a page: its details, and its website's (address, links, tagline) when it
  // has one, so the page reads <website address>/go like the owner's example.
  private async defaults(businessId: string): Promise<{ content: AllInOneContent; slug: string }> {
    const [business, location, website] = await Promise.all([
      this.prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true, contactEmail: true, contactPhone: true, address: true } }),
      this.prisma.location.findFirst({ where: { businessId, status: 'ACTIVE', archivedAt: null }, orderBy: { createdAt: 'asc' }, select: { address: true, phone: true, googleReviewUrl: true } }),
      this.prisma.website.findUnique({ where: { businessId }, select: { slug: true, status: true, draft: true } }),
    ]);
    const site = website?.draft as unknown as WebsiteContent | undefined;
    const phone = site?.phone || business.contactPhone || location?.phone || '';
    const content: AllInOneContent = {
      hotelName: site?.hotelName || business.name,
      tagline: site?.tagline ?? '',
      address: site?.address || location?.address || business.address || '',
      city: site?.city ?? '',
      logoFileId: null,
      themeColor: ALL_IN_ONE_DEFAULT_COLOR,
      phone,
      whatsapp: site?.whatsapp || phone,
      email: site?.email || business.contactEmail || '',
      mapsUrl: site?.mapsUrl ?? '',
      googleReview: site?.social?.googleReview || location?.googleReviewUrl || '',
      websiteUrl: website?.status === 'PUBLISHED' ? websiteUrl(website.slug, this.baseUrl) : '',
      social: Object.fromEntries(ALL_IN_ONE_SOCIAL_KEYS.map((key) => [key, site?.social?.[key] ?? ''])) as AllInOneContent['social'],
      customLinks: [],
      upiId: '',
      saveContact: true,
    };
    const slug = website && !(await this.slugTakenByOther(website.slug, businessId)) ? website.slug : await this.freeSlug(content.hotelName, businessId);
    return { content, slug };
  }

  // A free address for a name: the name itself, or the name with -2, -3, … when it is taken.
  private async freeSlug(name: string, businessId: string): Promise<string> {
    const base = slugifyHotelName(name);
    for (let n = 1; n <= 200; n++) {
      const candidate = n === 1 ? base : `${base.slice(0, 46)}-${n}`;
      if (!RESERVED_WEBSITE_SLUGS.has(candidate) && !(await this.slugTakenByOther(candidate, businessId))) return candidate;
    }
    return `${base.slice(0, 40)}-${randomUUID().slice(0, 8)}`;
  }

  // Whether another business uses this address, for its All-in-One page or its website (so /<address> and
  // /<address>/go never belong to two different hotels).
  private async slugTakenByOther(slug: string, businessId: string): Promise<boolean> {
    const [page, website] = await Promise.all([this.prisma.allInOnePage.findUnique({ where: { slug }, select: { businessId: true } }), this.prisma.website.findUnique({ where: { slug }, select: { businessId: true } })]);
    return Boolean((page && page.businessId !== businessId) || (website && website.businessId !== businessId));
  }

  private async checkSlugFree(slug: string, businessId: string): Promise<void> {
    if (RESERVED_WEBSITE_SLUGS.has(slug)) throw new BadRequestException(['This address is reserved. Choose a different one.']);
    if (await this.slugTakenByOther(slug, businessId)) throw new ConflictException('This address is already used by another hotel. Choose a different one.');
  }

  // Removes images neither the draft nor the published page uses (after a grace period for fresh uploads).
  private async removeUnusedFiles(pageId: string): Promise<void> {
    const page = await this.prisma.allInOnePage.findUnique({ where: { id: pageId }, select: { draft: true, published: true } });
    if (!page) return;
    const used = [(page.draft as unknown as AllInOneContent).logoFileId, (page.published as unknown as AllInOneContent | null)?.logoFileId].filter((id): id is string => Boolean(id));
    const unused = await this.prisma.allInOneFile.findMany({ where: { pageId, id: { notIn: used }, createdAt: { lt: new Date(Date.now() - UNUSED_FILE_GRACE_MS) } }, select: { id: true, storageKey: true } });
    if (unused.length === 0) return;
    await this.prisma.allInOneFile.deleteMany({ where: { id: { in: unused.map((row) => row.id) } } });
    for (const row of unused) await this.storage.delete(row.storageKey).catch(() => this.logger.warn('Could not remove an unused All-in-One image.'));
  }

  private async toView(page: PageRow): Promise<AllInOneView> {
    const files = await this.prisma.allInOneFile.findMany({ where: { pageId: page.id }, select: { id: true, originalFileName: true }, orderBy: { createdAt: 'asc' } });
    return {
      exists: true,
      slug: page.slug,
      url: allInOneUrl(page.slug, this.baseUrl),
      status: page.status,
      publishedAt: page.publishedAt?.toISOString() ?? null,
      updatedAt: page.updatedAt.toISOString(),
      hasUnpublishedChanges: page.status === 'PUBLISHED' && JSON.stringify(page.draft) !== JSON.stringify(page.published),
      content: page.draft as unknown as AllInOneContent,
      files: files.map((row) => ({ id: row.id, url: builderFileUrl(row.id), name: row.originalFileName })),
    };
  }
}

function builderFileUrl(fileId: string): string {
  return `/api/v1/all-in-one/files/${fileId}`;
}

function publicFileUrl(slug: string, fileId: string): string {
  return `/api/v1/public/all-in-one/${slug}/files/${fileId}`;
}

// The validated content in a fixed key order (so "unpublished changes" compares like with like); the colour in lower case.
function normalize(dto: SaveAllInOneDto['content']): AllInOneContent {
  return {
    hotelName: dto.hotelName,
    tagline: dto.tagline,
    address: dto.address,
    city: dto.city,
    logoFileId: dto.logoFileId ?? null,
    themeColor: dto.themeColor.toLowerCase(),
    phone: dto.phone,
    whatsapp: dto.whatsapp,
    email: dto.email,
    mapsUrl: dto.mapsUrl,
    googleReview: dto.googleReview,
    websiteUrl: dto.websiteUrl,
    social: { instagram: dto.social.instagram, facebook: dto.social.facebook, youtube: dto.social.youtube, x: dto.social.x, tripadvisor: dto.social.tripadvisor },
    customLinks: dto.customLinks.map((link) => ({ label: link.label, url: link.url })),
    upiId: dto.upiId,
    saveContact: dto.saveContact,
  };
}
