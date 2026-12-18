// Business Referral & Cashback Program (owner request 2026-12-12).
//
// Lifecycle:
// 1. A business with an active subscription gets a referral code (made the first time it opens Refer & Earn) and shares
//    the link /home?ref=CODE. The landing page's Contact us form keeps the code on the enquiry (sales lead).
// 2. The Super Admin creates the new business (with the code, or from the referred enquiry): a Pending referral links
//    the two businesses. Checks: program on, code active, referrer live, not the same business (or the same email or
//    phone), the new business not referred before and without a subscription payment yet, and the referrer's limit.
// 3. Registering earns nothing. When the Super Admin records the referred business's first payment that meets the
//    conditions (plan, length, amount), in the same transaction: the referral becomes Successful, the joining offer is
//    applied to that subscription (a discount shown on its invoice, or free days added to its end date), and the
//    referring business earns cashback, credited at once or waiting for approval, as configured.
// 4. A refund of that payment, in the same transaction, cancels or reverses the cashback and closes the referral
//    (Cancelled). Rewards are made only once: one referral per referred business, one qualifying payment per referral, one
//    cashback per referral and per payment (unique keys), and the referral row is locked while it changes.
// 5. Pending referrals past their deadline become Expired; credited cashback past its expiry date expires (the expiry
//    tick, ReferralExpiryService).
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  REFERRAL_CODE_ALPHABET,
  REFERRAL_CODE_LENGTH,
  REFERRAL_WALLET_TRANSACTION_LABELS,
  normalizeReferralCode,
  referralCashbackAmount,
  referralCashbackText,
  referralOfferDiscount,
  referralOfferText,
  referralPaymentProblems,
  subscriptionToday,
  type BusinessReferralBadge,
  type OwnReferralDashboard,
  type Paginated,
  type PublicReferralInfo,
  type ReferralCashbackView,
  type ReferralProgramSettings,
  type ReferralRecordRow,
  type ReferralRecordSummary,
  type ReferralWalletRow,
  type ReferralWalletTransactionRow,
  type SubscriptionPlan,
} from '@hms/shared';
import { Prisma, type ReferralProgramSettings as SettingsRow, type SubscriptionCurrency } from '../generated/prisma/client.js';
import { AuditLogService, type AuditEntry } from '../audit-logs/audit-log.service.js';
import { pageArgs, toPage } from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDays } from '../reservations/reservation-rules.js';
import { dateOnly, toDbDate } from '../subscriptions/subscription-access.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { lockReferralWallet, money, postReferral, referralTransactionView, referralWalletView, type Tx } from './referral-ledger.js';
import type { AdjustReferralWalletDto, ReferralListQueryDto, ReferralWalletListQueryDto, UpdateReferralProgramDto } from './referrals.dto.js';

type Actor = Pick<AuditEntry, 'actorType' | 'superAdminId' | 'businessUserId' | 'ipAddress' | 'userAgent'>;

/** The payment and subscription facts the program needs when a payment is recorded. */
export interface ReferralPaymentEvent {
  payment: { id: string; businessId: string; amount: Prisma.Decimal; currency: SubscriptionCurrency };
  subscription: { id: string; plan: SubscriptionPlan; startDate: string; endDate: string; locationId?: string | null };
}

const DAY_MS = 86_400_000;
const decimalOrNull = (value: Prisma.Decimal | null) => (value === null ? null : value.toFixed(2));

const REFERRAL_INCLUDE = {
  referrer: { select: { id: true, name: true } },
  referred: { select: { id: true, name: true } },
  cashback: true,
} satisfies Prisma.BusinessReferralInclude;
type ReferralWithLinks = Prisma.BusinessReferralGetPayload<{ include: typeof REFERRAL_INCLUDE }>;

function settingsView(row: SettingsRow): ReferralProgramSettings {
  return {
    enabled: row.enabled,
    cashbackType: row.cashbackType,
    cashbackValue: row.cashbackValue.toFixed(2),
    cashbackCurrency: row.cashbackCurrency,
    cashbackMaxAmount: decimalOrNull(row.cashbackMaxAmount),
    offerType: row.offerType,
    offerValue: row.offerValue.toFixed(2),
    offerCurrency: row.offerCurrency,
    minTermMonths: row.minTermMonths,
    eligiblePlans: row.eligiblePlans as SubscriptionPlan[],
    minPaymentAmount: decimalOrNull(row.minPaymentAmount),
    requireApproval: row.requireApproval,
    cashbackExpiryDays: row.cashbackExpiryDays,
    maxReferralsPerBusiness: row.maxReferralsPerBusiness,
    referralValidityDays: row.referralValidityDays,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function cashbackView(row: Prisma.ReferralCashbackGetPayload<object>): ReferralCashbackView {
  return {
    id: row.id,
    amount: money(row.amount),
    currency: row.currency,
    status: row.status,
    rewardType: row.rewardType,
    rewardValue: money(row.rewardValue),
    paymentAmount: money(row.paymentAmount),
    paymentCurrency: row.paymentCurrency,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

function recordView(row: ReferralWithLinks): ReferralRecordRow {
  return {
    id: row.id,
    code: row.code,
    referrer: row.referrer,
    referred: row.referred,
    status: row.status,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    offer: row.offerType
      ? { type: row.offerType, value: decimalOrNull(row.offerValue), discount: decimalOrNull(row.offerDiscount), currency: row.offerCurrency, freeDays: row.offerFreeDays, appliedAt: row.offerAppliedAt?.toISOString() ?? null }
      : null,
    cashback: row.cashback ? cashbackView(row.cashback) : null,
    closedReason: row.closedReason,
    salesLeadId: row.salesLeadId,
    createdAt: row.createdAt.toISOString(),
  };
}

// A business that can take part: live, not archived, not a 1-Day Demo.
const LIVE_BUSINESS = { archivedAt: null, demoExpiresAt: null, status: 'ACTIVE' } satisfies Prisma.BusinessWhereInput;

@Injectable()
export class ReferralProgramService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // ───────────── Settings ─────────────

  async settings(db: Tx | PrismaService = this.prisma): Promise<ReferralProgramSettings> {
    return settingsView(await this.settingsRow(db));
  }

  private async settingsRow(db: Tx | PrismaService): Promise<SettingsRow> {
    const row = await db.referralProgramSettings.findUnique({ where: { id: 1 } });
    if (row) return row;
    // The migration adds the row; this only covers a database where it was removed by hand.
    return db.referralProgramSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  }

  // Saves the settings (audited with what changed). Existing referrals and cashback keep the values they were made with.
  async updateSettings(dto: UpdateReferralProgramDto, actor: SuperAdminActor): Promise<ReferralProgramSettings> {
    const problems: string[] = [];
    if (dto.cashbackType === 'PERCENT' && Number(dto.cashbackValue) > 100) problems.push('Cashback percentage: enter 100 or less.');
    if (dto.offerType === 'PERCENT' && Number(dto.offerValue) >= 100) problems.push('Joining offer percentage: enter less than 100.');
    if (dto.offerType === 'FREE_DAYS' && (!Number.isInteger(Number(dto.offerValue)) || Number(dto.offerValue) < 1 || Number(dto.offerValue) > 3650)) problems.push('Free days: enter a whole number from 1 to 3650.');
    if (dto.offerType !== 'NONE' && Number(dto.offerValue) <= 0) problems.push('Joining offer: enter a value above zero, or choose no joining offer.');
    if (dto.enabled && Number(dto.cashbackValue) <= 0 && dto.offerType === 'NONE') problems.push('Set a cashback or a joining offer before switching the program on.');
    if (problems.length > 0) throw new BadRequestException(problems);
    return this.prisma.$transaction(async (tx) => {
      const before = settingsView(await this.settingsRow(tx));
      const row = await tx.referralProgramSettings.update({
        where: { id: 1 },
        data: {
          enabled: dto.enabled,
          cashbackType: dto.cashbackType,
          cashbackValue: dto.cashbackValue,
          cashbackCurrency: dto.cashbackCurrency,
          cashbackMaxAmount: dto.cashbackType === 'PERCENT' ? (dto.cashbackMaxAmount ?? null) : null,
          offerType: dto.offerType,
          offerValue: dto.offerType === 'NONE' ? '0' : dto.offerValue,
          offerCurrency: dto.offerCurrency,
          minTermMonths: dto.minTermMonths,
          eligiblePlans: [...new Set(dto.eligiblePlans)],
          minPaymentAmount: dto.minPaymentAmount ?? null,
          requireApproval: dto.requireApproval,
          cashbackExpiryDays: dto.cashbackExpiryDays ?? null,
          maxReferralsPerBusiness: dto.maxReferralsPerBusiness ?? null,
          referralValidityDays: dto.referralValidityDays ?? null,
          updatedBySuperAdminId: actor.superAdminId ?? null,
        },
      });
      const after = settingsView(row);
      const changed = (Object.keys(after) as (keyof ReferralProgramSettings)[]).filter((key) => key !== 'updatedAt' && JSON.stringify(after[key]) !== JSON.stringify(before[key]));
      if (changed.length > 0) {
        await this.audit.record({ ...actor, action: 'referral_program.updated', entityType: 'ReferralProgramSettings', entityId: '1', metadata: { changed, before: pick(before, changed), after: pick(after, changed) } as Prisma.InputJsonValue }, tx);
      }
      return after;
    });
  }

  // ───────────── Codes ─────────────

  // The business's code, made on first use. Only a live business with an active subscription gets one.
  async ensureCode(businessId: string): Promise<string | null> {
    const existing = await this.prisma.businessReferralCode.findUnique({ where: { businessId } });
    if (existing) return existing.active ? existing.code : null;
    const today = toDbDate(subscriptionToday());
    const eligible = await this.prisma.business.findFirst({
      where: { id: businessId, ...LIVE_BUSINESS, subscriptions: { some: { status: 'ACTIVE', startDate: { lte: today }, endDate: { gte: today } } } },
      select: { id: true },
    });
    if (!eligible) return null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = Array.from({ length: REFERRAL_CODE_LENGTH }, () => REFERRAL_CODE_ALPHABET[randomInt(REFERRAL_CODE_ALPHABET.length)]).join('');
      try {
        const created = await this.prisma.businessReferralCode.create({ data: { businessId, code } });
        return created.code;
      } catch (error) {
        // Another request made this business's code at the same moment: use it. A code taken by another business: retry.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const mine = await this.prisma.businessReferralCode.findUnique({ where: { businessId } });
          if (mine) return mine.active ? mine.code : null;
          continue;
        }
        throw error;
      }
    }
    throw new ConflictException('Could not make a referral code. Please try again.');
  }

  // A code as the landing page shows it: the referring hotel's name and the joining offer, or not valid.
  async publicInfo(rawCode: string): Promise<PublicReferralInfo> {
    const code = normalizeReferralCode(rawCode);
    const invalid: PublicReferralInfo = { code: (rawCode ?? '').slice(0, 16).toUpperCase(), valid: false, referrerName: null, offerText: null };
    if (!code) return invalid;
    const settings = await this.settingsRow(this.prisma);
    if (!settings.enabled) return invalid;
    const row = await this.prisma.businessReferralCode.findFirst({ where: { code, active: true, business: LIVE_BUSINESS }, select: { code: true, business: { select: { name: true } } } });
    if (!row) return invalid;
    return { code: row.code, valid: true, referrerName: row.business.name, offerText: settings.offerType === 'NONE' ? null : referralOfferText({ type: settings.offerType, value: settings.offerValue.toFixed(2), currency: settings.offerCurrency }) };
  }

  // The active code row for an enquiry or a new business (null when the program is off or the code is not valid).
  async findActiveCode(db: Tx | PrismaService, rawCode: string | null | undefined) {
    const code = normalizeReferralCode(rawCode);
    if (!code) return null;
    const settings = await this.settingsRow(db);
    if (!settings.enabled) return null;
    return db.businessReferralCode.findFirst({ where: { code, active: true, business: LIVE_BUSINESS }, include: { business: { select: { id: true, name: true, contactEmail: true, contactPhone: true } } } });
  }

  // ───────────── Linking a referred business ─────────────

  // Links a business to the referring business's code (called when the Super Admin creates the business, or later from
  // the business page). Refuses everything that could pay a reward twice or to the wrong business.
  async attach(tx: Tx, input: { referredBusinessId: string; code: string; salesLeadId?: string | null }, actor: SuperAdminActor): Promise<void> {
    const settings = await this.settingsRow(tx);
    if (!settings.enabled) throw new BadRequestException(['The referral program is switched off.']);
    const code = normalizeReferralCode(input.code);
    if (!code) throw new BadRequestException(['Referral code: enter the 6 to 16 letters and digits of the code.']);
    const found = await this.findActiveCode(tx, code);
    if (!found) throw new BadRequestException([`Referral code ${code} is not valid.`]);
    // The referred business is locked, so two links at once cannot both pass the checks below.
    const [referred] = await tx.$queryRaw<{ id: string; contactEmail: string | null; contactPhone: string | null; demoExpiresAt: Date | null; archivedAt: Date | null }[]>`
      SELECT "id", "contactEmail", "contactPhone", "demoExpiresAt", "archivedAt" FROM "businesses" WHERE "id" = ${input.referredBusinessId}::uuid FOR UPDATE`;
    if (!referred || referred.archivedAt) throw new NotFoundException('Business not found.');
    if (referred.demoExpiresAt) throw new BadRequestException(['A 1-Day Demo business cannot be referred.']);
    if (found.businessId === referred.id) throw new BadRequestException(['A business cannot use its own referral code.']);
    if (sameContact(found.business, referred)) throw new BadRequestException(['This business has the same email or phone as the referring business, so it cannot be referred by it.']);
    const earlier = await tx.businessReferral.findUnique({ where: { referredBusinessId: referred.id }, select: { code: true } });
    if (earlier) throw new ConflictException(`This business was already referred with code ${earlier.code}. A business can use only one referral code.`);
    if ((await tx.subscriptionPayment.count({ where: { businessId: referred.id } })) > 0) throw new ConflictException('Only a new business without a subscription payment can be referred.');
    if (settings.maxReferralsPerBusiness !== null) {
      // The referrer's code row is locked, so two new referrals at once cannot pass the limit together.
      await tx.$queryRaw`SELECT 1 FROM "business_referral_codes" WHERE "id" = ${found.id}::uuid FOR UPDATE`;
      const made = await tx.businessReferral.count({ where: { referrerBusinessId: found.businessId, status: { not: 'REJECTED' } } });
      if (made >= settings.maxReferralsPerBusiness) throw new ConflictException(`${found.business.name} has reached its limit of ${settings.maxReferralsPerBusiness} referrals.`);
    }
    const referral = await tx.businessReferral.create({
      data: {
        codeId: found.id,
        code: found.code,
        referrerBusinessId: found.businessId,
        referredBusinessId: referred.id,
        salesLeadId: input.salesLeadId ?? null,
        expiresAt: settings.referralValidityDays ? new Date(Date.now() + settings.referralValidityDays * DAY_MS) : null,
        createdBySuperAdminId: actor.superAdminId ?? null,
      },
    });
    await this.audit.record({ ...actor, businessId: referred.id, action: 'business_referral.created', entityType: 'BusinessReferral', entityId: referral.id, metadata: { code: found.code, referrerBusinessId: found.businessId, salesLeadId: input.salesLeadId ?? null } }, tx);
  }

  // Links an existing business from its page (Super Admin).
  async attachExisting(businessId: string, code: string, actor: SuperAdminActor): Promise<BusinessReferralBadge | null> {
    await this.prisma.$transaction((tx) => this.attach(tx, { referredBusinessId: businessId, code }, actor));
    return this.badge(businessId);
  }

  // The referral of a business, for the Super Admin's business and subscription pages.
  async badge(businessId: string): Promise<BusinessReferralBadge | null> {
    const referral = await this.prisma.businessReferral.findUnique({ where: { referredBusinessId: businessId }, include: { referrer: { select: { name: true } } } });
    if (!referral) return null;
    const settings = await this.settingsRow(this.prisma);
    const offer =
      referral.status === 'PENDING' && settings.enabled && settings.offerType !== 'NONE'
        ? { type: settings.offerType, value: settings.offerValue.toFixed(2), currency: settings.offerCurrency, text: referralOfferText({ type: settings.offerType, value: settings.offerValue.toFixed(2), currency: settings.offerCurrency }) }
        : null;
    return {
      referralId: referral.id,
      status: referral.status,
      referrerName: referral.referrer.name,
      code: referral.code,
      offer,
      conditions: { eligiblePlans: settings.eligiblePlans as SubscriptionPlan[], minTermMonths: settings.minTermMonths, minPaymentAmount: decimalOrNull(settings.minPaymentAmount) },
    };
  }

  // ───────────── Payments and refunds (called inside the payment's transaction) ─────────────

  // Called by SubscriptionsService after it records a payment. Makes the referral Successful on the first payment that
  // meets the conditions: applies the joining offer and makes the cashback. Anything else leaves the referral as it is.
  async onPaymentRecorded(tx: Tx, event: ReferralPaymentEvent, actor: Actor): Promise<void> {
    const { payment, subscription } = event;
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "business_referrals" WHERE "referredBusinessId" = ${payment.businessId}::uuid FOR UPDATE`;
    if (!locked) return;
    const referral = await tx.businessReferral.findUniqueOrThrow({ where: { id: locked.id }, include: { referrer: { select: { id: true, name: true, status: true, archivedAt: true } }, referred: { select: { name: true } } } });
    if (referral.status !== 'PENDING') return;
    if (referral.expiresAt && referral.expiresAt.getTime() < Date.now()) {
      await this.close(tx, referral.id, 'EXPIRED', 'No eligible subscription payment before the referral deadline.');
      await this.audit.record({ ...actor, businessId: payment.businessId, action: 'business_referral.expired', entityType: 'BusinessReferral', entityId: referral.id, metadata: { paymentId: payment.id } }, tx);
      return;
    }
    const settings = await this.settingsRow(tx);
    if (!settings.enabled) return;
    const problems = referralPaymentProblems(
      { eligiblePlans: settings.eligiblePlans as SubscriptionPlan[], minTermMonths: settings.minTermMonths, minPaymentAmount: decimalOrNull(settings.minPaymentAmount) },
      { plan: subscription.plan, startDate: subscription.startDate, endDate: subscription.endDate, amount: payment.amount.toFixed(2) },
    );
    if (problems.length > 0) {
      await this.audit.record({ ...actor, businessId: payment.businessId, action: 'business_referral.payment_not_eligible', entityType: 'BusinessReferral', entityId: referral.id, metadata: { paymentId: payment.id, problems } }, tx);
      return;
    }

    // The joining offer.
    let offerDiscount: Prisma.Decimal | null = null;
    let offerFreeDays: number | null = null;
    let offerNote = '';
    if (settings.offerType === 'FIXED' || settings.offerType === 'PERCENT') {
      if (settings.offerType === 'FIXED' && settings.offerCurrency !== payment.currency) {
        offerNote = ` (the fixed offer is in ${settings.offerCurrency}, the payment in ${payment.currency}: not applied)`;
      } else {
        offerDiscount = new Prisma.Decimal(referralOfferDiscount({ type: settings.offerType, value: settings.offerValue.toFixed(2) }, payment.amount.toFixed(2)));
      }
    } else if (settings.offerType === 'FREE_DAYS') {
      offerFreeDays = settings.offerValue.toNumber();
      const newEnd = addDays(subscription.endDate, offerFreeDays);
      const clash = await tx.businessSubscription.findFirst({
        where: {
          businessId: payment.businessId,
          id: { not: subscription.id },
          locationId: subscription.locationId ?? null,
          status: { in: ['ACTIVE', 'PENDING'] },
          startDate: { lte: toDbDate(newEnd) },
          endDate: { gte: toDbDate(addDays(subscription.endDate, 1)) },
        },
        select: { startDate: true },
      });
      if (clash) throw new ConflictException(`The joining offer adds ${offerFreeDays} free days (to ${newEnd}), which would overlap the subscription starting ${dateOnly(clash.startDate)}. Move that subscription first.`);
      await tx.businessSubscription.update({ where: { id: subscription.id }, data: { endDate: toDbDate(newEnd) } });
      await this.audit.record({ ...actor, businessId: payment.businessId, action: 'subscription.referral_offer_applied', entityType: 'BusinessSubscription', entityId: subscription.id, metadata: { freeDays: offerFreeDays, endDateBefore: subscription.endDate, endDateAfter: newEnd, referralId: referral.id } }, tx);
    }
    await tx.businessReferral.update({
      where: { id: referral.id },
      data: {
        status: 'SUCCESSFUL',
        qualifyingPaymentId: payment.id,
        offerType: settings.offerType,
        offerValue: settings.offerType === 'NONE' ? null : settings.offerValue,
        offerDiscount,
        offerCurrency: offerDiscount ? payment.currency : null,
        offerFreeDays,
        offerAppliedAt: settings.offerType === 'NONE' || (settings.offerType === 'FIXED' && !offerDiscount) ? null : new Date(),
      },
    });
    await this.audit.record(
      { ...actor, businessId: payment.businessId, action: 'business_referral.successful', entityType: 'BusinessReferral', entityId: referral.id, metadata: { paymentId: payment.id, offerType: settings.offerType, offerDiscount: offerDiscount?.toFixed(2) ?? null, offerFreeDays, note: offerNote || null } },
      tx,
    );

    // The cashback (only to a referrer that is still live).
    if (referral.referrer.status !== 'ACTIVE' || referral.referrer.archivedAt) return;
    const rule = { cashbackType: settings.cashbackType, cashbackValue: settings.cashbackValue.toFixed(2), cashbackMaxAmount: decimalOrNull(settings.cashbackMaxAmount) };
    const amount = new Prisma.Decimal(referralCashbackAmount(rule, payment.amount.toFixed(2)));
    if (amount.lte(0)) return;
    const currency = settings.cashbackType === 'FIXED' ? settings.cashbackCurrency : payment.currency;
    const credited = !settings.requireApproval;
    const cashback = await tx.referralCashback.create({
      data: {
        referralId: referral.id,
        businessId: referral.referrerBusinessId,
        paymentId: payment.id,
        paymentAmount: payment.amount,
        paymentCurrency: payment.currency,
        rewardType: settings.cashbackType,
        rewardValue: settings.cashbackValue,
        amount,
        currency,
        status: credited ? 'CREDITED' : 'PENDING_APPROVAL',
        expiresAt: credited && settings.cashbackExpiryDays ? new Date(Date.now() + settings.cashbackExpiryDays * DAY_MS) : null,
        decidedAt: credited ? new Date() : null,
      },
    });
    const wallet = await lockReferralWallet(tx, referral.referrerBusinessId, currency);
    await postReferral(
      tx,
      wallet,
      credited
        ? { type: 'CASHBACK_CREDITED', available: amount, earned: amount, cashbackId: cashback.id, description: `Cashback for referring ${referral.referred.name}.`, superAdminId: actor.superAdminId }
        : { type: 'CASHBACK_PENDING', pending: amount, cashbackId: cashback.id, description: `Cashback for referring ${referral.referred.name}, waiting for CloudMyHotel's approval.`, superAdminId: actor.superAdminId },
    );
    await this.audit.record({ ...actor, businessId: referral.referrerBusinessId, action: credited ? 'referral_cashback.credited' : 'referral_cashback.created', entityType: 'ReferralCashback', entityId: cashback.id, metadata: { referralId: referral.id, paymentId: payment.id, amount: amount.toFixed(2), currency } }, tx);
  }

  // Called by SubscriptionsService inside the transaction that marks a payment refunded: the referral it made successful is
  // closed for good, and its cashback is cancelled (waiting) or reversed out of the wallet (credited).
  async onPaymentRefunded(tx: Tx, paymentId: string, reason: string, actor: Actor): Promise<void> {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "business_referrals" WHERE "qualifyingPaymentId" = ${paymentId}::uuid FOR UPDATE`;
    if (!locked) return;
    const referral = await tx.businessReferral.findUniqueOrThrow({ where: { id: locked.id }, include: { cashback: true, referred: { select: { name: true } } } });
    if (referral.status !== 'SUCCESSFUL') return;
    await this.close(tx, referral.id, 'CANCELLED', `Payment refunded: ${reason}`);
    await this.audit.record({ ...actor, businessId: referral.referredBusinessId, action: 'business_referral.cancelled', entityType: 'BusinessReferral', entityId: referral.id, metadata: { paymentId, reason } }, tx);
    const cashback = referral.cashback;
    if (!cashback || (cashback.status !== 'PENDING_APPROVAL' && cashback.status !== 'CREDITED')) return;
    const wallet = await lockReferralWallet(tx, cashback.businessId, cashback.currency);
    const waiting = cashback.status === 'PENDING_APPROVAL';
    await tx.referralCashback.update({ where: { id: cashback.id }, data: { status: 'REVERSED', decidedAt: new Date(), reason: `Payment refunded: ${reason}`.slice(0, 500) } });
    await postReferral(
      tx,
      wallet,
      waiting
        ? { type: 'CASHBACK_REVERSED', pending: cashback.amount.neg(), cashbackId: cashback.id, description: `Cashback cancelled: ${referral.referred.name}'s payment was refunded.`, superAdminId: actor.superAdminId }
        : { type: 'CASHBACK_REVERSED', available: cashback.amount.neg(), earned: cashback.amount.neg(), cashbackId: cashback.id, description: `Cashback reversed: ${referral.referred.name}'s payment was refunded.`, superAdminId: actor.superAdminId },
    );
    await this.audit.record({ ...actor, businessId: cashback.businessId, action: 'referral_cashback.reversed', entityType: 'ReferralCashback', entityId: cashback.id, metadata: { amount: money(cashback.amount), currency: cashback.currency, reason, wasWaiting: waiting } }, tx);
  }

  // The joining offer's discount on a payment, for its invoice (null when the payment got none).
  async invoiceDiscount(db: Tx | PrismaService, paymentId: string): Promise<{ discount: Prisma.Decimal; code: string } | null> {
    const referral = await db.businessReferral.findUnique({ where: { qualifyingPaymentId: paymentId }, select: { offerDiscount: true, code: true, status: true } });
    if (!referral?.offerDiscount || referral.offerDiscount.lte(0)) return null;
    return { discount: referral.offerDiscount, code: referral.code };
  }

  private async close(tx: Tx, referralId: string, status: 'EXPIRED' | 'CANCELLED' | 'REJECTED', reason: string): Promise<void> {
    await tx.businessReferral.update({ where: { id: referralId }, data: { status, closedAt: new Date(), closedReason: reason.slice(0, 500) } });
  }

  // ───────────── Super Admin decisions ─────────────

  async approveCashback(cashbackId: string, actor: SuperAdminActor): Promise<ReferralRecordRow> {
    const referralId = await this.prisma.$transaction(async (tx) => {
      const cashback = await this.lockCashback(tx, cashbackId);
      if (cashback.status !== 'PENDING_APPROVAL') throw new ConflictException('Only cashback waiting for approval can be approved.');
      if (cashback.payment.refundedAt) throw new ConflictException('The subscription payment was refunded.');
      const settings = await this.settingsRow(tx);
      const wallet = await lockReferralWallet(tx, cashback.businessId, cashback.currency);
      await tx.referralCashback.update({
        where: { id: cashback.id },
        data: { status: 'CREDITED', decidedAt: new Date(), decidedBySuperAdminId: actor.superAdminId ?? null, expiresAt: settings.cashbackExpiryDays ? new Date(Date.now() + settings.cashbackExpiryDays * DAY_MS) : null },
      });
      await postReferral(tx, wallet, { type: 'CASHBACK_CREDITED', available: cashback.amount, pending: cashback.amount.neg(), earned: cashback.amount, cashbackId: cashback.id, description: `Cashback for referring ${cashback.referral.referred.name}, approved by CloudMyHotel.`, superAdminId: actor.superAdminId });
      await this.audit.record({ ...actor, businessId: cashback.businessId, action: 'referral_cashback.approved', entityType: 'ReferralCashback', entityId: cashback.id, metadata: { amount: money(cashback.amount), currency: cashback.currency } }, tx);
      return cashback.referralId;
    });
    return this.record(referralId);
  }

  async rejectCashback(cashbackId: string, reason: string, actor: SuperAdminActor): Promise<ReferralRecordRow> {
    const referralId = await this.prisma.$transaction(async (tx) => {
      const cashback = await this.lockCashback(tx, cashbackId);
      if (cashback.status !== 'PENDING_APPROVAL') throw new ConflictException('Only cashback waiting for approval can be rejected.');
      const wallet = await lockReferralWallet(tx, cashback.businessId, cashback.currency);
      await tx.referralCashback.update({ where: { id: cashback.id }, data: { status: 'REJECTED', decidedAt: new Date(), decidedBySuperAdminId: actor.superAdminId ?? null, reason } });
      await postReferral(tx, wallet, { type: 'CASHBACK_REJECTED', pending: cashback.amount.neg(), cashbackId: cashback.id, description: `Cashback for referring ${cashback.referral.referred.name} was not approved: ${reason}`, superAdminId: actor.superAdminId });
      await this.audit.record({ ...actor, businessId: cashback.businessId, action: 'referral_cashback.rejected', entityType: 'ReferralCashback', entityId: cashback.id, metadata: { amount: money(cashback.amount), currency: cashback.currency, reason } }, tx);
      return cashback.referralId;
    });
    return this.record(referralId);
  }

  // Rejects a pending referral (for example a referral that should not count); nothing is rewarded for it afterwards.
  async rejectReferral(referralId: string, reason: string, actor: SuperAdminActor): Promise<ReferralRecordRow> {
    await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string; status: string; referredBusinessId: string }[]>`SELECT "id", "status"::text AS "status", "referredBusinessId" FROM "business_referrals" WHERE "id" = ${referralId}::uuid FOR UPDATE`;
      if (!locked) throw new NotFoundException('Referral not found.');
      if (locked.status !== 'PENDING') throw new ConflictException('Only a pending referral can be rejected. For a successful one, reject its cashback.');
      await this.close(tx, referralId, 'REJECTED', reason);
      await this.audit.record({ ...actor, businessId: locked.referredBusinessId, action: 'business_referral.rejected', entityType: 'BusinessReferral', entityId: referralId, metadata: { reason } }, tx);
    });
    return this.record(referralId);
  }

  // A manual wallet change (credit, debit, or cashback used for a subscription), audited with the reason. A debit can
  // never take the available balance below zero.
  async adjustWallet(businessId: string, dto: AdjustReferralWalletDto, actor: SuperAdminActor): Promise<ReferralWalletRow> {
    await this.prisma.$transaction(async (tx) => {
      const business = await tx.business.findUnique({ where: { id: businessId }, select: { id: true, archivedAt: true } });
      if (!business || business.archivedAt) throw new NotFoundException('Business not found.');
      const amount = new Prisma.Decimal(dto.amount);
      const wallet = await lockReferralWallet(tx, businessId, dto.currency);
      const credit = dto.type === 'ADJUSTMENT_CREDIT';
      if (!credit && wallet.available.lt(amount)) throw new ConflictException(`The available ${dto.currency} cashback (${money(wallet.available)}) is less than ${amount.toFixed(2)}.`);
      await postReferral(tx, wallet, {
        type: dto.type,
        available: credit ? amount : amount.neg(),
        earned: credit ? amount : undefined,
        used: dto.type === 'REDEEMED' ? amount : undefined,
        description: `${REFERRAL_WALLET_TRANSACTION_LABELS[dto.type]}: ${dto.reason}`,
        superAdminId: actor.superAdminId,
      });
      await this.audit.record({ ...actor, businessId, action: 'referral_wallet.adjusted', entityType: 'ReferralWallet', entityId: wallet.id, metadata: { type: dto.type, amount: amount.toFixed(2), currency: dto.currency, reason: dto.reason } }, tx);
    });
    const wallets = await this.wallets({ page: 1, pageSize: 100, businessId });
    return wallets.items.find((row) => row.currency === dto.currency)!;
  }

  private async lockCashback(tx: Tx, cashbackId: string) {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "referral_cashbacks" WHERE "id" = ${cashbackId}::uuid FOR UPDATE`;
    if (!locked) throw new NotFoundException('Cashback not found.');
    return tx.referralCashback.findUniqueOrThrow({ where: { id: cashbackId }, include: { payment: { select: { refundedAt: true } }, referral: { select: { referred: { select: { name: true } } } } } });
  }

  // ───────────── Expiry (ReferralExpiryService) ─────────────

  // Expires pending referrals past their deadline and credited cashback past its expiry date. Each change is its own
  // transaction with the row locked. Expiring cashback removes what is left of it from the available balance (never
  // below zero, since some of it may have been used). Returns how many rows changed.
  async expireDue(now: Date = new Date()): Promise<{ referrals: number; cashback: number }> {
    let referrals = 0;
    let cashback = 0;
    const dueReferrals = await this.prisma.businessReferral.findMany({ where: { status: 'PENDING', expiresAt: { lt: now } }, select: { id: true }, take: 200 });
    for (const { id } of dueReferrals) {
      const changed = await this.prisma.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<{ status: string; referredBusinessId: string; expiresAt: Date | null }[]>`SELECT "status"::text AS "status", "referredBusinessId", "expiresAt" FROM "business_referrals" WHERE "id" = ${id}::uuid FOR UPDATE`;
        if (!row || row.status !== 'PENDING' || !row.expiresAt || row.expiresAt >= now) return false;
        await this.close(tx, id, 'EXPIRED', 'No eligible subscription payment before the referral deadline.');
        await this.audit.record({ actorType: 'SYSTEM', businessId: row.referredBusinessId, action: 'business_referral.expired', entityType: 'BusinessReferral', entityId: id }, tx);
        return true;
      });
      if (changed) referrals++;
    }
    const dueCashback = await this.prisma.referralCashback.findMany({ where: { status: 'CREDITED', expiresAt: { lt: now } }, select: { id: true }, take: 200 });
    for (const { id } of dueCashback) {
      const changed = await this.prisma.$transaction(async (tx) => {
        const row = await this.lockCashback(tx, id);
        if (row.status !== 'CREDITED' || !row.expiresAt || row.expiresAt >= now) return false;
        const wallet = await lockReferralWallet(tx, row.businessId, row.currency);
        const left = Prisma.Decimal.max(0, Prisma.Decimal.min(row.amount, wallet.available));
        await tx.referralCashback.update({ where: { id }, data: { status: 'EXPIRED' } });
        await postReferral(tx, wallet, { type: 'CASHBACK_EXPIRED', available: left.neg(), expired: left, cashbackId: id, description: `Unused cashback for referring ${row.referral.referred.name} expired.` });
        await this.audit.record({ actorType: 'SYSTEM', businessId: row.businessId, action: 'referral_cashback.expired', entityType: 'ReferralCashback', entityId: id, metadata: { amount: money(row.amount), removed: left.toFixed(2), currency: row.currency } }, tx);
        return true;
      });
      if (changed) cashback++;
    }
    return { referrals, cashback };
  }

  // ───────────── Lists ─────────────

  async record(referralId: string): Promise<ReferralRecordRow> {
    const row = await this.prisma.businessReferral.findUnique({ where: { id: referralId }, include: REFERRAL_INCLUDE });
    if (!row) throw new NotFoundException('Referral not found.');
    return recordView(row);
  }

  async list(query: ReferralListQueryDto): Promise<Paginated<ReferralRecordRow> & { summary: ReferralRecordSummary }> {
    const search = query.search?.trim();
    const where: Prisma.BusinessReferralWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.cashback === 'WAITING' ? { cashback: { status: 'PENDING_APPROVAL' } } : {}),
      ...(search
        ? { OR: [{ code: { contains: search.toUpperCase() } }, { referrer: { name: { contains: search, mode: 'insensitive' } } }, { referred: { name: { contains: search, mode: 'insensitive' } } }] }
        : {}),
    };
    const [rows, total, groups, waiting] = await this.prisma.$transaction([
      this.prisma.businessReferral.findMany({ where, include: REFERRAL_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.businessReferral.count({ where }),
      this.prisma.businessReferral.groupBy({ by: ['status'], _count: { _all: true }, orderBy: { status: 'asc' } }),
      this.prisma.referralCashback.count({ where: { status: 'PENDING_APPROVAL' } }),
    ]);
    const count = (status: string) => groups.find((group) => group.status === status)?._count._all ?? 0;
    return {
      ...toPage(rows.map(recordView), total, query),
      summary: { pending: count('PENDING'), successful: count('SUCCESSFUL'), rejected: count('REJECTED'), expired: count('EXPIRED'), cancelled: count('CANCELLED'), cashbackWaiting: waiting },
    };
  }

  async wallets(query: ReferralWalletListQueryDto): Promise<Paginated<ReferralWalletRow>> {
    const search = query.search?.trim();
    const where: Prisma.ReferralWalletWhereInput = {
      ...(query.businessId ? { businessId: query.businessId } : {}),
      ...(search ? { business: { name: { contains: search, mode: 'insensitive' } } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.referralWallet.findMany({ where, include: { business: { select: { name: true, referralCode: { select: { code: true } } } } }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.referralWallet.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({ ...referralWalletView(row), businessId: row.businessId, businessName: row.business.name, code: row.business.referralCode?.code ?? null })),
      total,
      query,
    );
  }

  async walletTransactions(businessId: string, query: { page: number; pageSize: number }): Promise<Paginated<ReferralWalletTransactionRow>> {
    const where = { businessId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.referralWalletTransaction.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      this.prisma.referralWalletTransaction.count({ where }),
    ]);
    return toPage(rows.map(referralTransactionView), total, query);
  }

  // The business's own Refer & Earn page: only its own code, referrals, wallet, and ledger (businessId from the session).
  async dashboard(businessId: string): Promise<OwnReferralDashboard> {
    const settings = await this.settingsRow(this.prisma);
    const code = settings.enabled ? await this.ensureCode(businessId) : ((await this.prisma.businessReferralCode.findUnique({ where: { businessId } }))?.code ?? null);
    const [referrals, wallets, transactions] = await Promise.all([
      this.prisma.businessReferral.findMany({
        where: { referrerBusinessId: businessId },
        include: { cashback: true, referred: { select: { name: true, subscriptions: { orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }], take: 1, select: { status: true } } } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 200,
      }),
      this.prisma.referralWallet.findMany({ where: { businessId }, orderBy: { currency: 'asc' } }),
      this.prisma.referralWalletTransaction.findMany({ where: { businessId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100 }),
    ]);
    const settingsValues = settingsView(settings);
    return {
      programEnabled: settings.enabled,
      code: settings.enabled ? code : null,
      linkPath: settings.enabled && code ? `/home?ref=${code}` : null,
      unavailableReason: !settings.enabled ? 'The referral program is not running at the moment.' : code ? null : 'Your referral code appears once your business has an active CloudMyHotel subscription.',
      offerText: settings.enabled && settings.offerType !== 'NONE' ? referralOfferText({ type: settings.offerType, value: settingsValues.offerValue, currency: settings.offerCurrency }) : null,
      cashbackText: settings.enabled && settings.cashbackValue.gt(0) ? referralCashbackText(settingsValues) : null,
      totals: { referrals: referrals.length, pending: referrals.filter((row) => row.status === 'PENDING').length, successful: referrals.filter((row) => row.status === 'SUCCESSFUL').length },
      wallets: wallets.map(referralWalletView),
      referrals: referrals.map((row) => ({
        id: row.id,
        referredBusinessName: row.referred.name,
        status: row.status,
        subscriptionStatus: row.referred.subscriptions[0]?.status ?? null,
        cashback: row.cashback ? cashbackView(row.cashback) : null,
        createdAt: row.createdAt.toISOString(),
      })),
      transactions: transactions.map(referralTransactionView),
    };
  }
}

function pick<T extends object>(value: T, keys: (keyof T)[]): Partial<T> {
  return Object.fromEntries(keys.map((key) => [key, value[key]])) as Partial<T>;
}

// The same email (ignoring case) or the same phone digits (last 10) as the referring business.
function sameContact(a: { contactEmail: string | null; contactPhone: string | null }, b: { contactEmail: string | null; contactPhone: string | null }): boolean {
  const email = (value: string | null) => value?.trim().toLowerCase() || null;
  const phone = (value: string | null) => {
    const digits = (value ?? '').replace(/\D/g, '');
    return digits.length >= 7 ? digits.slice(-10) : null;
  };
  return (email(a.contactEmail) !== null && email(a.contactEmail) === email(b.contactEmail)) || (phone(a.contactPhone) !== null && phone(a.contactPhone) === phone(b.contactPhone));
}
