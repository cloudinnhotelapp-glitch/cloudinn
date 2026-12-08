// Reseller dashboards and in-app notifications (owner request 2026-12-07): the reseller's own counts and wallets, and the
// console's Reseller Dashboard. Amounts stay per currency.
import { Injectable } from '@nestjs/common';
import type { ResellerDashboard, ResellerNotificationFeed, ResellerNotificationView, SubscriptionCurrency, SuperAdminResellerDashboard } from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { money, walletView } from './reseller-ledger.js';
import { notificationView } from './reseller-notifications.js';

const RECENT = 8;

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
      this.prisma.resellerNotification.findMany({ where: { recipient: 'SUPER_ADMIN' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: RECENT }),
      this.prisma.resellerNotification.count({ where: { recipient: 'SUPER_ADMIN', readAt: null } }),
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
  async consoleNotifications(): Promise<ResellerNotificationFeed> {
    const [rows, unread] = await Promise.all([
      this.prisma.resellerNotification.findMany({ where: { recipient: 'SUPER_ADMIN' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 15 }),
      this.prisma.resellerNotification.count({ where: { recipient: 'SUPER_ADMIN', readAt: null } }),
    ]);
    return { items: rows.map(notificationView), unread };
  }

  async markConsoleRead(): Promise<void> {
    await this.prisma.resellerNotification.updateMany({ where: { recipient: 'SUPER_ADMIN', readAt: null }, data: { readAt: new Date() } });
  }
}
