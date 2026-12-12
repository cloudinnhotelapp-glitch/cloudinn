// Reseller statistics read from the database (owner request 2026-12-11), for the Super Admin's dashboard (all resellers)
// and the reseller's own dashboard (resellerId given: only that reseller's data). Amounts stay per currency.
import { subscriptionToday, type MoneyByCurrency, type SubscriptionCurrency } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { toDbDate } from '../subscriptions/subscription-access.service.js';
import { money, type Tx } from './reseller-ledger.js';

type Db = Pick<Tx, '$queryRaw' | 'resellerCommission' | 'resellerPackagePurchase'>;

// Locations of referred businesses: paid = covered today by an Active subscription of the location (or by an older
// business-wide one); pending = not paid, with a Pending location subscription waiting for payment.
export async function locationStats(db: Db, resellerId: string | null, now: Date = new Date()): Promise<{ total: number; paid: number; pending: number }> {
  const today = toDbDate(subscriptionToday(now));
  const [row] = await db.$queryRaw<{ total: number; paid: number; pending: number }[]>`
    WITH placed AS (
      SELECT l."id",
        EXISTS (
          SELECT 1 FROM "business_subscriptions" s
          WHERE s."businessId" = l."businessId" AND (s."locationId" = l."id" OR s."locationId" IS NULL)
            AND s."status" = 'ACTIVE' AND s."startDate" <= ${today} AND s."endDate" >= ${today}
        ) AS paid,
        EXISTS (SELECT 1 FROM "business_subscriptions" s WHERE s."locationId" = l."id" AND s."status" = 'PENDING') AS pending
      FROM "locations" l
      JOIN "reseller_referrals" r ON r."businessId" = l."businessId"
      JOIN "businesses" b ON b."id" = l."businessId" AND b."archivedAt" IS NULL
      WHERE (${resellerId}::uuid IS NULL OR r."resellerId" = ${resellerId}::uuid)
    )
    SELECT count(*)::int AS total, count(*) FILTER (WHERE paid)::int AS paid, count(*) FILTER (WHERE NOT paid AND pending)::int AS pending FROM placed`;
  return row ?? { total: 0, paid: 0, pending: 0 };
}

// Package units over active purchases: bought, used, and still usable (not past the last day).
export async function packageStats(db: Db, resellerId: string | null, now: Date = new Date()): Promise<{ purchased: number; allocated: number; remaining: number }> {
  const today = toDbDate(subscriptionToday(now));
  const rows = await db.resellerPackagePurchase.findMany({ where: { status: 'ACTIVE', ...(resellerId ? { resellerId } : {}) }, select: { units: true, allocatedUnits: true, expiresOn: true } });
  return {
    purchased: rows.reduce((sum, row) => sum + row.units, 0),
    allocated: rows.reduce((sum, row) => sum + row.allocatedUnits, 0),
    remaining: rows.filter((row) => row.expiresOn >= today).reduce((sum, row) => sum + row.units - row.allocatedUnits, 0),
  };
}

// Commission totals per currency and status (cancelled and reversed ones are not counted).
export async function commissionStats(db: Db, resellerId: string | null): Promise<{ currency: SubscriptionCurrency; total: string; pending: string; approved: string; paid: string }[]> {
  const rows = await db.resellerCommission.groupBy({ by: ['currency', 'status'], where: { status: { in: ['PENDING', 'APPROVED', 'PAID'] }, ...(resellerId ? { resellerId } : {}) }, _sum: { amount: true } });
  const currencies = [...new Set(rows.map((row) => row.currency))].sort();
  return currencies.map((currency) => {
    const of = (status: string) => rows.find((row) => row.currency === currency && row.status === status)?._sum.amount ?? new Prisma.Decimal(0);
    return { currency, total: money(of('PENDING').add(of('APPROVED')).add(of('PAID'))), pending: money(of('PENDING')), approved: money(of('APPROVED')), paid: money(of('PAID')) };
  });
}

// Revenue from referred businesses: subscription payments not refunded (package-unit payments left out, the package sale
// is counted instead) plus active package sales, per currency.
export async function revenueStats(db: Db): Promise<MoneyByCurrency[]> {
  const rows = await db.$queryRaw<{ currency: SubscriptionCurrency; amount: Prisma.Decimal }[]>`
    SELECT currency, sum(amount) AS amount FROM (
      SELECT p."currency"::text AS currency, p."amount" FROM "subscription_payments" p
      JOIN "reseller_referrals" r ON r."businessId" = p."businessId"
      WHERE p."refundedAt" IS NULL AND p."packagePurchaseId" IS NULL
      UNION ALL
      SELECT pp."currency"::text, pp."price" FROM "reseller_package_purchases" pp WHERE pp."status" = 'ACTIVE'
    ) x GROUP BY currency ORDER BY currency`;
  return rows.map((row) => ({ currency: row.currency, amount: money(new Prisma.Decimal(row.amount)) }));
}
