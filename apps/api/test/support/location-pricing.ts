// Test setup for per-location subscription pricing (owner request 2026-12-11): a price in force today and the billing
// settings. Price rows are global and unique per currency, plan, and effective date, and test runs share the test
// database, so today's row is written directly (an upsert) instead of through the API, which refuses a second row.
import type { PrismaClient } from '../../src/generated/prisma/client.js';

export const TODAY = () => new Date().toISOString().slice(0, 10);

export async function useLocationPricing(
  prisma: Pick<PrismaClient, 'subscriptionPrice' | 'platformSetting'>,
  options: { price?: string; renewal?: string; taxMode?: 'NONE' | 'CGST_SGST' | 'IGST'; taxPercent?: string } = {},
): Promise<void> {
  const effectiveFrom = new Date(`${TODAY()}T00:00:00.000Z`);
  const pricePerLocation = options.price ?? '12000.00';
  const renewalPricePerLocation = options.renewal ?? '10000.00';
  await prisma.subscriptionPrice.upsert({
    where: { currency_plan_effectiveFrom: { currency: 'INR', plan: 'YEARLY', effectiveFrom } },
    create: { currency: 'INR', plan: 'YEARLY', effectiveFrom, pricePerLocation, renewalPricePerLocation },
    update: { pricePerLocation, renewalPricePerLocation },
  });
  const value = { currency: 'INR', defaultPlan: 'YEARLY', taxMode: options.taxMode ?? 'NONE', taxPercent: options.taxMode && options.taxMode !== 'NONE' ? (options.taxPercent ?? '18.00') : '0.00' };
  await prisma.platformSetting.upsert({ where: { key: 'subscription_billing' }, create: { key: 'subscription_billing', value }, update: { value } });
}
