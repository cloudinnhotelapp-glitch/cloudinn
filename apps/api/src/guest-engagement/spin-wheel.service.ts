// Spin wheel settings of the active location (owner request 2026-12-06), for the business Admin ("spinWheel.manage"):
// offers (add, edit, activate or deactivate, delete while unused), the wheel's segments with their text, colour, offer,
// and chance (together 100%), publishing, and the report. Every query is limited to the session's business and location.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { probabilitiesTotal100, SPIN_WHEEL_MIN_SEGMENTS, type SpinWheelOfferView, type SpinWheelReport, type SpinWheelView } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { PropertyScope, AuditActor } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone, zonedDateTime } from '../common/time/location-date.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SpinWheelOfferDto, SpinWheelReportQueryDto, SpinWheelSettingsDto } from './dto/guest-engagement.dto.js';
import { rewardState } from './rewards.js';

type OfferRow = Prisma.SpinWheelOfferGetPayload<{ include: { _count: { select: { segments: true; spins: true; rewards: true } } } }>;

// An offer as the Admin sees it.
function offerView(offer: OfferRow): SpinWheelOfferView {
  return {
    id: offer.id,
    name: offer.name,
    kind: offer.kind,
    value: offer.value?.toFixed(2) ?? null,
    maxDiscountAmount: offer.maxDiscountAmount?.toFixed(2) ?? null,
    minBillAmount: offer.minBillAmount?.toFixed(2) ?? null,
    appliesTo: offer.appliesTo,
    roomTypeIds: offer.roomTypeIds,
    combinable: offer.combinable,
    validFrom: offer.validFrom ? formatDateOnly(offer.validFrom) : null,
    validUntil: offer.validUntil ? formatDateOnly(offer.validUntil) : null,
    rewardValidDays: offer.rewardValidDays,
    maxWinners: offer.maxWinners,
    terms: offer.terms,
    isActive: offer.isActive,
    winners: offer._count.rewards,
    inUse: offer._count.segments > 0 || offer._count.spins > 0,
  };
}

// Checks the offer form beyond the field formats.
function offerProblems(dto: SpinWheelOfferDto): string[] {
  const problems: string[] = [];
  const discount = dto.kind === 'PERCENT_DISCOUNT' || dto.kind === 'AMOUNT_DISCOUNT';
  if (discount && (!dto.value || !(Number(dto.value) > 0))) problems.push('Enter the discount value (more than 0).');
  if (dto.kind === 'PERCENT_DISCOUNT' && Number(dto.value) > 100) problems.push('A percentage discount can be at most 100%.');
  if (dto.validFrom && dto.validUntil && dto.validUntil < dto.validFrom) problems.push('The offer end date must be on or after its start date.');
  if (dto.maxDiscountAmount && !(Number(dto.maxDiscountAmount) > 0)) problems.push('The maximum discount must be more than 0.');
  return problems;
}

// The stored offer values (discount fields only for discounts).
function offerData(dto: SpinWheelOfferDto) {
  const discount = dto.kind === 'PERCENT_DISCOUNT' || dto.kind === 'AMOUNT_DISCOUNT';
  return {
    name: dto.name,
    kind: dto.kind,
    value: discount ? new Prisma.Decimal(dto.value!) : null,
    maxDiscountAmount: dto.kind === 'PERCENT_DISCOUNT' && dto.maxDiscountAmount ? new Prisma.Decimal(dto.maxDiscountAmount) : null,
    minBillAmount: discount && dto.minBillAmount ? new Prisma.Decimal(dto.minBillAmount) : null,
    appliesTo: dto.appliesTo,
    roomTypeIds: discount ? [...new Set(dto.roomTypeIds ?? [])] : [],
    combinable: discount ? dto.combinable : false,
    validFrom: dto.validFrom ? dateOnly(dto.validFrom) : null,
    validUntil: dto.validUntil ? dateOnly(dto.validUntil) : null,
    rewardValidDays: dto.rewardValidDays,
    maxWinners: dto.kind === 'NO_PRIZE' ? null : (dto.maxWinners ?? null),
    terms: dto.terms ?? null,
    isActive: dto.isActive,
  };
}

const OFFER_INCLUDE = { _count: { select: { segments: true, spins: true, rewards: true } } } as const;

@Injectable()
export class SpinWheelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The wheel page: settings, segments, offers, and the room types (for offer conditions).
  async view(scope: PropertyScope): Promise<SpinWheelView> {
    const location = await this.location(scope);
    const [wheel, offers, roomTypes] = await Promise.all([
      this.prisma.spinWheel.findUnique({ where: { locationId: scope.locationId }, include: { segments: { orderBy: { position: 'asc' } } } }),
      this.prisma.spinWheelOffer.findMany({ where: scope, include: OFFER_INCLUDE, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
      this.prisma.roomType.findMany({ where: { ...scope }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    return {
      isPublished: wheel?.isPublished ?? false,
      publishedAt: wheel?.publishedAt?.toISOString() ?? null,
      spinsPerFeedback: wheel?.spinsPerFeedback ?? 1,
      rewardLimit: wheel?.rewardLimit ?? 'PER_BOOKING',
      thankYouMessage: wheel?.thankYouMessage ?? null,
      segments: (wheel?.segments ?? []).map((s) => ({ position: s.position, label: s.label, color: s.color, offerId: s.offerId, probabilityPercent: s.probabilityPercent.toFixed(2) })),
      offers: offers.map(offerView),
      roomTypes,
      currencyCode: location.currencyCode,
      today: todayInTimeZone(location.timezone),
    };
  }

  // Adds an offer.
  async createOffer(scope: PropertyScope, dto: SpinWheelOfferDto, actor: AuditActor): Promise<SpinWheelOfferView> {
    const problems = offerProblems(dto);
    if (problems.length) throw new BadRequestException(problems);
    await this.assertRoomTypes(scope, dto.roomTypeIds ?? []);
    const offer = await this.prisma.$transaction(async (tx) => {
      const created = await tx.spinWheelOffer.create({ data: { ...scope, ...offerData(dto), createdByUserId: actor.businessUserId! }, include: OFFER_INCLUDE });
      await this.audit.record({ ...actor, ...scope, action: 'spin_wheel.offer_created', entityType: 'SpinWheelOffer', entityId: created.id, metadata: { name: dto.name, kind: dto.kind, value: dto.value ?? null } }, tx);
      return created;
    });
    return offerView(offer);
  }

  // Edits an offer. Rewards already won keep the terms they were won with.
  async updateOffer(scope: PropertyScope, offerId: string, dto: SpinWheelOfferDto, actor: AuditActor): Promise<SpinWheelOfferView> {
    const problems = offerProblems(dto);
    if (problems.length) throw new BadRequestException(problems);
    await this.assertRoomTypes(scope, dto.roomTypeIds ?? []);
    const before = await this.findOffer(scope, offerId);
    if (before.kind !== dto.kind && before._count.rewards > 0) throw new ConflictException('This offer has already given rewards, so its type cannot change. Add a new offer instead.');
    const offer = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.spinWheelOffer.update({ where: { id: before.id }, data: offerData(dto), include: OFFER_INCLUDE });
      await this.audit.record(
        { ...actor, ...scope, action: 'spin_wheel.offer_updated', entityType: 'SpinWheelOffer', entityId: before.id, metadata: { before: offerView(before) as unknown as Prisma.InputJsonValue, after: offerView(updated) as unknown as Prisma.InputJsonValue } },
        tx,
      );
      return updated;
    });
    return offerView(offer);
  }

  // Deletes an offer that no segment uses and nobody has won; otherwise it can only be deactivated.
  async deleteOffer(scope: PropertyScope, offerId: string, actor: AuditActor): Promise<void> {
    const offer = await this.findOffer(scope, offerId);
    if (offer._count.segments > 0) throw new ConflictException('This offer is on the wheel. Remove it from the wheel first, or deactivate it.');
    if (offer._count.spins > 0) throw new ConflictException('Guests have already spun this offer, so it is kept for the records. Deactivate it instead.');
    await this.prisma.$transaction(async (tx) => {
      const deleted = await tx.spinWheelOffer.deleteMany({ where: { id: offer.id, ...scope, segments: { none: {} }, spins: { none: {} } } });
      if (deleted.count !== 1) throw new ConflictException('The offer has just been used. Please reload.');
      await this.audit.record({ ...actor, ...scope, action: 'spin_wheel.offer_deleted', entityType: 'SpinWheelOffer', entityId: offer.id, metadata: { name: offer.name } }, tx);
    });
  }

  // Saves the wheel settings and segments. A published wheel must stay valid (see validWheel).
  async saveWheel(scope: PropertyScope, dto: SpinWheelSettingsDto, actor: AuditActor): Promise<SpinWheelView> {
    const offers = await this.prisma.spinWheelOffer.findMany({ where: { ...scope, id: { in: dto.segments.map((s) => s.offerId) } }, select: { id: true, isActive: true } });
    const known = new Map(offers.map((o) => [o.id, o]));
    const problems: string[] = [];
    if (dto.segments.some((s) => !known.has(s.offerId))) problems.push('Each segment needs an offer of this hotel.');
    if (dto.segments.some((s) => Number(s.probabilityPercent) > 100)) problems.push('A segment chance can be at most 100%.');
    if (dto.segments.length > 0 && !probabilitiesTotal100(dto.segments.map((s) => s.probabilityPercent))) problems.push('The segment chances must add up to exactly 100%.');
    if (problems.length) throw new BadRequestException(problems);
    await this.prisma.$transaction(async (tx) => {
      const wheel = await tx.spinWheel.upsert({
        where: { locationId: scope.locationId },
        create: { ...scope, spinsPerFeedback: dto.spinsPerFeedback, rewardLimit: dto.rewardLimit, thankYouMessage: dto.thankYouMessage ?? null, updatedByUserId: actor.businessUserId ?? null },
        update: { spinsPerFeedback: dto.spinsPerFeedback, rewardLimit: dto.rewardLimit, thankYouMessage: dto.thankYouMessage ?? null, updatedByUserId: actor.businessUserId ?? null },
      });
      // Serialises with spins (they lock the same row), so a guest never spins a half-saved wheel.
      await tx.$queryRaw`SELECT "id" FROM "spin_wheels" WHERE "id" = ${wheel.id}::uuid FOR UPDATE`;
      await tx.spinWheelSegment.deleteMany({ where: { wheelId: wheel.id, locationId: scope.locationId } });
      if (dto.segments.length) {
        await tx.spinWheelSegment.createMany({
          data: dto.segments.map((s, position) => ({ ...scope, wheelId: wheel.id, position, label: s.label, color: s.color.toLowerCase(), offerId: s.offerId, probabilityPercent: new Prisma.Decimal(s.probabilityPercent) })),
        });
      }
      if (wheel.isPublished) {
        const invalid = this.wheelProblems(dto.segments.length, dto.segments.map((s) => known.get(s.offerId)!.isActive));
        if (invalid.length) throw new BadRequestException([...invalid, 'Unpublish the wheel first to save it like this.']);
      }
      await this.audit.record(
        {
          ...actor,
          ...scope,
          action: 'spin_wheel.saved',
          entityType: 'SpinWheel',
          entityId: wheel.id,
          metadata: { spinsPerFeedback: dto.spinsPerFeedback, rewardLimit: dto.rewardLimit, segments: dto.segments.map((s) => ({ label: s.label, offerId: s.offerId, probabilityPercent: s.probabilityPercent })) },
        },
        tx,
      );
    });
    return this.view(scope);
  }

  // Publishes (guests with confirmed feedback can spin) or unpublishes the wheel.
  async setPublished(scope: PropertyScope, published: boolean, actor: AuditActor): Promise<SpinWheelView> {
    const wheel = await this.prisma.spinWheel.findUnique({ where: { locationId: scope.locationId }, include: { segments: { include: { offer: { select: { isActive: true } } } } } });
    if (published) {
      if (!wheel) throw new BadRequestException(['Save the wheel with its segments first.']);
      const problems = this.wheelProblems(wheel.segments.length, wheel.segments.map((s) => s.offer.isActive));
      if (!probabilitiesTotal100(wheel.segments.map((s) => s.probabilityPercent.toFixed(2)))) problems.push('The segment chances must add up to exactly 100%.');
      if (problems.length) throw new BadRequestException(problems);
    }
    if (wheel) {
      await this.prisma.$transaction(async (tx) => {
        await tx.spinWheel.update({ where: { id: wheel.id }, data: { isPublished: published, publishedAt: published ? new Date() : wheel.publishedAt, updatedByUserId: actor.businessUserId ?? null } });
        await this.audit.record({ ...actor, ...scope, action: published ? 'spin_wheel.published' : 'spin_wheel.unpublished', entityType: 'SpinWheel', entityId: wheel.id }, tx);
      });
    }
    return this.view(scope);
  }

  // The report for a date range (hotel dates): feedback, spins, rewards issued, redeemed, pending, and expired, per offer.
  async report(scope: PropertyScope, query: SpinWheelReportQueryDto): Promise<SpinWheelReport> {
    if (query.to < query.from) throw new BadRequestException(['The end date must be on or after the start date.']);
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const start = zonedDateTime(query.from, '00:00', location.timezone);
    const endDay = new Date(`${query.to}T00:00:00Z`);
    endDay.setUTCDate(endDay.getUTCDate() + 1);
    const end = zonedDateTime(formatDateOnly(endDay), '00:00', location.timezone);
    const within = { gte: start, lt: end };
    const [spins, rewards, redeemedInRange, offers] = await Promise.all([
      this.prisma.guestSpin.findMany({ where: { ...scope, createdAt: within }, select: { offerId: true } }),
      this.prisma.guestReward.findMany({ where: { ...scope, createdAt: within }, select: { offerId: true, status: true, expiresOn: true } }),
      this.prisma.guestReward.findMany({ where: { ...scope, status: 'REDEEMED', redeemedAt: within }, select: { offerId: true, redeemedAmount: true } }),
      this.prisma.spinWheelOffer.findMany({ where: scope, select: { id: true, name: true, kind: true }, orderBy: { createdAt: 'asc' } }),
    ]);
    const sum = (rows: { redeemedAmount: Prisma.Decimal | null }[]) => rows.reduce((total, r) => total.add(r.redeemedAmount ?? 0), new Prisma.Decimal(0));
    const states = rewards.map((r) => rewardState(r, today));
    return {
      from: query.from,
      to: query.to,
      currencyCode: location.currencyCode,
      spins: spins.length,
      rewardsIssued: rewards.length,
      rewardsRedeemed: redeemedInRange.length,
      rewardsPending: states.filter((s) => s === 'ISSUED').length,
      rewardsExpired: states.filter((s) => s === 'EXPIRED').length,
      discountRedeemed: sum(redeemedInRange).toFixed(2),
      // Every offer won in the range, most won first ("most popular offers").
      offers: offers
        .map((o) => {
          const redeemed = redeemedInRange.filter((r) => r.offerId === o.id);
          return { offerId: o.id, name: o.name, kind: o.kind, wins: spins.filter((s) => s.offerId === o.id).length, redeemed: redeemed.length, discountRedeemed: sum(redeemed).toFixed(2) };
        })
        .filter((o) => o.wins > 0 || o.redeemed > 0)
        .sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name)),
    };
  }

  // Problems that stop a wheel from being published: too few segments, or a segment whose offer is deactivated.
  private wheelProblems(segmentCount: number, offersActive: boolean[]): string[] {
    const problems: string[] = [];
    if (segmentCount < SPIN_WHEEL_MIN_SEGMENTS) problems.push(`The wheel needs at least ${SPIN_WHEEL_MIN_SEGMENTS} segments.`);
    if (offersActive.some((active) => !active)) problems.push('A segment uses a deactivated offer.');
    return problems;
  }

  // Room types named in an offer must belong to this location.
  private async assertRoomTypes(scope: PropertyScope, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const found = await this.prisma.roomType.count({ where: { ...scope, id: { in: [...new Set(ids)] } } });
    if (found !== new Set(ids).size) throw new BadRequestException(['Choose room types of this hotel.']);
  }

  private async findOffer(scope: PropertyScope, offerId: string): Promise<OfferRow> {
    const offer = await this.prisma.spinWheelOffer.findFirst({ where: { id: offerId, ...scope }, include: OFFER_INCLUDE });
    if (!offer) throw new NotFoundException('Offer not found.');
    return offer;
  }

  private async location(scope: PropertyScope) {
    const location = await this.prisma.location.findFirst({ where: { id: scope.locationId, businessId: scope.businessId }, select: { timezone: true, currencyCode: true } });
    if (!location) throw new NotFoundException('Location not found.');
    return location;
  }
}
