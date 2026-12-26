// The guest's spin page (owner request 2026-12-06), reached with the unguessable token of the WhatsApp link, without
// signing in: the hotel's name and logo and the spin wheel. The guest spins straight away; guest feedback (the form, ratings,
// and staff verification) was removed (owner requests 2026-12-06 "no feedback just spinner only" and "remove guest feedback
// and related functionalities"). A link rejected before that stays closed. The result of a spin is picked here with
// the configured chances and a secure random number; the browser only shows it. A reward never depends on a public review.
import { randomInt } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { pickWeighted, propertyLabel, toCents, type PublicFeedbackPage, type SpinResult } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { generateRewardCode, publicReward } from './rewards.js';

// A token from the URL: anything that cannot be one is simply not found.
const TOKEN_PATTERN = /^[A-Za-z0-9]{32}$/;

const FEEDBACK_INCLUDE = {
  guest: { select: { fullName: true } },
  location: { select: { name: true, timezone: true, currencyCode: true, googleReviewUrl: true, business: { select: { name: true } } } },
  rewards: { orderBy: { createdAt: 'asc' } },
  _count: { select: { spins: true } },
} as const;
type Feedback = Prisma.GuestFeedbackGetPayload<{ include: typeof FEEDBACK_INCLUDE }>;

// A date some days after another (YYYY-MM-DD).
function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

@Injectable()
export class PublicFeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The page.
  async page(token: string): Promise<PublicFeedbackPage> {
    const feedback = await this.find(token);
    const today = todayInTimeZone(feedback.location.timezone);
    const [wheel, logoUrl, otherReward] = await Promise.all([
      this.prisma.spinWheel.findUnique({ where: { locationId: feedback.locationId }, include: { segments: { orderBy: { position: 'asc' } } } }),
      this.logoUrl(feedback.businessId),
      this.prisma.guestReward.findFirst({ where: { locationId: feedback.locationId, guestId: feedback.guestId, feedbackId: { not: feedback.id } }, select: { id: true } }),
    ]);
    const published = Boolean(wheel?.isPublished && wheel.segments.length > 0);
    const spinsAllowed = wheel?.spinsPerFeedback ?? 1;
    const spinsLeft = Math.max(0, spinsAllowed - feedback._count.spins);
    const lockedReason = this.lockedReason(feedback, { published, spinsLeft, otherReward: wheel?.rewardLimit === 'PER_GUEST' && Boolean(otherReward) });
    return {
      hotelName: propertyLabel(feedback.location.business.name, feedback.location.name),
      businessName: feedback.location.business.name,
      logoUrl,
      guestFirstName: feedback.guest.fullName.split(/\s+/)[0] ?? feedback.guest.fullName,
      googleReviewUrl: feedback.location.googleReviewUrl,
      thankYouMessage: wheel?.thankYouMessage ?? null,
      status: feedback.status,
      wheel: { published, segments: published ? wheel!.segments.map((s) => ({ label: s.label, color: s.color })) : [], spinsLeft: lockedReason ? 0 : spinsLeft, lockedReason },
      rewards: feedback.rewards.map((reward) => publicReward(reward, today)),
    };
  }

  // One spin: within the spins allowed, and until a prize is won. The wheel row is
  // locked, so spins at one hotel run one at a time (the "most winners" limits hold) and a guest cannot spin twice at once.
  async spin(token: string): Promise<SpinResult> {
    const found = await this.find(token);
    const today = todayInTimeZone(found.location.timezone);
    const result = await this.prisma.$transaction(
      async (tx) => {
        const wheelRow = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "spin_wheels" WHERE "locationId" = ${found.locationId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "guest_feedback" WHERE "id" = ${found.id}::uuid FOR UPDATE`;
        const feedback = await tx.guestFeedback.findUniqueOrThrow({ where: { id: found.id }, include: FEEDBACK_INCLUDE });
        const wheel = wheelRow.length
          ? await tx.spinWheel.findUnique({ where: { id: wheelRow[0]!.id }, include: { segments: { orderBy: { position: 'asc' }, include: { offer: { include: { _count: { select: { rewards: true } } } } } } } })
          : null;
        const published = Boolean(wheel?.isPublished && wheel.segments.length > 0);
        const spinsLeft = Math.max(0, (wheel?.spinsPerFeedback ?? 1) - feedback._count.spins);
        const otherReward =
          wheel?.rewardLimit === 'PER_GUEST' ? await tx.guestReward.findFirst({ where: { locationId: feedback.locationId, guestId: feedback.guestId, feedbackId: { not: feedback.id } }, select: { id: true } }) : null;
        const locked = this.lockedReason(feedback, { published, spinsLeft, otherReward: Boolean(otherReward) });
        if (locked) throw new ConflictException(locked);

        // Segments that can win now: active offer, within its dates, and below its most winners. The others get no chance;
        // the rest keep their configured chances relative to each other.
        const weights = wheel!.segments.map((segment) => {
          const offer = segment.offer;
          const open =
            offer.isActive &&
            (!offer.validFrom || formatDateOnly(offer.validFrom) <= today) &&
            (!offer.validUntil || formatDateOnly(offer.validUntil) >= today) &&
            (offer.maxWinners === null || offer._count.rewards < offer.maxWinners);
          return open ? toCents(segment.probabilityPercent.toFixed(2)) : 0;
        });
        const total = weights.reduce((sum, w) => sum + w, 0);
        if (total <= 0) throw new ConflictException('There are no prizes available right now. Please ask the hotel.');
        const index = pickWeighted(weights, randomInt(total));
        const segment = wheel!.segments[index]!;
        const spin = await tx.guestSpin.create({
          data: { businessId: feedback.businessId, locationId: feedback.locationId, feedbackId: feedback.id, position: segment.position, segmentLabel: segment.label, offerId: segment.offerId },
        });
        let reward = null;
        if (segment.offer.kind !== 'NO_PRIZE') {
          const offer = segment.offer;
          // A new code; another reward with the same code (about one in 10^12) is retried with a fresh one.
          for (let attempt = 0; attempt < 5 && !reward; attempt++) {
            const code = generateRewardCode();
            if (await tx.guestReward.findUnique({ where: { code }, select: { id: true } })) continue;
            reward = await tx.guestReward.create({
              data: {
                businessId: feedback.businessId,
                locationId: feedback.locationId,
                feedbackId: feedback.id,
                spinId: spin.id,
                guestId: feedback.guestId,
                offerId: offer.id,
                code,
                title: offer.name,
                kind: offer.kind,
                value: offer.value,
                maxDiscountAmount: offer.maxDiscountAmount,
                minBillAmount: offer.minBillAmount,
                appliesTo: offer.appliesTo,
                roomTypeIds: offer.roomTypeIds,
                combinable: offer.combinable,
                terms: offer.terms,
                currencyCode: feedback.location.currencyCode,
                expiresOn: dateOnly(addDays(today, offer.rewardValidDays)),
              },
            });
          }
          if (!reward) throw new ConflictException('Could not create a reward code. Please try again.');
        }
        await this.audit.record(
          {
            actorType: 'SYSTEM',
            businessId: feedback.businessId,
            locationId: feedback.locationId,
            action: 'guest_feedback.spun',
            entityType: 'GuestFeedback',
            entityId: feedback.id,
            metadata: { by: 'guest', spinId: spin.id, position: segment.position, label: segment.label, offerId: segment.offerId, rewardCode: reward?.code ?? null },
          },
          tx,
        );
        // Spinning stops once a prize is won.
        return { position: segment.position, label: segment.label, reward: reward ? publicReward(reward, today) : null, spinsLeft: reward ? 0 : spinsLeft - 1 };
      },
      { maxWait: 10_000, timeout: 20_000 },
    );
    return result;
  }

  // Why the guest cannot spin now (null when they can).
  private lockedReason(feedback: Pick<Feedback, 'status' | 'rewards'>, wheel: { published: boolean; spinsLeft: number; otherReward: boolean }): string | null {
    if (!wheel.published) return 'The prize wheel is not available at the moment.';
    if (feedback.status === 'REJECTED') return 'This link is no longer available. Please ask the hotel.';
    if (feedback.rewards.length > 0) return 'You have already won a reward.';
    if (wheel.otherReward) return 'You already have a reward from us. Thank you for staying with us again!';
    if (wheel.spinsLeft <= 0) return 'You have used your spin. Thank you for staying with us!';
    return null;
  }

  private async find(token: string): Promise<Feedback> {
    const feedback = TOKEN_PATTERN.test(token) ? await this.prisma.guestFeedback.findUnique({ where: { token }, include: FEEDBACK_INCLUDE }) : null;
    if (!feedback) throw new NotFoundException('This feedback link is not valid.');
    return feedback;
  }

  // The logo of the business's published website, if it has one.
  private async logoUrl(businessId: string): Promise<string | null> {
    const website = await this.prisma.website.findFirst({ where: { businessId, status: 'PUBLISHED' }, select: { slug: true, files: { where: { kind: 'LOGO' }, orderBy: { createdAt: 'desc' }, take: 1, select: { id: true } } } });
    const file = website?.files[0];
    return website && file ? `/api/v1/public/websites/${website.slug}/files/${file.id}` : null;
  }
}
