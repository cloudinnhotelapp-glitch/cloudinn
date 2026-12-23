// Hotel website builder (owner request 2026-11-29 "Create Website"). One website per business; the business always comes
// from the signed-in Admin's session, never from the request, so an Admin can only ever reach their own website. The
// public side reads only published websites of active businesses, and only the images those websites use.
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import {
  RESERVED_WEBSITE_SLUGS,
  WEBSITE_IMAGE_MAX_BYTES,
  WEBSITE_SECTIONS,
  WEBSITE_COLOR_KEYS,
  allInOneVCard,
  WEBSITE_TABS,
  websiteTabOrder,
  businessFeaturesOn,
  resolveWebsite,
  slugifyHotelName,
  websiteFileIds,
  websiteUrl,
  type PublicWebsite,
  type WebsiteContent,
  type WebsiteFileKind,
  type WebsiteFileView,
  type WebsiteRoomOption,
  type WebsiteView,
  roomFeaturesText,
} from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { onlineRoomsReserved } from '../channel-manager/online-rooms.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import type { ClientMeta } from '../common/http/client-meta.js';
import type { PrivateFile } from '../common/http/private-file.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import type { Env } from '../config/env.validation.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { Prisma } from '../generated/prisma/client.js';
import { DISPLAY_WEBP, toWebp, webpFileName } from '../common/files/webp.js';
import { verifyUploadedFile, type UploadedFileInput, displayFileName } from '../guests/documents/file-checks.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SubscriptionAccessService } from '../subscriptions/subscription-access.service.js';
import type { SaveWebsiteDto } from './dto/website.dto.js';

// Most images one website may keep (logo, cover, about photo, gallery, and a margin for replaced ones).
const MAX_FILES = 80;
// Images not used by the draft or the published website are removed once they are this old (a fresh upload is not yet
// in the saved draft).
const UNUSED_FILE_GRACE_MS = 60 * 60 * 1000;
const IMAGES_ONLY = 'Only JPG and PNG images can be uploaded.';

// A website row as this service reads it.
type WebsiteRow = { id: string; businessId: string; slug: string; status: 'DRAFT' | 'PUBLISHED'; draft: Prisma.JsonValue; published: Prisma.JsonValue | null; publishedAt: Date | null; updatedAt: Date };

@Injectable()
export class WebsiteService {
  private readonly logger = new Logger(WebsiteService.name);
  private readonly baseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly subscriptions: SubscriptionAccessService,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config.get('WEBSITE_BASE_URL', { infer: true }) ?? config.get('FRONTEND_ORIGIN', { infer: true });
  }

  // The builder's view: the saved website, or (before the first save) content filled in from the business's details.
  async view(auth: BusinessAuthContext): Promise<WebsiteView> {
    const [website, roomTypes] = await Promise.all([this.findWebsite(auth.businessId), this.roomOptions(auth.businessId)]);
    if (!website) {
      const content = await this.defaultContent(auth.businessId, roomTypes);
      const slug = await this.freeSlug(content.hotelName, null);
      return { exists: false, slug, url: websiteUrl(slug, this.baseUrl), status: 'DRAFT', publishedAt: null, updatedAt: null, hasUnpublishedChanges: false, content, files: [], roomTypes, bookingAllowed: await this.bookingAllowed(auth.businessId) };
    }
    return this.toView(website, roomTypes);
  }

  // Saves the draft (creating the website on the first save); the public website changes only when it is published.
  async save(auth: BusinessAuthContext, dto: SaveWebsiteDto, meta: ClientMeta): Promise<WebsiteView> {
    const content = normalizeContent(dto.content);
    const roomTypes = await this.roomOptions(auth.businessId);
    const existing = await this.findWebsite(auth.businessId);
    await this.checkReferences(auth.businessId, existing?.id ?? null, content, roomTypes);
    const slug = dto.slug ?? existing?.slug ?? (await this.freeSlug(content.hotelName, null));
    if (dto.slug && dto.slug !== existing?.slug) await this.checkSlugFree(dto.slug, auth.businessId);
    try {
      const website = await this.prisma.$transaction(async (tx) => {
        const saved = existing
          ? await tx.website.update({ where: { id: existing.id }, data: { draft: content as unknown as Prisma.InputJsonValue, slug } })
          : await tx.website.create({ data: { businessId: auth.businessId, slug, draft: content as unknown as Prisma.InputJsonValue } });
        await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: existing ? 'website.saved' : 'website.created', entityType: 'Website', entityId: saved.id, metadata: { slug } }, tx);
        return saved;
      });
      await this.removeUnusedFiles(website.id);
      return this.toView(website, roomTypes);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('This website address is already used by another hotel. Choose a different one.');
      throw error;
    }
  }

  // Publishes the saved draft: the public website shows it from now on.
  async publish(auth: BusinessAuthContext, meta: ClientMeta): Promise<WebsiteView> {
    const existing = await this.findWebsite(auth.businessId);
    if (!existing) throw new BadRequestException(['Save the website before publishing it.']);
    const draft = existing.draft as unknown as WebsiteContent;
    if (!draft.hotelName || draft.hotelName.trim().length < 2) throw new BadRequestException(['Enter the hotel name before publishing.']);
    const website = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.website.update({ where: { id: existing.id }, data: { status: 'PUBLISHED', published: existing.draft as Prisma.InputJsonValue, publishedAt: new Date() } });
      await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'website.published', entityType: 'Website', entityId: saved.id, metadata: { slug: saved.slug } }, tx);
      return saved;
    });
    await this.removeUnusedFiles(website.id);
    return this.toView(website, await this.roomOptions(auth.businessId));
  }

  // Takes the website offline; the draft is kept.
  async unpublish(auth: BusinessAuthContext, meta: ClientMeta): Promise<WebsiteView> {
    const existing = await this.findWebsite(auth.businessId);
    if (!existing) throw new NotFoundException('This business has no website yet.');
    const website = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.website.update({ where: { id: existing.id }, data: { status: 'DRAFT', published: Prisma.DbNull, publishedAt: null } });
      await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'website.unpublished', entityType: 'Website', entityId: saved.id, metadata: { slug: saved.slug } }, tx);
      return saved;
    });
    await this.removeUnusedFiles(website.id);
    return this.toView(website, await this.roomOptions(auth.businessId));
  }

  // The website as it will look with the current draft (the builder's full-screen preview).
  async preview(auth: BusinessAuthContext): Promise<PublicWebsite> {
    const website = await this.findWebsite(auth.businessId);
    const roomTypes = await this.roomOptions(auth.businessId);
    const content = website ? (website.draft as unknown as WebsiteContent) : await this.defaultContent(auth.businessId, roomTypes);
    const slug = website?.slug ?? (await this.freeSlug(content.hotelName, null));
    return resolveWebsite(content, { slug, url: websiteUrl(slug, this.baseUrl), rooms: roomTypes, fileUrl: builderFileUrl, bookingAllowed: await this.bookingAllowed(auth.businessId) });
  }

  // Stores an uploaded image for the website (the website must have been saved once, which fixes its address).
  async upload(auth: BusinessAuthContext, kind: WebsiteFileKind, file: UploadedFileInput | undefined, meta: ClientMeta): Promise<WebsiteFileView> {
    verifyUploadedFile(file, { allowed: ['image/jpeg', 'image/png'], maxBytes: WEBSITE_IMAGE_MAX_BYTES, unsupported: IMAGES_ONLY });
    const website = await this.findWebsite(auth.businessId);
    if (!website) throw new BadRequestException(['Save the website before adding images.']);
    if ((await this.prisma.websiteFile.count({ where: { websiteId: website.id } })) >= MAX_FILES) {
      throw new BadRequestException([`This website already has ${MAX_FILES} images. Remove some photos and save before adding more.`]);
    }
    // Stored as compressed WebP (owner request 2026-12-08).
    const content = await toWebp(file!.buffer, DISPLAY_WEBP);
    const contentType = 'image/webp';
    const storageKey = `websites/${auth.businessId}/${randomUUID()}`;
    await this.storage.put(storageKey, content);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.websiteFile.create({ data: { websiteId: website.id, businessId: auth.businessId, kind, storageKey, contentType, sizeBytes: content.length, sha256: createHash('sha256').update(content).digest('hex'), originalFileName: webpFileName(displayFileName(file!.originalname)) } });
        await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'website.image_uploaded', entityType: 'WebsiteFile', entityId: created.id, metadata: { kind, contentType, sizeBytes: content.length } }, tx);
        return created;
      });
      return { id: row.id, kind: row.kind, url: builderFileUrl(row.id), name: row.originalFileName };
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => this.logger.warn('Could not remove a stored website image after a failed save.'));
      throw error;
    }
  }

  // An image of the caller's own website (for the builder and its preview).
  async file(auth: BusinessAuthContext, fileId: string): Promise<PrivateFile> {
    const row = await this.prisma.websiteFile.findFirst({ where: { id: fileId, businessId: auth.businessId } });
    if (!row) throw new NotFoundException('Image not found.');
    return this.readFile(row);
  }

  // The public website at an address, if it is published and its business is active.
  async publicSite(slug: string): Promise<PublicWebsite> {
    const website = await this.findPublished(slug);
    const roomTypes = await this.roomOptions(website.businessId);
    return resolveWebsite(website.published as unknown as WebsiteContent, { slug: website.slug, url: websiteUrl(website.slug, this.baseUrl), rooms: roomTypes, fileUrl: (id) => publicFileUrl(website.slug, id), bookingAllowed: await this.bookingOpen(website.businessId) });
  }

  // The hotel as a contact card for "Add to Contact" (owner request 2026-12-21): only what the website shows.
  async contactCard(slug: string): Promise<{ fileName: string; content: string }> {
    const website = await this.findPublished(slug);
    return { fileName: `${website.slug}.vcf`, content: allInOneVCard(website.published as unknown as WebsiteContent, websiteUrl(website.slug, this.baseUrl)) };
  }

  // An image of a published website, only when the published website uses it.
  async publicFile(slug: string, fileId: string): Promise<PrivateFile> {
    const website = await this.findPublished(slug);
    // Only images the published website shows: a gallery photo with Active unticked stays private (owner request 2026-12-01).
    const published = website.published as unknown as WebsiteContent;
    const hidden = [...(published.hiddenGalleryFileIds ?? []), ...(published.hiddenBannerFileIds ?? [])];
    if (!websiteFileIds(published).includes(fileId) || hidden.includes(fileId)) throw new NotFoundException('Image not found.');
    const row = await this.prisma.websiteFile.findFirst({ where: { id: fileId, websiteId: website.id } });
    if (!row) throw new NotFoundException('Image not found.');
    return this.readFile(row);
  }

  // Whether the Super Admin allowed "Book from Website" for the business (owner request 2026-12-21).
  private async bookingAllowed(businessId: string): Promise<boolean> {
    const business = await this.prisma.business.findUnique({ where: { id: businessId }, select: { disabledFeatures: true, enabledFeatures: true } });
    return business !== null && businessFeaturesOn(business.disabledFeatures, business.enabledFeatures).includes('websiteBooking');
  }

  // Whether visitors can book now: allowed, and the business's plan is running (nobody could see the booking otherwise).
  async bookingOpen(businessId: string): Promise<boolean> {
    return (await this.bookingAllowed(businessId)) && (await this.subscriptions.hasAccess(businessId));
  }

  // Loads a published website of an active, not archived business, or answers 404 (the same for every reason).
  async findPublished(slug: string) {
    const website = await this.prisma.website.findFirst({ where: { slug: slug.toLowerCase(), status: 'PUBLISHED', business: { status: 'ACTIVE', archivedAt: null } } });
    if (!website || website.published === null) throw new NotFoundException('Website not found.');
    return website;
  }

  // Reads a stored image.
  private async readFile(row: { id: string; kind: string; contentType: string; storageKey: string }): Promise<PrivateFile> {
    const content = await this.storage.read(row.storageKey);
    if (!content) throw new NotFoundException('This image is no longer available.');
    const extension = row.contentType === 'image/webp' ? 'webp' : row.contentType === 'image/png' ? 'png' : 'jpg';
    return { fileName: `${row.kind.toLowerCase()}-${row.id}.${extension}`, contentType: row.contentType, content };
  }

  // The business's website, if it has one.
  private findWebsite(businessId: string): Promise<WebsiteRow | null> {
    return this.prisma.website.findUnique({ where: { businessId } });
  }

  // Room types the website can show: the business's current, active room types at its active locations.
  // Room numbers leave out the Channel Manager's Online rooms while it is on, because the website does not sell them (owner
  // question 2026-12-22 "moved rooms showing on website why?").
  private async roomOptions(businessId: string): Promise<WebsiteRoomOption[]> {
    const keepOnline = await onlineRoomsReserved(this.prisma, businessId);
    const rows = await this.prisma.roomType.findMany({
      where: { businessId, isActive: true, archivedAt: null, location: { status: 'ACTIVE', archivedAt: null } },
      include: {
        rooms: { where: { archivedAt: null, operationalStatus: 'ACTIVE', ...(keepOnline ? { salesPool: 'DIRECT' as const } : {}) }, select: { roomNumber: true } },
        location: { select: { name: true, currencyCode: true, taxRatePercent: true, standardCheckInTime: true, standardCheckOutTime: true } },
      },
      orderBy: [{ location: { name: 'asc' } }, { name: 'asc' }],
    });
    const collator = new Intl.Collator('en', { numeric: true });
    return rows.map((row) => ({ id: row.id, roomNumbers: row.rooms.map((room) => room.roomNumber).sort(collator.compare), features: roomFeaturesText(row), name: row.name, description: row.description, capacity: row.defaultCapacity, rate: row.defaultStandardRate.toFixed(2), currencyCode: row.location.currencyCode, taxed: row.location.taxRatePercent.greaterThan(0), locationName: row.location.name, checkInTime: row.location.standardCheckInTime, checkOutTime: row.location.standardCheckOutTime }));
  }

  // Content for a business that has no website yet, filled in from its CloudMyHotel details (nothing is copied until saved).
  private async defaultContent(businessId: string, roomTypes: WebsiteRoomOption[]): Promise<WebsiteContent> {
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true, contactEmail: true, contactPhone: true, address: true } });
    const location = await this.prisma.location.findFirst({ where: { businessId, status: 'ACTIVE', archivedAt: null }, orderBy: { createdAt: 'asc' }, select: { address: true, phone: true, googleReviewUrl: true } });
    const phone = business.contactPhone ?? location?.phone ?? '';
    return {
      hotelName: business.name,
      tagline: '',
      description: '',
      phone,
      email: business.contactEmail ?? '',
      whatsapp: phone,
      address: location?.address ?? business.address ?? '',
      city: '',
      country: '',
      mapsUrl: '',
      logoFileId: null,
      accent: 'BROWN',
      colors: {},
      tabOrder: [...WEBSITE_TABS],
      heroFileId: null,
      bannerFileIds: [],
      hiddenBannerFileIds: [],
      ctaLabel: '',
      onlineBooking: true,
      showRoomNumbers: true,
      sections: Object.fromEntries(WEBSITE_SECTIONS.map((section) => [section, true])) as WebsiteContent['sections'],
      aboutTitle: 'About Our Hotel',
      aboutText: '',
      aboutFileId: null,
      roomTypeIds: roomTypes.map((room) => room.id),
      roomPhotos: [],
      amenities: ['WIFI', 'AC', 'FRONT_DESK_24H'],
      customAmenities: [],
      galleryFileIds: [],
      hiddenGalleryFileIds: [],
      social: { facebook: '', instagram: '', youtube: '', x: '', tripadvisor: '', googleReview: location?.googleReviewUrl ?? '' },
      seoTitle: '',
      seoDescription: '',
    };
  }

  // Refuses images that are not this website's and rooms that are not the business's current room types.
  private async checkReferences(businessId: string, websiteId: string | null, content: WebsiteContent, roomTypes: WebsiteRoomOption[]): Promise<void> {
    const roomIds = new Set(roomTypes.map((room) => room.id));
    if ([...content.roomTypeIds, ...content.roomPhotos.map((photo) => photo.roomTypeId), ...(content.roomDetails ?? []).map((details) => details.roomTypeId)].some((id) => !roomIds.has(id))) throw new BadRequestException(['One of the chosen rooms no longer exists. Reload the page and choose the rooms again.']);
    const fileIds = [...new Set(websiteFileIds(content))];
    if (fileIds.length === 0) return;
    const found = websiteId ? await this.prisma.websiteFile.count({ where: { id: { in: fileIds }, websiteId, businessId } }) : 0;
    if (found !== fileIds.length) throw new BadRequestException(['One of the images is not available any more. Upload it again.']);
  }

  // A free website address for a hotel name: the name itself, or the name with -2, -3, … when it is taken.
  private async freeSlug(hotelName: string, ownBusinessId: string | null): Promise<string> {
    const base = slugifyHotelName(hotelName);
    for (let n = 1; n <= 200; n++) {
      const candidate = n === 1 ? base : `${base.slice(0, 46)}-${n}`;
      if (RESERVED_WEBSITE_SLUGS.has(candidate)) continue;
      const taken = await this.prisma.website.findUnique({ where: { slug: candidate }, select: { businessId: true } });
      // Not another hotel's All-in-One page address either (owner request 2026-12-10).
      const page = await this.prisma.allInOnePage.findUnique({ where: { slug: candidate }, select: { businessId: true } });
      if ((!taken || taken.businessId === ownBusinessId) && (!page || page.businessId === ownBusinessId)) return candidate;
    }
    return `${base.slice(0, 40)}-${randomUUID().slice(0, 8)}`;
  }

  // Refuses an address that is reserved or used by another business.
  private async checkSlugFree(slug: string, businessId: string): Promise<void> {
    if (RESERVED_WEBSITE_SLUGS.has(slug)) throw new BadRequestException(['This website address is reserved. Choose a different one.']);
    const taken = await this.prisma.website.findUnique({ where: { slug }, select: { businessId: true } });
    // Another hotel's All-in-One page (<address>/go) counts as taken too (owner request 2026-12-10).
    const page = await this.prisma.allInOnePage.findUnique({ where: { slug }, select: { businessId: true } });
    if ((taken && taken.businessId !== businessId) || (page && page.businessId !== businessId)) throw new ConflictException('This website address is already used by another hotel. Choose a different one.');
  }

  // Removes images neither the draft nor the published website uses (after a grace period for fresh uploads).
  private async removeUnusedFiles(websiteId: string): Promise<void> {
    const website = await this.prisma.website.findUnique({ where: { id: websiteId }, select: { draft: true, published: true } });
    if (!website) return;
    const used = new Set([...websiteFileIds(website.draft as unknown as WebsiteContent), ...websiteFileIds(website.published as unknown as WebsiteContent | null)]);
    const unused = await this.prisma.websiteFile.findMany({ where: { websiteId, id: { notIn: [...used] }, createdAt: { lt: new Date(Date.now() - UNUSED_FILE_GRACE_MS) } }, select: { id: true, storageKey: true } });
    if (unused.length === 0) return;
    await this.prisma.websiteFile.deleteMany({ where: { id: { in: unused.map((row) => row.id) } } });
    for (const row of unused) await this.storage.delete(row.storageKey).catch(() => this.logger.warn('Could not remove an unused website image.'));
  }

  // The builder's view of a saved website.
  private async toView(website: WebsiteRow, roomTypes: WebsiteRoomOption[]): Promise<WebsiteView> {
    const files = await this.prisma.websiteFile.findMany({ where: { websiteId: website.id }, select: { id: true, kind: true, originalFileName: true }, orderBy: { createdAt: 'asc' } });
    return {
      exists: true,
      slug: website.slug,
      url: websiteUrl(website.slug, this.baseUrl),
      status: website.status,
      publishedAt: website.publishedAt?.toISOString() ?? null,
      updatedAt: website.updatedAt.toISOString(),
      hasUnpublishedChanges: website.status === 'PUBLISHED' && JSON.stringify(website.draft) !== JSON.stringify(website.published),
      // Websites saved before room photos existed (2026-11-29) have none.
      content: { ...(website.draft as unknown as WebsiteContent), roomPhotos: (website.draft as unknown as WebsiteContent).roomPhotos ?? [] },
      files: files.map((row) => ({ id: row.id, kind: row.kind, url: builderFileUrl(row.id), name: row.originalFileName })),
      roomTypes,
      bookingAllowed: await this.bookingAllowed(website.businessId),
    };
  }
}

// Address of an image for the builder (signed-in Admin only).
function builderFileUrl(fileId: string): string {
  return `/api/v1/website/files/${fileId}`;
}

// Address of an image on the public website.
function publicFileUrl(slug: string, fileId: string): string {
  return `/api/v1/public/websites/${slug}/files/${fileId}`;
}

// The banner fields of saved content: the banners in order (no repeats), the hidden ones among them, and the cover photo as
// the first active banner.
function normalizeBanners(dto: SaveWebsiteDto['content']): Pick<WebsiteContent, 'heroFileId' | 'bannerFileIds' | 'hiddenBannerFileIds'> {
  const bannerFileIds = [...new Set(dto.bannerFileIds ?? (dto.heroFileId ? [dto.heroFileId] : []))];
  const hiddenBannerFileIds = [...new Set(dto.hiddenBannerFileIds ?? [])].filter((id) => bannerFileIds.includes(id));
  return { heroFileId: bannerFileIds.find((id) => !hiddenBannerFileIds.includes(id)) ?? null, bannerFileIds, hiddenBannerFileIds };
}

// Puts the validated content into a fixed key order (so "unpublished changes" compares like with like) and drops
// duplicate room and gallery entries.
function normalizeContent(dto: SaveWebsiteDto['content']): WebsiteContent {
  return {
    hotelName: dto.hotelName,
    tagline: dto.tagline,
    description: dto.description,
    phone: dto.phone,
    email: dto.email,
    whatsapp: dto.whatsapp,
    address: dto.address,
    city: dto.city,
    country: dto.country,
    mapsUrl: dto.mapsUrl,
    logoFileId: dto.logoFileId ?? null,
    accent: dto.accent,
    // Colours and tab order (owner request 2026-12-01): only the colours picked, in lower case; each tab once.
    colors: Object.fromEntries(WEBSITE_COLOR_KEYS.filter((key) => dto.colors?.[key]).map((key) => [key, dto.colors![key]!.toLowerCase()])),
    tabOrder: websiteTabOrder({ tabOrder: dto.tabOrder }),
    // Banners (owner request 2026-12-01): the list in order, or the single cover photo sent by an older page; the cover
    // photo is the first active banner.
    ...normalizeBanners(dto),
    ctaLabel: dto.ctaLabel,
    onlineBooking: dto.onlineBooking ?? true,
    showRoomNumbers: dto.showRoomNumbers ?? true,
    sections: Object.fromEntries(WEBSITE_SECTIONS.map((section) => [section, dto.sections[section]])) as WebsiteContent['sections'],
    aboutTitle: dto.aboutTitle,
    aboutText: dto.aboutText,
    aboutFileId: dto.aboutFileId ?? null,
    roomTypeIds: [...new Set(dto.roomTypeIds)],
    // One photo per room type (the last one given wins).
    roomPhotos: [...new Map(dto.roomPhotos.map((photo) => [photo.roomTypeId, { roomTypeId: photo.roomTypeId, fileId: photo.fileId }])).values()],
    // Room photos and website-only details (owner request 2026-12-01): one entry per room type (the last one given wins),
    // each photo once; a rate is kept with two decimals.
    roomDetails: [
      ...new Map(
        (dto.roomDetails ?? []).map((details) => [
          details.roomTypeId,
          { roomTypeId: details.roomTypeId, fileIds: [...new Set(details.fileIds)], name: details.name, description: details.description, rate: details.rate ? Number(details.rate).toFixed(2) : '', capacity: details.capacity ?? null, ...(details.oldRate ? { oldRate: Number(details.oldRate).toFixed(2) } : {}) },
        ]),
      ).values(),
    ],
    amenities: [...new Set(dto.amenities)],
    customAmenities: dto.customAmenities.map((label) => label.trim()).filter(Boolean),
    galleryFileIds: [...new Set(dto.galleryFileIds)],
    // Hidden photos must be in the gallery (owner request 2026-12-01).
    hiddenGalleryFileIds: [...new Set(dto.hiddenGalleryFileIds ?? [])].filter((id) => dto.galleryFileIds.includes(id)),
    social: { facebook: dto.social.facebook, instagram: dto.social.instagram, youtube: dto.social.youtube, x: dto.social.x, tripadvisor: dto.social.tripadvisor, googleReview: dto.social.googleReview },
    seoTitle: dto.seoTitle,
    seoDescription: dto.seoDescription,
  };
}
