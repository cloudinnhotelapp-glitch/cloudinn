// Package price of referred businesses (owner request 2026-12-07). The Super Admin sets one package, for example up to 12
// rooms for INR 12,000, and a price for each room above it. The referral form shows the total for the business's rooms
// (all locations together) and the reseller's commission on it before the referral can be sent; the same calculation
// (resellerQuote in @hms/shared) runs again on the server, and its result is saved with the referral.
// Kept in platform_settings under one key; no business data is involved.
import { BadRequestException, Injectable } from '@nestjs/common';
import { RESELLER_PRICING_PERIODS, SUBSCRIPTION_CURRENCIES, type ResellerPricing } from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SuperAdminActor } from '../super-admin/super-admin-audit.js';
import type { Tx } from './reseller-ledger.js';
import type { SaveResellerPricingDto } from './resellers.dto.js';

export const RESELLER_PRICING_KEY = 'reseller_pricing';

@Injectable()
export class ResellerPricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // The current pricing, or null until the Super Admin sets it.
  async get(db: Pick<Tx, 'platformSetting'> = this.prisma): Promise<ResellerPricing | null> {
    const row = await db.platformSetting.findUnique({ where: { key: RESELLER_PRICING_KEY } });
    return row ? parsePricing(row.value, row.updatedAt) : null;
  }

  async save(dto: SaveResellerPricingDto, actor: SuperAdminActor): Promise<ResellerPricing> {
    if (Number(dto.packagePrice) <= 0) throw new BadRequestException(['The package price must be more than 0.']);
    const value = { currency: dto.currency, billingPeriod: dto.billingPeriod, packageRooms: dto.packageRooms, packagePrice: Number(dto.packagePrice).toFixed(2), extraRoomPrice: Number(dto.extraRoomPrice).toFixed(2) };
    return this.prisma.$transaction(async (tx) => {
      const before = await this.get(tx);
      const row = await tx.platformSetting.upsert({ where: { key: RESELLER_PRICING_KEY }, create: { key: RESELLER_PRICING_KEY, value }, update: { value } });
      await this.audit.record(
        {
          ...actor,
          action: 'reseller_pricing.updated',
          entityType: 'ResellerPricing',
          entityId: null,
          metadata: { before: before ? withoutDate(before) : null, after: value },
        },
        tx,
      );
      return parsePricing(row.value, row.updatedAt)!;
    });
  }
}

function withoutDate(pricing: ResellerPricing) {
  const { updatedAt: _updatedAt, ...rest } = pricing;
  return rest;
}

// Reads the stored JSON, ignoring a value of the wrong shape (treated as not set).
function parsePricing(value: Prisma.JsonValue, updatedAt: Date): ResellerPricing | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const ok =
    SUBSCRIPTION_CURRENCIES.includes(v.currency as never) &&
    RESELLER_PRICING_PERIODS.includes(v.billingPeriod as never) &&
    Number.isInteger(v.packageRooms) &&
    typeof v.packagePrice === 'string' &&
    typeof v.extraRoomPrice === 'string';
  if (!ok) return null;
  return {
    currency: v.currency as ResellerPricing['currency'],
    billingPeriod: v.billingPeriod as ResellerPricing['billingPeriod'],
    packageRooms: v.packageRooms as number,
    packagePrice: v.packagePrice as string,
    extraRoomPrice: v.extraRoomPrice as string,
    updatedAt: updatedAt.toISOString(),
  };
}
