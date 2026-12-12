// Reseller dashboards and in-app notifications (owner request 2026-12-07): the reseller's own counts and wallets, and the
// console's Reseller Dashboard. Amounts stay per currency.
import { Injectable } from '@nestjs/common';
import { SALES_LEAD_NOTIFICATION_LINK, type ConsoleNotificationTopic, type ResellerDashboard, type ResellerNotificationFeed, type ResellerNotificationView, type SubscriptionCurrency, type SuperAdminResellerDashboard } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { money, walletView } from './reseller-ledger.js';
import { notificationView } from './reseller-notifications.js';
import { commissionStats, locationStats, packageStats, revenueStats } from './reseller-stats.js';

const RECENT = 8;

// The Super Admins' notifications of a topic: sales leads link to the Leads page; the reseller ones are all the others.
function consoleTopic(topic?: ConsoleNotificationTopic): Prisma.ResellerNotificationWhereInput {
  const leads = { link: { startsWith: SALES_LEAD_NOTIFICATION_LINK } };
  if (topic === 'leads') return { recipient: 'SUPER_ADMIN', ...leads };
  if (topic === 'reseller') return { recipient: 'SUPER_ADMIN', OR: [{ link: null }, { NOT: leads }] };
  return { recipient: 'SUPER_ADMIN' };
}

@Injectable()
export class ResellerOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async resellerDashboard(resellerId: string): Promise<ResellerDashboard> {
    const [byStatus, wallets, notifications, unread] = await Promise.all([
      this.prisma.resellerApplication.groupBy({ by: ['status'], where: { resellerId }, _count: { _all: true } }),
      this.prisma.resellerWallet.findMany({ where: { resellerId }, orderBy: { currency: 'asc' } }),
      this.prisma.resellerNotification.findMany({ where: { recipient: 'RESELLER', resellerId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: RECENT }),
      this.prisma.resellerNotification.count({ where: { recipient: 'RESELLER', resellerId, readAt: null } }),
    ]);
    const count = (status: string) => byStatus.find((row) => row.status === status)?._count._all ?? 0;
    return {
      referrals: { total: byStatus.reduce((sum, row) => sum + row._count._all, 0), pending: count('PENDING_REVIEW'), approved: count('APPROVED'), rejected: count('REJECTED') },
      wallets: wallets.map(walletView),
      notifications: notifications.map(notificationView),
      unread,
    };
  }

  async consoleDashboard(): Promise<SuperAdminResellerDashboard> {
    const [byType, referredBusinesses, locations, revenue, commissions, packages, pendingLocationRequests] = await Promise.all([
      this.prisma.reseller.groupBy({ by: ['type'], where: { deletedAt: null }, _count: { _all: true } }),
      this.prisma.resellerReferral.count({ where: { business: { archivedAt: null } } }),
      locationStats(this.prisma, null),
      revenueStats(this.prisma),
      commissionStats(this.prisma, null),
      packageStats(this.prisma, null),
      this.prisma.resellerLocationRequest.count({ where: { status: 'PENDING_REVIEW' } }),
    ]);
    const typeCount = (type: string) => byType.find((row) => row.type === type)?._count._all ?? 0;
    const [resellers, activeResellers, coupons, activeCoupons, applications, pendingCommissions, withdrawals, wallets, commissionTotals, notifications, unread] = await Promise.all([
      this.prisma.reseller.count({ where: { deletedAt: null } }),
      this.prisma.reseller.count({ where: { status: 'ACTIVE', deletedAt: null } }),
      this.prisma.resellerCoupon.count(),
      this.prisma.resellerCoupon.count({ where: { status: 'ACTIVE' } }),
      this.prisma.resellerApplication.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.resellerCommission.count({ where: { status: 'PENDING' } }),
      this.prisma.resellerWithdrawal.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.resellerWallet.groupBy({ by: ['currency'], _sum: { available: true, reserved: true, totalWithdrawn: true } }),
      this.prisma.resellerCommission.groupBy({ by: ['currency', 'status'], where: { status: { in: ['PENDING', 'APPROVED'] } }, _sum: { amount: true } }),
      this.prisma.resellerNotification.findMany({ where: consoleTopic('reseller'), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: RECENT }),
      this.prisma.resellerNotification.count({ where: { ...consoleTopic('reseller'), readAt: null } }),
    ]);
    const appCount = (status: string) => applications.find((row) => row.status === status)?._count._all ?? 0;
    const wdCount = (status: string) => withdrawals.find((row) => row.status === status)?._count._all ?? 0;
    const currencies = [...new Set<SubscriptionCurrency>([...wallets.map((w) => w.currency), ...commissionTotals.map((c) => c.currency)])].sort();
    const sum = (currency: SubscriptionCurrency, status: 'PENDING' | 'APPROVED') => commissionTotals.find((row) => row.currency === currency && row.status === status)?._sum.amount ?? new Prisma.Decimal(0);
    return {
      resellers: { total: resellers, active: activeResellers },
      coupons: { total: coupons, active: activeCoupons },
      applications: { pending: appCount('PENDING_REVIEW'), approved: appCount('APPROVED'), rejected: appCount('REJECTED') },
      commissions: { pending: pendingCommissions },
      withdrawals: { requested: wdCount('REQUESTED'), approved: wdCount('APPROVED') },
      totals: currencies.map((currency) => {
        const wallet = wallets.find((w) => w.currency === currency);
        return { currency, pendingCommission: money(sum(currency, 'PENDING')), creditedCommission: money(sum(currency, 'APPROVED')), available: money(wallet?._sum.available), reserved: money(wallet?._sum.reserved), withdrawn: money(wallet?._sum.totalWithdrawn) };
      }),
      stats: {
        resellers: { total: resellers, single: typeCount('SINGLE'), bulk: typeCount('BULK'), active: activeResellers },
        referredBusinesses,
        locations,
        revenue,
        commissions,
        packages,
        pendingLocationRequests,
      },
      notifications: notifications.map(notificationView),
      unread,
    };
  }

  async resellerNotifications(resellerId: string): Promise<ResellerNotificationView[]> {
    const rows = await this.prisma.resellerNotification.findMany({ where: { recipient: 'RESELLER', resellerId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50 });
    return rows.map(notificationView);
  }

  async markResellerRead(resellerId: string): Promise<void> {
    await this.prisma.resellerNotification.updateMany({ where: { recipient: 'RESELLER', resellerId, readAt: null }, data: { readAt: new Date() } });
  }

  // The Super Admins' latest notifications and unread count, for the bell in the console header (owner request
  // 2026-12-07 "notification display on header").
  // One topic (owner request 2026-12-09: a header button per topic), or all when none is given.
  async consoleNotifications(topic?: ConsoleNotificationTopic): Promise<ResellerNotificationFeed> {
    const where = consoleTopic(topic);
    const [rows, unread] = await Promise.all([
      this.prisma.resellerNotification.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 15 }),
      this.prisma.resellerNotification.count({ where: { ...where, readAt: null } }),
    ]);
    return { items: rows.map(notificationView), unread };
  }

  async markConsoleRead(topic?: ConsoleNotificationTopic): Promise<void> {
    await this.prisma.resellerNotification.updateMany({ where: { ...consoleTopic(topic), readAt: null }, data: { readAt: new Date() } });
  }
}
