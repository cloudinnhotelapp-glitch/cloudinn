// Guest offers sent one by one on WhatsApp (owner request 2026-12-07). Staff add an offer (image, title, description) and
// open WhatsApp's "click to chat" for each guest who agreed to receive offers; CloudMyHotel sends nothing and only records
// that WhatsApp was opened ("sent"), so the tracking list shows who was sent the offer and who not yet. The business
// always comes from the session. The offer's public page (unguessable token) shows the image to the guest.
// When the business has WhatsApp Business set up (owner request 2026-12-07 "send image directly to whatsapp"), the
// offer is sent straight to the guest instead: the picture uploaded to Meta and sent with the approved template
// "cloudinn_ad" (the picture as its header; the guest's first name, the title, and the description and link).
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  clickToChatPhone,
  explainWhatsAppError,
  OFFER_IMAGE_MAX_BYTES,
  OFFER_PREVIEW_MAX_BYTES,
  offerPath,
  type GuestOfferCounts,
  type GuestOfferSummary,
  type OfferAudienceList,
  type OfferRecipientList,
  type OfferRecipientRow,
  type PublicOffer,
} from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import type { ClientMeta } from '../common/http/client-meta.js';
import type { PrivateFile } from '../common/http/private-file.js';
import { businessUserActor } from '../common/tenancy/property-scope.js';
import type { Env } from '../config/env.validation.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { displayFileName, verifyUploadedFile, type UploadedFileInput } from '../guests/documents/file-checks.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { adTemplateParameters, WhatsAppApiError, WhatsAppCloudClient, type WhatsAppSender } from '../whatsapp/whatsapp-cloud.client.js';
import { WhatsAppSettingsService } from '../whatsapp/whatsapp-settings.js';
import type { CreateOfferDto, OfferRecipientsQueryDto } from './offers.dto.js';

// Where an offer's link-preview copy is stored, next to its image.
const previewKey = (imageStorageKey: string) => `${imageStorageKey}-preview`;

// How long an image uploaded to Meta is reused for the next guests of the same offer (Meta keeps it 30 days).
const MEDIA_REUSE_MS = 24 * 60 * 60 * 1000;

// A public token: 32 letters and digits (no look-alikes).
const TOKEN_PATTERN = /^[A-Za-z0-9]{32}$/;
function generateToken(): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';
  for (let i = 0; i < 32; i++) token += alphabet[randomInt(alphabet.length)];
  return token;
}

// An offer row with who added it.
type OfferRow = { id: string; title: string; description: string | null; publicToken: string; originalFileName: string; createdAt: Date; createdBy: { id: string; name: string } };

// A guest who can be sent offers: agreed to receive them and has a usable WhatsApp number (one guest per number).
type Recipient = { guestId: string; fullName: string; phone: string };
// Those guests, and how many agreed but have no usable number.
type Audience = { recipients: Recipient[]; noNumber: number };

@Injectable()
export class OffersService {
  private readonly logger = new Logger(OffersService.name);
  private readonly webOrigin: string;
  // Meta's ID of each offer's uploaded image, per WhatsApp number, so one offer's picture is uploaded once a day.
  private readonly media = new Map<string, { id: string; at: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly whatsapp: WhatsAppSettingsService,
    private readonly client: WhatsAppCloudClient,
    config: ConfigService<Env, true>,
  ) {
    this.webOrigin = config.get('FRONTEND_ORIGIN', { infer: true }).replace(/\/+$/, '');
  }

  // The business's current offers, newest first, with their counts.
  async list(auth: BusinessAuthContext): Promise<GuestOfferSummary[]> {
    const [rows, audience] = await Promise.all([
      this.prisma.guestOffer.findMany({ where: { businessId: auth.businessId, deletedAt: null }, include: { createdBy: { select: { id: true, name: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
      this.audience(auth.businessId),
    ]);
    const sentGuests = await this.prisma.guestOfferSend.findMany({ where: { businessId: auth.businessId, offerId: { in: rows.map((r) => r.id) } }, select: { offerId: true, guestId: true } });
    return rows.map((row) => this.summary(row, this.counts(audience, new Set(sentGuests.filter((s) => s.offerId === row.id).map((s) => s.guestId)))));
  }

  // Verifies and stores the image, then records the offer; the file is removed again if the record cannot be saved.
  async create(auth: BusinessAuthContext, dto: CreateOfferDto, file: UploadedFileInput | undefined, meta: ClientMeta): Promise<GuestOfferSummary> {
    const contentType = verifyUploadedFile(file, { allowed: ['image/jpeg', 'image/png'], maxBytes: OFFER_IMAGE_MAX_BYTES, unsupported: 'Only JPG and PNG images can be uploaded.' });
    const content = file!.buffer;
    const imageStorageKey = `guest-offers/${auth.businessId}/${randomUUID()}`;
    await this.storage.put(imageStorageKey, content);
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.guestOffer.create({
          data: {
            businessId: auth.businessId,
            title: dto.title,
            description: dto.description ?? null,
            publicToken: generateToken(),
            imageStorageKey,
            imageContentType: contentType,
            imageSizeBytes: content.length,
            imageSha256: createHash('sha256').update(content).digest('hex'),
            originalFileName: displayFileName(file!.originalname),
            createdByUserId: auth.userId,
          },
          include: { createdBy: { select: { id: true, name: true } } },
        });
        await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'guest_offer.created', entityType: 'GuestOffer', entityId: row.id, metadata: { contentType, sizeBytes: content.length } }, tx);
        return row;
      });
      return this.summary(created, this.counts(await this.audience(auth.businessId), new Set()));
    } catch (error) {
      await this.storage.delete(imageStorageKey).catch(() => this.logger.warn('Could not remove a stored offer image after a failed save.'));
      throw error;
    }
  }

  // The image of a current offer of the caller's business.
  async image(auth: BusinessAuthContext, offerId: string): Promise<PrivateFile> {
    return this.readImage(await this.findOrThrow(auth, offerId));
  }

  // Stores the small JPG copy of the offer image that WhatsApp shows as the link's preview (made by the browser when the
  // offer is saved, owner request 2026-12-07 "link preview"); a later one replaces it.
  async savePreview(auth: BusinessAuthContext, offerId: string, file: UploadedFileInput | undefined, meta: ClientMeta): Promise<void> {
    const offer = await this.findOrThrow(auth, offerId);
    verifyUploadedFile(file, { allowed: ['image/jpeg'], maxBytes: OFFER_PREVIEW_MAX_BYTES, unsupported: 'The preview must be a JPG image.' });
    await this.storage.put(previewKey(offer.imageStorageKey), file!.buffer);
    await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'guest_offer.preview_saved', entityType: 'GuestOffer', entityId: offer.id, metadata: { sizeBytes: file!.buffer.length } });
  }

  // Deletes an offer: it leaves the lists and its public page stops working. The row, its image, and its tracking stay.
  async remove(auth: BusinessAuthContext, offerId: string, meta: ClientMeta): Promise<void> {
    const offer = await this.findOrThrow(auth, offerId);
    await this.prisma.$transaction(async (tx) => {
      await tx.guestOffer.update({ where: { id: offer.id }, data: { deletedAt: new Date() } });
      await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action: 'guest_offer.deleted', entityType: 'GuestOffer', entityId: offer.id }, tx);
    });
  }

  // The tracking list of an offer: the guests who agreed, with who was sent it and when, filtered and searched.
  // The guests a new offer can be sent to (agreed to offers, usable number), searched and paged, for the Add offer page's
  // guest list (owner request 2026-12-07), so a guest can be chosen before the offer is saved.
  async audienceList(auth: BusinessAuthContext, query: OfferRecipientsQueryDto): Promise<OfferAudienceList> {
    const [audience, lookup] = await Promise.all([this.audience(auth.businessId), this.whatsapp.senderFor(auth.businessId)]);
    const search = query.search?.trim().toLowerCase();
    const digits = search?.replace(/[^0-9]/g, '');
    const rows = audience.recipients
      .filter((row) => !search || row.fullName.toLowerCase().includes(search) || (Boolean(digits) && row.phone.includes(digits!)))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    const start = (query.page - 1) * query.pageSize;
    return { items: rows.slice(start, start + query.pageSize), total: rows.length, page: query.page, pageSize: query.pageSize, noNumber: audience.noNumber, whatsappDirect: lookup.ok };
  }

  async recipients(auth: BusinessAuthContext, offerId: string, query: OfferRecipientsQueryDto): Promise<OfferRecipientList> {
    const offer = await this.findOrThrow(auth, offerId);
    const [audience, sends, lookup] = await Promise.all([
      this.audience(auth.businessId),
      this.prisma.guestOfferSend.findMany({ where: { businessId: auth.businessId, offerId: offer.id }, include: { lastSentBy: { select: { name: true } } } }),
      this.whatsapp.senderFor(auth.businessId),
    ]);
    const byGuest = new Map(sends.map((s) => [s.guestId, s]));
    const filter = query.filter ?? 'ALL';
    const search = query.search?.trim().toLowerCase();
    const digits = search?.replace(/\D/g, '');
    const rows: OfferRecipientRow[] = audience.recipients
      .map((guest) => {
        const send = byGuest.get(guest.guestId);
        return {
          guestId: guest.guestId,
          fullName: guest.fullName,
          phone: guest.phone,
          sent: Boolean(send),
          firstSentAt: send?.firstSentAt.toISOString() ?? null,
          lastSentAt: send?.lastSentAt.toISOString() ?? null,
          sentCount: send?.sentCount ?? 0,
          lastSentByName: send?.lastSentBy.name ?? null,
        };
      })
      .filter((row) => (filter === 'SENT' ? row.sent : filter === 'UNSENT' ? !row.sent : true))
      .filter((row) => !search || row.fullName.toLowerCase().includes(search) || (Boolean(digits) && row.phone.includes(digits!)))
      // Not sent first (the work still to do), then by name.
      .sort((a, b) => Number(a.sent) - Number(b.sent) || a.fullName.localeCompare(b.fullName));
    const start = (query.page - 1) * query.pageSize;
    return {
      offer: this.summary(offer, this.counts(audience, new Set(byGuest.keys()))),
      items: rows.slice(start, start + query.pageSize),
      total: rows.length,
      page: query.page,
      pageSize: query.pageSize,
      whatsappDirect: lookup.ok,
    };
  }

  // Records that WhatsApp was opened with the offer for a guest (the first time, or again).
  async markSent(auth: BusinessAuthContext, offerId: string, guestId: string, meta: ClientMeta): Promise<OfferRecipientRow> {
    const offer = await this.findOrThrow(auth, offerId);
    const guest = await this.recipient(auth, guestId);
    return this.recordSend(auth, offer.id, guest, meta, 'guest_offer.whatsapp_opened');
  }

  // Sends the offer straight to the guest's WhatsApp through the business's WhatsApp Business account (picture included)
  // and records it as sent. 409 when WhatsApp Business is not set up; 400 with WhatsApp's reason when Meta refuses.
  async sendDirect(auth: BusinessAuthContext, offerId: string, guestId: string, meta: ClientMeta): Promise<OfferRecipientRow> {
    const offer = await this.findOrThrow(auth, offerId);
    const guest = await this.recipient(auth, guestId);
    const lookup = await this.whatsapp.senderFor(auth.businessId);
    if (!lookup.ok) throw new ConflictException(lookup.reason);
    const first = guest.fullName.trim().split(/\s+/)[0] || guest.fullName;
    let messageId: string;
    try {
      const imageId = await this.mediaId(lookup.sender, offer);
      messageId = await this.client.sendTemplate(lookup.sender, guest.phone, imageId, adTemplateParameters(first, { title: offer.title, description: offer.description, linkUrl: `${this.webOrigin}${offerPath(offer.publicToken)}` }));
    } catch (error) {
      if (!(error instanceof WhatsAppApiError)) throw error;
      this.media.delete(`${offer.id}:${lookup.sender.phoneNumberId}`);
      throw new BadRequestException([explainWhatsAppError(error.message) ?? `WhatsApp did not send it: ${error.message}`]);
    }
    return this.recordSend(auth, offer.id, guest, meta, 'guest_offer.whatsapp_sent', { messageId });
  }

  // Meta's ID of the offer's picture: uploaded once and reused for a day.
  private async mediaId(sender: WhatsAppSender, offer: { id: string; imageStorageKey: string; imageContentType: string; originalFileName: string }): Promise<string> {
    const key = `${offer.id}:${sender.phoneNumberId}`;
    const cached = this.media.get(key);
    if (cached && Date.now() - cached.at < MEDIA_REUSE_MS) return cached.id;
    const image = await this.readImage(offer);
    const id = await this.client.uploadImage(sender, image.content, image.contentType, image.fileName);
    this.media.set(key, { id, at: Date.now() });
    return id;
  }

  // A guest of the caller's business who agreed to offers, with a usable WhatsApp number.
  private async recipient(auth: BusinessAuthContext, guestId: string): Promise<Recipient> {
    const guest = await this.prisma.guest.findFirst({ where: { id: guestId, businessId: auth.businessId, archivedAt: null }, select: { id: true, fullName: true, phone: true, whatsappOffersConsent: true } });
    if (!guest) throw new NotFoundException('Guest not found.');
    if (!guest.whatsappOffersConsent) throw new BadRequestException(['This guest has not agreed to receive offers.']);
    const phone = clickToChatPhone(guest.phone);
    if (!phone.ok) throw new BadRequestException([phone.reason]);
    return { guestId: guest.id, fullName: guest.fullName, phone: phone.digits };
  }

  // Records that the offer was sent to a guest (the first time, or again), audited.
  private async recordSend(auth: BusinessAuthContext, offerId: string, guest: Recipient, meta: ClientMeta, action: string, extra: Record<string, string> = {}): Promise<OfferRecipientRow> {
    const now = new Date();
    const send = await this.prisma.$transaction(async (tx) => {
      const row = await tx.guestOfferSend.upsert({
        where: { offerId_guestId: { offerId, guestId: guest.guestId } },
        create: { businessId: auth.businessId, offerId, guestId: guest.guestId, phone: guest.phone, firstSentAt: now, lastSentAt: now, lastSentByUserId: auth.userId },
        update: { phone: guest.phone, lastSentAt: now, lastSentByUserId: auth.userId, sentCount: { increment: 1 } },
        include: { lastSentBy: { select: { name: true } } },
      });
      await this.audit.record({ ...businessUserActor(auth, meta), businessId: auth.businessId, action, entityType: 'GuestOffer', entityId: offerId, metadata: { guestId: guest.guestId, count: row.sentCount, ...extra } }, tx);
      return row;
    });
    return {
      guestId: guest.guestId,
      fullName: guest.fullName,
      phone: guest.phone,
      sent: true,
      firstSentAt: send.firstSentAt.toISOString(),
      lastSentAt: send.lastSentAt.toISOString(),
      sentCount: send.sentCount,
      lastSentByName: send.lastSentBy.name,
    };
  }

  // The offer's public page (no sign-in): only current offers of active businesses.
  async publicOffer(token: string): Promise<PublicOffer> {
    const offer = await this.findPublic(token);
    return { title: offer.title, description: offer.description, hotelName: offer.business.name, imageUrl: `/api/v1/public/offers/${offer.publicToken}/image`, previewUrl: `/api/v1/public/offers/${offer.publicToken}/preview` };
  }

  // The offer's image for its public page and WhatsApp's link preview.
  async publicImage(token: string): Promise<PrivateFile> {
    return this.readImage(await this.findPublic(token));
  }

  // The link-preview copy for WhatsApp, or the image itself when the offer has none.
  async publicPreview(token: string): Promise<PrivateFile> {
    const offer = await this.findPublic(token);
    const preview = await this.storage.read(previewKey(offer.imageStorageKey));
    if (!preview) return this.readImage(offer);
    return { fileName: 'preview.jpg', contentType: 'image/jpeg', content: preview };
  }

  // Guests of the business who agreed to receive offers and have a usable number (+91 when saved without a country code), one per number (the
  // most recently added guest keeps a shared number), by name.
  private async audience(businessId: string): Promise<Audience> {
    const guests = await this.prisma.guest.findMany({ where: { businessId, archivedAt: null, whatsappOffersConsent: true }, select: { id: true, fullName: true, phone: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    const byPhone = new Map<string, Recipient>();
    let noNumber = 0;
    for (const guest of guests) {
      const phone = clickToChatPhone(guest.phone);
      if (!phone.ok) noNumber += 1;
      else if (!byPhone.has(phone.digits)) byPhone.set(phone.digits, { guestId: guest.id, fullName: guest.fullName, phone: phone.digits });
    }
    return { recipients: [...byPhone.values()], noNumber };
  }

  // Sent and not-sent counts of one offer.
  private counts(audience: Audience, sentGuestIds: Set<string>): GuestOfferCounts {
    const sent = audience.recipients.filter((guest) => sentGuestIds.has(guest.guestId)).length;
    return { total: audience.recipients.length, sent, unsent: audience.recipients.length - sent, noNumber: audience.noNumber };
  }

  private summary(row: OfferRow, counts: GuestOfferCounts): GuestOfferSummary {
    return { id: row.id, title: row.title, description: row.description, link: offerPath(row.publicToken), fileName: row.originalFileName, createdBy: row.createdBy, createdAt: row.createdAt.toISOString(), counts };
  }

  private async readImage(offer: { imageStorageKey: string; originalFileName: string; imageContentType: string }): Promise<PrivateFile> {
    const content = await this.storage.read(offer.imageStorageKey);
    if (!content) throw new NotFoundException('The image of this offer is no longer available.');
    return { fileName: offer.originalFileName, contentType: offer.imageContentType, content };
  }

  private async findPublic(token: string) {
    const offer = TOKEN_PATTERN.test(token)
      ? await this.prisma.guestOffer.findFirst({ where: { publicToken: token, deletedAt: null, business: { status: 'ACTIVE' } }, include: { business: { select: { name: true } } } })
      : null;
    if (!offer) throw new NotFoundException('This offer is not available.');
    return offer;
  }

  // A current offer of the caller's business, or 404.
  private async findOrThrow(auth: BusinessAuthContext, offerId: string) {
    const offer = await this.prisma.guestOffer.findFirst({ where: { id: offerId, businessId: auth.businessId, deletedAt: null }, include: { createdBy: { select: { id: true, name: true } } } });
    if (!offer) throw new NotFoundException('Offer not found.');
    return offer;
  }
}
