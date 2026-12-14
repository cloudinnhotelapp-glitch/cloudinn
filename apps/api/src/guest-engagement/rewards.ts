// Spin wheel rewards (owner request 2026-12-06): unique codes, their state, how they are shown, and the checks before a
// reward is used on a bill. A reward is used only through the server: its amount comes from the stored reward, never from
// the browser, and it is marked Redeemed in the same transaction as the bill (so it can never be used twice).
import { randomInt } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { rewardDescription, type GuestRewardState, type PublicRewardView, type SpinOfferKind, type SpinOfferScope } from '@hms/shared';
import { SPIN_DISCOUNT_LINE, type DraftBill } from '../billing/billing-rules.js';
import { Prisma } from '../generated/prisma/client.js';
import { formatDateOnly } from '../common/time/location-date.js';

// Letters and digits that cannot be mistaken for one another when read aloud or typed (no 0/O, 1/I/L).
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

// A new reward code, for example "CI-7KQ4M9XP" (8 random characters: about 10^12 possibilities).
export function generateRewardCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `CI-${code}`;
}

// A random, unguessable token for a guest's feedback link (32 characters, 192 bits).
export function generateFeedbackToken(): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';
  for (let i = 0; i < 32; i++) token += alphabet[randomInt(alphabet.length)];
  return token;
}

// The reward fields the rules read.
export interface RewardRow {
  id: string;
  code: string;
  title: string;
  kind: SpinOfferKind;
  value: Prisma.Decimal | null;
  maxDiscountAmount: Prisma.Decimal | null;
  minBillAmount: Prisma.Decimal | null;
  appliesTo: SpinOfferScope;
  roomTypeIds: string[];
  combinable: boolean;
  terms: string | null;
  currencyCode: string;
  expiresOn: Date;
  status: 'ISSUED' | 'REDEEMED';
}

// Issued, redeemed, or expired (after its last day, hotel date).
export function rewardState(reward: Pick<RewardRow, 'status' | 'expiresOn'>, today: string): GuestRewardState {
  if (reward.status === 'REDEEMED') return 'REDEEMED';
  return formatDateOnly(reward.expiresOn) < today ? 'EXPIRED' : 'ISSUED';
}

// Money fields as the shared rules read them.
export function rewardTerms(reward: Pick<RewardRow, 'kind' | 'value' | 'maxDiscountAmount' | 'minBillAmount' | 'appliesTo' | 'title'>) {
  return {
    kind: reward.kind,
    value: reward.value?.toFixed(2) ?? null,
    maxDiscountAmount: reward.maxDiscountAmount?.toFixed(2) ?? null,
    minBillAmount: reward.minBillAmount?.toFixed(2) ?? null,
    appliesTo: reward.appliesTo,
    title: reward.title,
  };
}

// A reward as the guest sees it.
export function publicReward(reward: RewardRow, today: string): PublicRewardView {
  return {
    code: reward.code,
    title: reward.title,
    kind: reward.kind,
    description: rewardDescription(rewardTerms(reward), reward.currencyCode),
    expiresOn: formatDateOnly(reward.expiresOn),
    terms: reward.terms,
    state: rewardState(reward, today),
  };
}

// Finds a reward of this location by its code (another location's or business's code is simply not found).
export async function findRewardByCode(db: Pick<Prisma.TransactionClient, 'guestReward'>, scope: { businessId: string; locationId: string }, code: string): Promise<RewardRow & { feedbackId: string; createdAt: Date }> {
  const reward = await db.guestReward.findFirst({ where: { code: code.trim().toUpperCase(), businessId: scope.businessId, locationId: scope.locationId } });
  if (!reward) throw new NotFoundException('No reward with this code was found at this hotel.');
  return reward;
}

// Refuses a reward that cannot be used on a checkout bill now: used already, expired, a free item (staff mark those
// redeemed), or the wrong currency.
export function assertUsableAtCheckout(reward: RewardRow, today: string, currencyCode: string): void {
  const state = rewardState(reward, today);
  if (state === 'REDEEMED') throw new ConflictException(`Reward ${reward.code} has already been redeemed.`);
  if (state === 'EXPIRED') throw new BadRequestException([`Reward ${reward.code} expired on ${formatDateOnly(reward.expiresOn)}.`]);
  if (reward.kind !== 'PERCENT_DISCOUNT' && reward.kind !== 'AMOUNT_DISCOUNT') {
    throw new BadRequestException([`Reward ${reward.code} is "${reward.title}", not a discount: give it to the guest and mark it redeemed in Guest Feedback.`]);
  }
  if (reward.currencyCode !== currencyCode) throw new BadRequestException([`Reward ${reward.code} is in ${reward.currencyCode}; this hotel bills in ${currencyCode}.`]);
}

// Checks the reward's conditions against the stay's bill as worked out without it: the room type, the smallest bill
// (before tax), and, when the reward cannot be combined, no other discount on the bill.
export function assertRewardFitsBill(reward: RewardRow, bill: DraftBill, roomTypeId: string, currencyCode: string): void {
  if (reward.roomTypeIds.length > 0 && !reward.roomTypeIds.includes(roomTypeId)) {
    throw new BadRequestException([`Reward ${reward.code} cannot be used for this room type.`]);
  }
  if (reward.minBillAmount && bill.subtotal.lt(reward.minBillAmount)) {
    throw new BadRequestException([`Reward ${reward.code} needs a bill of at least ${currencyCode} ${reward.minBillAmount.toFixed(2)} before tax (this bill: ${currencyCode} ${bill.subtotal.toFixed(2)}).`]);
  }
  if (!reward.combinable && bill.lines.some((line) => line.type === 'DISCOUNT')) {
    throw new BadRequestException([`Reward ${reward.code} cannot be combined with the other discount on this bill.`]);
  }
}

// The reward line's amount on a worked-out bill (0 when the bill has none), as a positive number.
export function rewardLineAmount(bill: DraftBill): Prisma.Decimal {
  const line = bill.lines.find((l) => l.type === 'DISCOUNT' && l.description.startsWith(`${SPIN_DISCOUNT_LINE} · `));
  return line ? line.amount.neg() : new Prisma.Decimal(0);
}
