// Spin wheel links and rewards for staff (owner request 2026-12-06). Guest feedback itself (the form, ratings, and staff
// verification) was removed (owner request 2026-12-06 "remove guest feedback and related functionalities only keep google
// review link"); the link record keeps its old "feedback" name in the database. What stays here:
// - createFeedbackInvite: the guest's spin wheel link of a stay, at most one per stay (checkout page or checkout).
// - whatsappOpened: staff opened WhatsApp with the link (click to chat: CloudMyHotel itself sends nothing).
// - rewards / markRewardRedeemed: the Spin Wheel page's Rewards tab, where free-item rewards are marked as given.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { feedbackPath, type BillFeedbackInvite, type GuestRewardView, type SpinWheelRewardList, type SpinWheelRewardRow } from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SpinWheelRewardsQueryDto } from './dto/guest-engagement.dto.js';
import { generateFeedbackToken, rewardState } from './rewards.js';

const REWARD_INCLUDE = {
  guest: { select: { id: true, fullName: true, phone: true } },
  feedback: { select: { stay: { select: { bill: { select: { billNumber: true } }, reservationRoom: { select: { room: { select: { roomNumber: true } } } } } } } },
  redeemedBy: { select: { name: true } },
  redeemedBill: { select: { billNumber: true } },
} as const;
type RewardRow = Prisma.GuestRewardGetPayload<{ include: typeof REWARD_INCLUDE }>;

// A reward as staff see it.
export function rewardView(reward: Omit<RewardRow, 'guest' | 'feedback'>, today: string): GuestRewardView {
  return {
    id: reward.id,
    code: reward.code,
    title: reward.title,
    kind: reward.kind,
    value: reward.value?.toFixed(2) ?? null,
    maxDiscountAmount: reward.maxDiscountAmount?.toFixed(2) ?? null,
    minBillAmount: reward.minBillAmount?.toFixed(2) ?? null,
    appliesTo: reward.appliesTo,
    combinable: reward.combinable,
    terms: reward.terms,
    currencyCode: reward.currencyCode,
    expiresOn: formatDateOnly(reward.expiresOn),
    state: rewardState(reward, today),
    redeemedAt: reward.redeemedAt?.toISOString() ?? null,
    redeemedByName: reward.redeemedBy?.name ?? null,
    redeemedBillNumber: reward.redeemedBill?.billNumber ?? null,
    redeemedAmount: reward.redeemedAmount?.toFixed(2) ?? null,
    createdAt: reward.createdAt.toISOString(),
  };
}

// Creates the spin wheel link of a stay: at checkout (with the bill), or from the checkout page before it (owner request
// 2026-12-06, no bill yet). One per stay: a second request returns the existing link, and checkout links its bill to a
// link made earlier.
export async function createFeedbackInvite(
  tx: Prisma.TransactionClient,
  scope: PropertyScope,
  input: { stayId: string; billId?: string | null; guestId: string; userId: string },
): Promise<{ id: string; token: string; created: boolean }> {
  const existing = await tx.guestFeedback.findFirst({ where: { stayId: input.stayId, ...scope }, select: { id: true, token: true, billId: true } });
  if (existing) {
    if (input.billId && !existing.billId) await tx.guestFeedback.updateMany({ where: { id: existing.id, ...scope, billId: null }, data: { billId: input.billId } });
    return { id: existing.id, token: existing.token, created: false };
  }
  const created = await tx.guestFeedback.create({
    data: { ...scope, stayId: input.stayId, billId: input.billId ?? null, guestId: input.guestId, token: generateFeedbackToken(), createdByUserId: input.userId },
    select: { id: true, token: true },
  });
  return { ...created, created: true };
}

@Injectable()
export class GuestFeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // One page of the rewards won at the active location, newest first, searched by code, guest, phone, room, or bill.
  async rewards(scope: PropertyScope, query: SpinWheelRewardsQueryDto): Promise<SpinWheelRewardList> {
    const today = await this.today(scope);
    const search = query.search?.trim();
    const contains = (value: string) => ({ contains: value, mode: 'insensitive' as const });
    const where: Prisma.GuestRewardWhereInput = {
      ...scope,
      ...(search
        ? {
            OR: [
              { code: contains(search) },
              { guest: { fullName: contains(search) } },
              { guest: { phone: contains(search) } },
              { feedback: { stay: { reservationRoom: { room: { roomNumber: contains(search) } } } } },
              { feedback: { stay: { bill: { billNumber: contains(search) } } } },
              { redeemedBill: { billNumber: contains(search) } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.guestReward.findMany({ where, include: REWARD_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      this.prisma.guestReward.count({ where }),
    ]);
    return { items: rows.map((row) => this.rowView(row, today)), total, page: query.page, pageSize: query.pageSize };
  }

  // Marks a free-item reward (a beverage, late checkout) as given. Discounts are redeemed only on a checkout bill.
  async markRewardRedeemed(scope: PropertyScope, rewardId: string, actor: AuditActor): Promise<SpinWheelRewardRow> {
    const reward = await this.prisma.guestReward.findFirst({ where: { id: rewardId, ...scope } });
    if (!reward) throw new NotFoundException('Reward not found.');
    const today = await this.today(scope);
    if (reward.kind !== 'FREE_ITEM') throw new BadRequestException(['A discount reward is redeemed at checkout: enter its code in the Payment step.']);
    const state = rewardState(reward, today);
    if (state === 'REDEEMED') throw new ConflictException('This reward has already been redeemed.');
    if (state === 'EXPIRED') throw new BadRequestException([`This reward expired on ${formatDateOnly(reward.expiresOn)}.`]);
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.guestReward.updateMany({ where: { id: reward.id, ...scope, status: 'ISSUED' }, data: { status: 'REDEEMED', redeemedAt: new Date(), redeemedByUserId: actor.businessUserId ?? null } });
      if (changed.count !== 1) throw new ConflictException('This reward has already been redeemed.');
      await this.audit.record({ ...actor, ...scope, action: 'guest_reward.redeemed', entityType: 'GuestReward', entityId: reward.id, metadata: { code: reward.code, title: reward.title, kind: reward.kind } }, tx);
    });
    const row = await this.prisma.guestReward.findFirstOrThrow({ where: { id: reward.id, ...scope }, include: REWARD_INCLUDE });
    return this.rowView(row, today);
  }

  // Deletes a reward from the Rewards tab (owner request 2026-12-14). Only a reward that was never used can be deleted: a
  // redeemed one is part of a bill (or was handed over) and of the report's discount figures, so it stays. The guest's spin
  // stays too, so spins used are not given back. Deletion is audited with the reward's code and title.
  async deleteReward(scope: PropertyScope, rewardId: string, actor: AuditActor): Promise<void> {
    const reward = await this.prisma.guestReward.findFirst({ where: { id: rewardId, ...scope } });
    if (!reward) throw new NotFoundException('Reward not found.');
    if (reward.status === 'REDEEMED') throw new ConflictException('A redeemed reward cannot be deleted.');
    await this.prisma.$transaction(async (tx) => {
      const removed = await tx.guestReward.deleteMany({ where: { id: reward.id, ...scope, status: 'ISSUED' } });
      if (removed.count !== 1) throw new ConflictException('A redeemed reward cannot be deleted.');
      await this.audit.record(
        { ...actor, ...scope, action: 'guest_reward.deleted', entityType: 'GuestReward', entityId: reward.id, metadata: { code: reward.code, title: reward.title, kind: reward.kind, guestId: reward.guestId } },
        tx,
      );
    });
  }

  // Records that staff opened WhatsApp with the spin wheel link (click to chat; delivery is not known to CloudMyHotel).
  async whatsappOpened(scope: PropertyScope, feedbackId: string, actor: AuditActor): Promise<BillFeedbackInvite> {
    const found = await this.prisma.guestFeedback.findFirst({ where: { id: feedbackId, ...scope } });
    if (!found) throw new NotFoundException('Link not found.');
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.guestFeedback.update({
        where: { id: found.id },
        data: { whatsappOpenedAt: new Date(), whatsappOpenedByUserId: actor.businessUserId ?? null, whatsappOpenCount: { increment: 1 } },
      });
      await this.audit.record({ ...actor, ...scope, action: 'guest_feedback.whatsapp_opened', entityType: 'GuestFeedback', entityId: found.id, metadata: { count: row.whatsappOpenCount } }, tx);
      return row;
    });
    return { id: updated.id, link: feedbackPath(updated.token), status: updated.status, whatsappOpenedAt: updated.whatsappOpenedAt?.toISOString() ?? null };
  }

  private rowView(row: RewardRow, today: string): SpinWheelRewardRow {
    return {
      ...rewardView(row, today),
      guest: row.guest,
      roomNumber: row.feedback.stay.reservationRoom.room.roomNumber,
      stayBillNumber: row.feedback.stay.bill?.billNumber ?? null,
    };
  }

  private async today(scope: PropertyScope): Promise<string> {
    const location = await this.prisma.location.findFirst({ where: { id: scope.locationId, businessId: scope.businessId }, select: { timezone: true } });
    if (!location) throw new NotFoundException('Location not found.');
    return todayInTimeZone(location.timezone);
  }
}
