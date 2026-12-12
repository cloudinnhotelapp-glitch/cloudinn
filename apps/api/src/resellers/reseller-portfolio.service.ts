// The reseller's own portfolio (owner request 2026-12-11): their type, coupons, referred businesses and locations (paid or
// waiting for payment), commissions by status, and package balance. Every query is limited to the signed-in reseller.
import { Injectable } from '@nestjs/common';
import { subscriptionToday, type ResellerOwnSummary, type ResellerReferredBusiness } from '@hms/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { dateOnly } from '../subscriptions/subscription-access.service.js';
import { money, walletView } from './reseller-ledger.js';
import { commissionStats, locationStats, packageStats } from './reseller-stats.js';

@Injectable()
export class ResellerPortfolioService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(resellerId: string): Promise<ResellerOwnSummary> {
    const [reseller, coupons, businesses, locations, commissions, packages, wallets, open] = await Promise.all([
      this.prisma.reseller.findUniqueOrThrow({ where: { id: resellerId }, select: { type: true } }),
      this.prisma.resellerCoupon.findMany({ where: { resellerId }, orderBy: { createdAt: 'desc' }, select: { code: true, status: true, expiryDate: true, commissionType: true, commissionValue: true } }),
      this.prisma.resellerReferral.count({ where: { resellerId, business: { archivedAt: null } } }),
      locationStats(this.prisma, resellerId),
      commissionStats(this.prisma, resellerId),
      packageStats(this.prisma, resellerId),
      this.prisma.resellerWallet.findMany({ where: { resellerId }, orderBy: { currency: 'asc' } }),
      this.prisma.resellerApplication.count({ where: { resellerId, status: { not: 'REJECTED' } } }),
    ]);
    return {
      type: reseller.type,
      coupons: coupons.map((c) => ({ code: c.code, status: c.status, expiryDate: c.expiryDate ? dateOnly(c.expiryDate) : null, commissionType: c.commissionType, commissionValue: money(c.commissionValue) })),
      businesses,
      locations,
      commissions: commissions.map(({ currency, pending, approved, paid }) => ({ currency, pending, approved, paid })),
      packages,
      wallets: wallets.map(walletView),
      canAddBusiness: reseller.type === 'BULK' || open === 0,
    };
  }

  // Each referred business with its locations, each location's subscription standing and the commissions it earned.
  async businesses(resellerId: string): Promise<ResellerReferredBusiness[]> {
    const today = subscriptionToday();
    const referrals = await this.prisma.resellerReferral.findMany({
      where: { resellerId, business: { archivedAt: null } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
        coupon: { select: { code: true } },
        business: {
          select: {
            id: true,
            name: true,
            locations: { orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true, subscriptions: { select: { status: true, startDate: true, endDate: true }, orderBy: { endDate: 'desc' } } } },
            subscriptions: { where: { locationId: null }, select: { status: true, startDate: true, endDate: true } },
            resellerLocationRequests: { where: { status: 'PENDING_REVIEW' }, select: { id: true } },
          },
        },
        commissions: { orderBy: { createdAt: 'desc' }, select: { id: true, amount: true, currency: true, status: true, renewal: true, createdAt: true, locationId: true } },
      },
    });
    return referrals.map((referral) => {
      const wide = referral.business.subscriptions.some((s) => s.status === 'ACTIVE' && dateOnly(s.startDate) <= today && dateOnly(s.endDate) >= today);
      const commissionView = (c: (typeof referral.commissions)[number]) => ({ id: c.id, amount: money(c.amount), currency: c.currency, status: c.status, renewal: c.renewal, createdAt: c.createdAt.toISOString() });
      return {
        referralId: referral.id,
        business: { id: referral.business.id, name: referral.business.name },
        couponCode: referral.coupon.code,
        linkedAt: referral.createdAt.toISOString(),
        locations: referral.business.locations.map((location) => {
          const paid = location.subscriptions.find((s) => s.status === 'ACTIVE' && dateOnly(s.startDate) <= today && dateOnly(s.endDate) >= today);
          const pending = location.subscriptions.find((s) => s.status === 'PENDING');
          const status: ResellerReferredBusiness['locations'][number]['status'] = paid || wide ? 'PAID' : pending ? 'PENDING' : location.subscriptions.length > 0 ? 'EXPIRED' : 'NONE';
          return { id: location.id, name: location.name, status, endDate: paid ? dateOnly(paid.endDate) : null, commissions: referral.commissions.filter((c) => c.locationId === location.id).map(commissionView) };
        }),
        businessCommissions: referral.commissions.filter((c) => c.locationId === null).map(commissionView),
        pendingLocationRequest: referral.business.resellerLocationRequests.length > 0,
      };
    });
  }
}
