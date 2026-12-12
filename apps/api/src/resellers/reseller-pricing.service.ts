// Package price of referred businesses (owner request 2026-12-07). The Super Admin sets one package, for example up to 12
// rooms for INR 12,000, and a price for each room above it. The referral form shows the total for the business's rooms
// (all locations together) and the reseller's commission on it before the referral can be sent; the same calculation
// (resellerQuote in @hms/shared) runs again on the server, and its result is saved with the referral.
// Bulk packages (owner request 2026-12-10): the price of 5, 10, 20, and 50 units (one unit = one location for a year),
// shown on the public reseller landing page with the contact phone for its Call and WhatsApp buttons.
// Kept in platform_settings under one key; no business data is involved.
import { BadRequestException, Injectable } from '@nestjs/common';
import { RESELLER_BULK_PACKAGE_UNITS, RESELLER_PRICING_PERIODS, SUBSCRIPTION_CURRENCIES, type ResellerBulkPackage, type ResellerPricing } from '@hms/shared';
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
    const bulkPackages = RESELLER_BULK_PACKAGE_UNITS.map((units) => {
      const price = dto.bulkPackages?.find((entry) => entry.units === units)?.price ?? null;
      return { units, price: price === null ? null : Number(price).toFixed(2) };
    });
    if (bulkPackages.some((entry) => entry.price !== null && Number(entry.price) <= 0)) throw new BadRequestException(['A bulk package price must be more than 0, or left empty.']);
    const value = {
      currency: dto.currency,
      billingPeriod: dto.billingPeriod,
      packageRooms: dto.packageRooms,
      packagePrice: Number(dto.packagePrice).toFixed(2),
      extraRoomPrice: Number(dto.extraRoomPrice).toFixed(2),
      bulkPackages,
      contactPhone: dto.contactPhone ?? null,
    };
    return this.prisma.$transaction(async (tx) => {
      const before = await this.get(tx);
      const row = await tx.platformSetting.upsert({ where: { key: RESELLER_PRICING_KEY }, create: { key: RESELLER_PRICING_KEY, value }, update: { value } });
      await this.audit.record(
        {
          ...actor,
          action: 'reseller_pricing.updated',
          entityType: 'ResellerPricing',
          entityId: null,
          metadata: { before: before ? (withoutDate(before) as unknown as Prisma.InputJsonObject) : null, after: value },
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
    bulkPackages: parseBulkPackages(v.bulkPackages),
    contactPhone: typeof v.contactPhone === 'string' && v.contactPhone !== '' ? v.contactPhone : null,
    updatedAt: updatedAt.toISOString(),
  };
}

// One entry per package size, in order; a missing or malformed price (pricing saved before 2026-12-10) is unset.
function parseBulkPackages(value: unknown): ResellerBulkPackage[] {
  const saved = Array.isArray(value) ? (value as unknown[]) : [];
  return RESELLER_BULK_PACKAGE_UNITS.map((units) => {
    const entry = saved.find((item): item is { units: number; price: unknown } => !!item && typeof item === 'object' && (item as { units?: unknown }).units === units);
    return { units, price: entry && typeof entry.price === 'string' ? entry.price : null };
  });
}
