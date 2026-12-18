// Strict online allocation (owner request 2026-12-18: "online tagged room not available for direct check-in until online
// rooms moves to direct in channel manager"). While the business has the Channel Manager feature, rooms in the ONLINE pool
// are sold only by the website and connected channels: the front desk cannot book, check in, or move a guest into them
// until an Admin moves them to Direct. Bookings already holding an online room (from a channel) keep working: they can be
// checked in, edited, and checked out. If the feature is switched off, every room counts as direct again.
import { BUSINESS_FEATURES, businessFeatureOn, type RoomSalesPool } from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';

const CHANNEL_MANAGER = BUSINESS_FEATURES.find((feature) => feature.key === 'channelManager')!;

/** The reason shown for an online room at the front desk. */
export const ONLINE_ROOM_REASON = 'Online room';

// True when the business's online rooms are kept for online channels (the Channel Manager feature is on).
export async function onlineRoomsReserved(db: Pick<Prisma.TransactionClient, 'business'>, businessId: string): Promise<boolean> {
  const business = await db.business.findUnique({ where: { id: businessId }, select: { disabledFeatures: true, enabledFeatures: true } });
  return business ? businessFeatureOn(CHANNEL_MANAGER, business.disabledFeatures, business.enabledFeatures) : false;
}

// The pool a room counts in for the front desk: its own while the feature is on, otherwise direct.
export function effectivePool(pool: RoomSalesPool, reserved: boolean): RoomSalesPool {
  return reserved ? pool : 'DIRECT';
}
