// Subscription Pricing (owner request 2026-12-11): price per location for each duration and currency, with history, and
// the billing settings (currency referrals are priced in, the duration offered first, and the GST added to location
// subscriptions; GST is never hard-coded). A price row is never edited: a new row takes over from its effective date, so
// a subscription keeps the price it was created with and the history shows every change.
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import {
  INVOICE_TAX_MODES,
  RESELLER_PRICING_PERIODS,
  SUBSCRIPTION_CURRENCIES,
  subscriptionToday,
  type CurrentSubscriptionPricing,
  type InvoiceTaxMode,
  type ResellerPricingPeriod,
  type SubscriptionBillingSettings,
  type SubscriptionCurrency,
  type SubscriptionPriceRow,
} from '@hms/shared';
import { Prisma, type SubscriptionPrice } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import { dateOnly, toDbDate } from '../subscriptions/subscription-access.service.js';
import { money, type Tx } from './reseller-ledger.js';
import type { CreateSubscriptionPriceDto, SaveSubscriptionBillingDto } from './reseller-management.dto.js';

export const SUBSCRIPTION_BILLING_KEY = 'subscription_billing';

// Until the Super Admin saves the settings: rupees, yearly, and no GST (nothing is charged before a price exists anyway).
const DEFAULT_SETTINGS: Omit<SubscriptionBillingSettings, 'updatedAt'> = { currency: 'INR', defaultPlan: 'YEARLY', taxMode: 'NONE', taxPercent: '0.00' };

type Db = Pick<Tx, 'platformSetting' | 'subscriptionPrice'>;

@Injectable()
export class SubscriptionPricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async settings(db: Pick<Tx, 'platformSetting'> = this.prisma): Promise<SubscriptionBillingSettings> {
    const row = await db.platformSetting.findUnique({ where: { key: SUBSCRIPTION_BILLING_KEY } });
    return parseSettings(row?.value ?? null, row?.updatedAt ?? null);
  }

  async saveSettings(dto: SaveSubscriptionBillingDto, actor: SuperAdminActor): Promise<SubscriptionBillingSettings> {
    const taxPercent = dto.taxMode === 'NONE' ? '0.00' : Number(dto.taxPercent).toFixed(2);
    if (dto.taxMode !== 'NONE' && (Number(taxPercent) <= 0 || Number(taxPercent) > 100)) throw new BadRequestException(['Enter a GST percentage between 0.01 and 100, or choose No GST.']);
    const value = { currency: dto.currency, defaultPlan: dto.defaultPlan, taxMode: dto.taxMode, taxPercent };
    return this.prisma.$transaction(async (tx) => {
      const before = await this.settings(tx);
      const row = await tx.platformSetting.upsert({ where: { key: SUBSCRIPTION_BILLING_KEY }, create: { key: SUBSCRIPTION_BILLING_KEY, value }, update: { value } });
      await this.audit.record({ ...actor, action: 'subscription_billing.updated', entityType: 'SubscriptionBilling', entityId: null, metadata: { before: { currency: before.currency, defaultPlan: before.defaultPlan, taxMode: before.taxMode, taxPercent: before.taxPercent }, after: value } }, tx);
      return parseSettings(row.value, row.updatedAt);
    });
  }

  // Every price row, newest first, with the dates each was in force.
  async history(): Promise<SubscriptionPriceRow[]> {
    const rows = await this.prisma.subscriptionPrice.findMany({
      include: { createdBy: { select: { name: true } }, _count: { select: { subscriptions: true } } },
      orderBy: [{ currency: 'asc' }, { plan: 'asc' }, { effectiveFrom: 'desc' }],
    });
    const today = subscriptionToday();
    return rows
      .map((row): SubscriptionPriceRow => {
        const later = rows.filter((other) => other.currency === row.currency && other.plan === row.plan && other.effectiveFrom > row.effectiveFrom).sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime())[0];
        const from = dateOnly(row.effectiveFrom);
        const until = later ? dateOnly(new Date(later.effectiveFrom.getTime() - 86_400_000)) : null;
        return {
          id: row.id,
          currency: row.currency,
          plan: row.plan as ResellerPricingPeriod,
          pricePerLocation: money(row.pricePerLocation),
          renewalPricePerLocation: money(row.renewalPricePerLocation),
          effectiveFrom: from,
          effectiveUntil: until,
          current: from <= today && (until === null || until >= today),
          upcoming: from > today,
          notes: row.notes,
          createdByName: row.createdBy?.name ?? null,
          subscriptions: row._count.subscriptions,
          createdAt: row.createdAt.toISOString(),
        };
      })
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.createdAt.localeCompare(a.createdAt));
  }

  // Adds a price; it takes over from its effective date (today or later; past prices cannot be rewritten).
  async create(dto: CreateSubscriptionPriceDto, actor: SuperAdminActor): Promise<SubscriptionPriceRow[]> {
    const problems: string[] = [];
    if (Number(dto.pricePerLocation) <= 0) problems.push('The price per location must be more than 0.');
    if (Number(dto.renewalPricePerLocation) <= 0) problems.push('The renewal price per location must be more than 0.');
    if (dto.effectiveFrom < subscriptionToday()) problems.push('The effective date cannot be in the past (earlier prices stay as they were).');
    if (problems.length > 0) throw new BadRequestException(problems);
    try {
      await this.prisma.$transaction(async (tx) => {
        const row = await tx.subscriptionPrice.create({
          data: {
            currency: dto.currency,
            plan: dto.plan,
            pricePerLocation: dto.pricePerLocation,
            renewalPricePerLocation: dto.renewalPricePerLocation,
            effectiveFrom: toDbDate(dto.effectiveFrom),
            notes: dto.notes ?? null,
            createdBySuperAdminId: actor.superAdminId ?? null,
          },
        });
        await this.audit.record({ ...actor, action: 'subscription_price.created', entityType: 'SubscriptionPrice', entityId: row.id, metadata: { currency: row.currency, plan: row.plan, pricePerLocation: money(row.pricePerLocation), renewalPricePerLocation: money(row.renewalPricePerLocation), effectiveFrom: dto.effectiveFrom } }, tx);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('A price for this duration and currency already starts on that date.');
      throw error;
    }
    return this.history();
  }

  // The price in force on a day for a duration and currency, or null.
  async priceOn(db: Db, currency: SubscriptionCurrency, plan: ResellerPricingPeriod, day: string = subscriptionToday()): Promise<SubscriptionPrice | null> {
    return db.subscriptionPrice.findFirst({ where: { currency, plan, effectiveFrom: { lte: toDbDate(day) } }, orderBy: { effectiveFrom: 'desc' } });
  }

  // The prices in force today in the billing currency (for the referral forms).
  async current(db: Db = this.prisma): Promise<CurrentSubscriptionPricing> {
    const settings = await this.settings(db);
    const plans: CurrentSubscriptionPricing['plans'] = [];
    for (const plan of RESELLER_PRICING_PERIODS) {
      const price = await this.priceOn(db, settings.currency, plan);
      if (price) plans.push({ plan, priceId: price.id, pricePerLocation: money(price.pricePerLocation), renewalPricePerLocation: money(price.renewalPricePerLocation), effectiveFrom: dateOnly(price.effectiveFrom) });
    }
    return { settings, plans };
  }
}

function parseSettings(value: Prisma.JsonValue | null, updatedAt: Date | null): SubscriptionBillingSettings {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const ok =
    SUBSCRIPTION_CURRENCIES.includes(v.currency as never) &&
    RESELLER_PRICING_PERIODS.includes(v.defaultPlan as never) &&
    INVOICE_TAX_MODES.includes(v.taxMode as never) &&
    typeof v.taxPercent === 'string';
  if (!ok) return { ...DEFAULT_SETTINGS, updatedAt: null };
  return { currency: v.currency as SubscriptionCurrency, defaultPlan: v.defaultPlan as ResellerPricingPeriod, taxMode: v.taxMode as InvoiceTaxMode, taxPercent: v.taxPercent as string, updatedAt: updatedAt?.toISOString() ?? null };
}
