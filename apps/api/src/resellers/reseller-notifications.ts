// In-app notifications for resellers and the Super Admins (owner request 2026-12-07). CloudMyHotel has no email service, so
// notices are stored and shown in the reseller app and on the console's Reseller Dashboard. Written inside the caller's
// transaction, so a notice exists only when the change it reports was saved.
import type { ResellerNotificationView } from '@hms/shared';
import type { ResellerNotification } from '../generated/prisma/client.js';
import type { Tx } from './reseller-ledger.js';

export interface Notice {
  title: string;
  body: string;
  link?: string;
}

export async function notifyReseller(tx: Tx, resellerId: string, notice: Notice): Promise<void> {
  await tx.resellerNotification.create({ data: { recipient: 'RESELLER', resellerId, title: notice.title.slice(0, 160), body: notice.body.slice(0, 500), link: notice.link ?? null } });
}

export async function notifySuperAdmins(tx: Tx, notice: Notice, resellerId: string | null = null): Promise<void> {
  await tx.resellerNotification.create({ data: { recipient: 'SUPER_ADMIN', resellerId, title: notice.title.slice(0, 160), body: notice.body.slice(0, 500), link: notice.link ?? null } });
}

export function notificationView(row: ResellerNotification): ResellerNotificationView {
  return { id: row.id, title: row.title, body: row.body, link: row.link, read: row.readAt !== null, createdAt: row.createdAt.toISOString() };
}
