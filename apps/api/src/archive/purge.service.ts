// "Delete permanently" for the Archived list (owner request 2026-11-27). Delete archives a record first; from the Archived
// list, this service removes an archived record, and what belongs only to it, from the database in one transaction.
//
// Purges run with the transaction-local setting hms.purge = 'on' (migration 20261127140000_purge_archived_records),
// which lets the append-only tables (audit entries, payments, payment allocations, stock movements) lose rows of the
// purged records; at any other time those rows still cannot be changed or deleted. Audit entries of a purged location
// or user are kept, only their link is cleared; a purged business takes its whole audit history with it. One new audit
// entry records every purge. Stored files (guest ID documents, attendance photos, advertisement images) are removed
// after the transaction commits.
//
// What a purge refuses: records whose removal would take other people's history with them. A room that appears in
// bookings, a floor or room type that rooms still use, and a user whose name is on the hotel's bookings, bills, or
// payments stay archived; deleting the whole location or business permanently removes them all.
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ARCHIVED_KIND_LABELS, MANAGED_ACCOUNT_ROLES, type ArchivedKind, type DeletionCheck, type DeletionResult, type LinkedRecordCount } from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditLogService, type AuditEntry } from '../audit-logs/audit-log.service.js';
import { assertNotBlocked, countOf, decide, nonZero } from '../common/database/archive.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { PrismaService } from '../prisma/prisma.service.js';

// An open transaction.
type Tx = Prisma.TransactionClient;

// Who may purge what: the Super Admin (businesses, locations, business users, floors, room types, rooms) or a hotel Admin
// (employees, advertisements, and deleted reservations of their own business and active location).
export type PurgeScope = { kind: 'platform' } | { kind: 'business'; businessId: string; locationId: string };

// Who purges (for the audit entry).
export type PurgeActor = Pick<AuditEntry, 'actorType' | 'superAdminId' | 'businessUserId' | 'ipAddress' | 'userAgent'>;

// The archived record a purge is about.
interface Target {
  kind: ArchivedKind;
  id: string;
  name: string;
  businessId: string;
  locationId: string | null;
}

// Kinds each scope may purge.
const PLATFORM_KINDS: readonly ArchivedKind[] = ['BUSINESS', 'LOCATION', 'BUSINESS_USER', 'FLOOR', 'ROOM_TYPE', 'ROOM'];
const BUSINESS_KINDS: readonly ArchivedKind[] = ['EMPLOYEE', 'ADVERTISEMENT', 'RESERVATION', 'PAYOUT', 'GUEST'];

// Large businesses take a while to remove; the default 5-second transaction limit is far too short.
const PURGE_TRANSACTION = { timeout: 120_000, maxWait: 10_000 } as const;

// Live (not archived) location of a live business.
const LIVE_LOCATION = { archivedAt: null, business: { archivedAt: null } } as const;

// Sentence closing every purge explanation.
const CANNOT_UNDO = 'This cannot be undone.';

@Injectable()
export class PurgeService {
  private readonly logger = new Logger(PurgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // Says what "Delete permanently" would remove, or why it cannot.
  async check(scope: PurgeScope, kind: ArchivedKind, id: string): Promise<DeletionCheck> {
    const target = await this.findTarget(this.prisma, scope, kind, id);
    return this.inspect(this.prisma, target);
  }

  // Removes the archived record from the database; 409 when it is blocked, 404 when it is not in the Archived list.
  async purge(scope: PurgeScope, kind: ArchivedKind, id: string, actor: PurgeActor): Promise<DeletionResult> {
    const { target, files } = await this.prisma.$transaction(async (tx) => {
      const found = await this.findTarget(tx, scope, kind, id);
      const check = await this.inspect(tx, found);
      assertNotBlocked(check);
      await tx.$queryRaw`SELECT set_config('hms.purge', 'on', true)`;
      const removedFiles = await this.remove(tx, found);
      await this.audit.record(
        {
          ...actor,
          action: `${kind.toLowerCase()}.purged`,
          // A purged business has no rows left to link to; its entry keeps the ID and name in the entity fields.
          businessId: kind === 'BUSINESS' ? null : found.businessId,
          locationId: kind === 'LOCATION' || kind === 'BUSINESS' ? null : found.locationId,
          entityType: ARCHIVED_KIND_LABELS[kind].replace(/ /g, ''),
          entityId: found.id,
          metadata: { name: found.name, removed: Object.fromEntries(check.linked.map((item) => [item.label, item.count])) },
        },
        tx,
      );
      return { target: found, files: removedFiles };
    }, PURGE_TRANSACTION);
    await this.removeFiles(files);
    return { outcome: 'DELETED', message: `${ARCHIVED_KIND_LABELS[kind]} ${target.name} was deleted permanently.` };
  }

  // Removes an ended 1-Day Demo business with everything in it (owner request 2026-12-11). Only a business marked as a demo
  // whose demo ended before the given time is touched; any other business is left alone. Returns false when nothing was
  // removed.
  async removeEndedDemo(businessId: string, endedBefore: Date): Promise<boolean> {
    const files = await this.prisma.$transaction(async (tx) => {
      const business = await tx.business.findFirst({ where: { id: businessId, demoExpiresAt: { not: null, lte: endedBefore } }, select: { id: true } });
      if (!business) return null;
      await tx.$queryRaw`SELECT set_config('hms.purge', 'on', true)`;
      return this.removeBusiness(tx, business.id);
    }, PURGE_TRANSACTION);
    if (!files) return false;
    await this.removeFiles(files);
    return true;
  }

  // ───────────── Finding the archived record ─────────────

  // Loads an archived record the scope may purge, or throws 404.
  private async findTarget(db: Tx | PrismaService, scope: PurgeScope, kind: ArchivedKind, id: string): Promise<Target> {
    const allowed = scope.kind === 'platform' ? PLATFORM_KINDS : BUSINESS_KINDS;
    const target = allowed.includes(kind) ? await this.loadTarget(db, scope, kind, id) : null;
    if (!target) throw new NotFoundException(`${ARCHIVED_KIND_LABELS[kind]} not found in the Archived list.`);
    return target;
  }

  // Reads the record, only when it is archived and inside the scope (items of an archived business or location are
  // purged together with it, so they are not found on their own).
  private async loadTarget(db: Tx | PrismaService, scope: PurgeScope, kind: ArchivedKind, id: string): Promise<Target | null> {
    const archived = { not: null } as const;
    switch (kind) {
      case 'BUSINESS': {
        const row = await db.business.findFirst({ where: { id, archivedAt: archived } });
        return row && { kind, id, name: row.name, businessId: row.id, locationId: null };
      }
      case 'LOCATION': {
        const row = await db.location.findFirst({ where: { id, archivedAt: archived, business: { archivedAt: null } } });
        return row && { kind, id, name: row.name, businessId: row.businessId, locationId: row.id };
      }
      case 'BUSINESS_USER':
      case 'EMPLOYEE': {
        const where: Prisma.BusinessUserWhereInput =
          scope.kind === 'platform'
            ? { id, archivedAt: archived, business: { archivedAt: null } }
            : { id, archivedAt: archived, businessId: scope.businessId, role: { in: [...MANAGED_ACCOUNT_ROLES] }, locationAssignments: { some: { locationId: scope.locationId } } };
        const row = await db.businessUser.findFirst({ where });
        return row && { kind, id, name: row.name, businessId: row.businessId, locationId: null };
      }
      case 'FLOOR': {
        const row = await db.floor.findFirst({ where: { id, archivedAt: archived, location: LIVE_LOCATION } });
        return row && { kind, id, name: row.name, businessId: row.businessId, locationId: row.locationId };
      }
      case 'ROOM_TYPE': {
        const row = await db.roomType.findFirst({ where: { id, archivedAt: archived, location: LIVE_LOCATION } });
        return row && { kind, id, name: row.name, businessId: row.businessId, locationId: row.locationId };
      }
      case 'ROOM': {
        const row = await db.room.findFirst({ where: { id, archivedAt: archived, location: LIVE_LOCATION } });
        return row && { kind, id, name: row.roomNumber, businessId: row.businessId, locationId: row.locationId };
      }
      case 'ADVERTISEMENT': {
        if (scope.kind !== 'business') return null;
        const row = await db.advertisement.findFirst({ where: { id, deletedAt: archived, businessId: scope.businessId } });
        return row && { kind, id, name: row.title, businessId: row.businessId, locationId: null };
      }
      case 'RESERVATION': {
        if (scope.kind !== 'business') return null;
        const row = await db.reservation.findFirst({ where: { id, deletedAt: archived, businessId: scope.businessId, locationId: scope.locationId } });
        return row && { kind, id, name: row.reservationNumber, businessId: row.businessId, locationId: row.locationId };
      }
      case 'PAYOUT': {
        if (scope.kind !== 'business') return null;
        const row = await db.payout.findFirst({ where: { id, archivedAt: archived, businessId: scope.businessId, locationId: scope.locationId } });
        return row && { kind, id, name: `${row.name} (${row.total.toFixed(2)})`, businessId: row.businessId, locationId: row.locationId };
      }
      case 'GUEST': {
        if (scope.kind !== 'business') return null;
        const row = await db.guest.findFirst({ where: { id, archivedAt: archived, businessId: scope.businessId } });
        return row && { kind, id, name: row.fullName, businessId: row.businessId, locationId: null };
      }
    }
  }

  // ───────────── What would be removed ─────────────

  // Counts what goes with the record and lists the reasons it must stay, if any.
  private async inspect(db: Tx | PrismaService, target: Target): Promise<DeletionCheck> {
    // Sequential reads: inside a transaction they share one connection.
    switch (target.kind) {
      case 'BUSINESS': {
        const b = { businessId: target.id };
        // A business referred by a reseller keeps its referral and commission history (owner request 2026-12-07).
        const referred = (await db.resellerReferral.count({ where: b })) > 0;
        // A business in the Business Referral program (referred, or referring) keeps that history too (owner request 2026-12-12).
        const inReferrals = (await db.businessReferral.count({ where: { OR: [{ referrerBusinessId: target.id }, { referredBusinessId: target.id }] } })) > 0;
        if (inReferrals && !referred) {
          return decide(
            ['This business is part of the referral program (it referred, or was referred by, another business). Its referral and cashback history must be kept, so it cannot be deleted permanently.'],
            { action: 'DELETE', summary: '', blockers: [], linked: [] },
            [],
            'This business cannot be deleted permanently.',
          );
        }
        if (referred) {
          return decide(
            ['This business was referred by a reseller. Its referral and commission history must be kept, so it cannot be deleted permanently.'],
            { action: 'DELETE', summary: '', blockers: [], linked: [] },
            [],
            'This business cannot be deleted permanently.',
          );
        }
        return allowed(
          'The business and everything in it will be deleted permanently: its locations, rooms, guests and their ID documents, reservations, bills, payments, staff records, advertisements, its subscription and payment history, and its audit history.',
          [
            { label: 'Locations', count: await db.location.count({ where: b }) },
            { label: 'Rooms', count: await db.room.count({ where: b }) },
            { label: 'Guests', count: await db.guest.count({ where: b }) },
            { label: 'Reservations', count: await db.reservation.count({ where: b }) },
            { label: 'Bills', count: await db.bill.count({ where: b }) },
            { label: 'Payments', count: await db.payment.count({ where: b }) },
            { label: 'Business users', count: await db.businessUser.count({ where: b }) },
            { label: 'Audit entries', count: await db.auditLog.count({ where: b }) },
          ],
        );
      }
      case 'LOCATION': {
        const l = { locationId: target.id };
        // A location's own subscriptions and payments are business records (owner request 2026-12-11), kept like the
        // business's subscription history; such a location is deleted only with its business.
        if ((await db.businessSubscription.count({ where: l })) > 0) {
          return decide(
            ['This location has its own subscription and payment history, which must be kept, so it cannot be deleted permanently on its own.'],
            { action: 'DELETE', summary: '', blockers: [], linked: [] },
            [],
            'This location cannot be deleted permanently.',
          );
        }
        return allowed(
          "The location and everything in it will be deleted permanently: its floors, room types, rooms, reservations, stays, bills, payments, conference halls, inventory, and attendance. Guests stay with the business. The business's audit entries are kept.",
          [
            { label: 'Rooms', count: await db.room.count({ where: l }) },
            { label: 'Reservations', count: await db.reservation.count({ where: l }) },
            { label: 'Bills', count: await db.bill.count({ where: l }) },
            { label: 'Payments', count: await db.payment.count({ where: l }) },
            { label: 'Conference halls', count: await db.conferenceHall.count({ where: l }) },
            { label: 'Inventory items', count: await db.inventoryItem.count({ where: l }) },
            { label: 'Attendance records', count: await db.attendanceRecord.count({ where: l }) },
          ],
        );
      }
      case 'BUSINESS_USER':
      case 'EMPLOYEE':
        return this.inspectUser(db, target);
      case 'FLOOR':
      case 'ROOM_TYPE': {
        const field = target.kind === 'FLOOR' ? { floorId: target.id } : { roomTypeId: target.id };
        const rooms = await db.room.count({ where: { locationId: target.locationId!, ...field } });
        const what = target.kind === 'FLOOR' ? 'floor' : 'room type';
        return decide(
          rooms > 0 ? [`${countOf(rooms, 'archived room')} still ${rooms === 1 ? 'uses' : 'use'} this ${what}. Delete ${rooms === 1 ? 'that room' : 'those rooms'} permanently first.`] : [],
          { action: 'DELETE', summary: `The ${what} will be deleted permanently. ${CANNOT_UNDO}`, blockers: [], linked: [] },
          [],
          `This ${what} cannot be deleted permanently yet.`,
        );
      }
      case 'ROOM': {
        const bookings = await db.reservationRoom.count({ where: { locationId: target.locationId!, roomId: target.id } });
        const shifts = await db.stayRoomShift.count({ where: { locationId: target.locationId!, OR: [{ fromRoomId: target.id }, { toRoomId: target.id }] } });
        const tasks = await db.housekeepingTask.count({ where: { locationId: target.locationId!, roomId: target.id } });
        const blockers: string[] = [];
        if (bookings + shifts > 0) {
          blockers.push(
            `The room is part of ${countOf(bookings + shifts, 'booking or room move', 'bookings or room moves')} in the hotel's history, so it stays archived. Deleting the whole location permanently removes it with that history.`,
          );
        }
        return decide(blockers, { action: 'DELETE', summary: `The room and its housekeeping history will be deleted permanently. ${CANNOT_UNDO}`, blockers: [], linked: [] }, nonZero([{ label: 'Housekeeping tasks', count: tasks }]), 'This room cannot be deleted permanently.');
      }
      case 'ADVERTISEMENT':
        return allowed('The advertisement, its image, and its WhatsApp sending history will be deleted permanently.', [
          { label: 'WhatsApp sends', count: await db.adWhatsAppSend.count({ where: { advertisementId: target.id } }) },
        ]);
      case 'RESERVATION': {
        const rooms = await db.reservationRoom.findMany({ where: { reservationId: target.id }, select: { id: true } });
        const stays = await db.stay.findMany({ where: { reservationRoomId: { in: rooms.map((row) => row.id) } }, select: { id: true } });
        const stayIds = stays.map((row) => row.id);
        return allowed('The reservation will be deleted permanently with its stays, bills, charges, payments, and the stock it used. The guest stays in the guest list.', [
          { label: 'Rooms booked', count: rooms.length },
          { label: 'Stays', count: stayIds.length },
          { label: 'Bills', count: await db.bill.count({ where: { stayId: { in: stayIds } } }) },
          { label: 'Payments', count: await db.payment.count({ where: { reservationId: target.id } }) },
        ]);
      }
      case 'PAYOUT':
        return allowed('The payout will be deleted permanently and leaves the payout totals.', []);
      case 'GUEST': {
        // A guest named on bookings, registration cards, or feedback stays: that history must keep its guest.
        const g = { guestId: target.id };
        const bookings = await db.reservation.count({ where: g });
        const other = (await db.guestRegistrationCard.count({ where: g })) + (await db.guestFeedback.count({ where: g })) + (await db.guestReward.count({ where: g }));
        const blockers =
          bookings > 0
            ? [`This guest has ${countOf(bookings, 'booking')}. Bookings, bills, and payments must keep their guest.`]
            : other > 0
              ? ['This guest has registration cards, feedback, or rewards that must be kept.']
              : [];
        const linked = nonZero([
          { label: 'ID documents', count: await db.guestDocument.count({ where: g }) },
          { label: 'Offers sent', count: await db.guestOfferSend.count({ where: g }) },
        ]);
        return decide(blockers, { action: 'DELETE', summary: `The guest will be deleted permanently with their ID documents. ${CANNOT_UNDO}`, blockers: [], linked }, linked, 'This guest cannot be deleted permanently.');
      }
    }
  }

  // A user can go only when no booking, bill, payment, or other person's record names them as the one who recorded it.
  private async inspectUser(db: Tx | PrismaService, target: Target): Promise<DeletionCheck> {
    const u = target.id;
    const others = { userId: { not: u } };
    const named: LinkedRecordCount[] = [
      { label: 'reservations created', count: await db.reservation.count({ where: { createdByUserId: u } }) },
      { label: 'check-ins', count: await db.stay.count({ where: { checkedInByUserId: u } }) },
      { label: 'payments recorded', count: await db.payment.count({ where: { recordedByUserId: u } }) },
      { label: 'payment allocations', count: await db.paymentAllocation.count({ where: { createdByUserId: u } }) },
      { label: 'bill charges', count: await db.charge.count({ where: { createdByUserId: u } }) },
      { label: 'credit notes issued', count: await db.creditNote.count({ where: { createdByUserId: u } }) },
      { label: 'food and service charges', count: await db.stayServiceCharge.count({ where: { createdByUserId: u } }) },
      { label: 'items used by guests', count: await db.stayConsumption.count({ where: { recordedByUserId: u } }) },
      { label: 'extra beds', count: await db.stayExtraBed.count({ where: { addedByUserId: u } }) },
      { label: 'room moves', count: await db.stayRoomShift.count({ where: { shiftedByUserId: u } }) },
      { label: 'registration cards', count: await db.guestRegistrationCard.count({ where: { issuedByUserId: u } }) },
      { label: 'guest ID documents', count: await db.guestDocument.count({ where: { uploadedByUserId: u } }) },
      { label: 'stock movements', count: await db.inventoryMovement.count({ where: { userId: u } }) },
      { label: 'advertisements', count: await db.advertisement.count({ where: { createdByUserId: u } }) },
      { label: 'WhatsApp sends', count: await db.adWhatsAppSend.count({ where: { sentByUserId: u } }) },
      // Guest offers (owner request 2026-12-07).
      { label: 'guest offers added', count: await db.guestOffer.count({ where: { createdByUserId: u } }) },
      { label: 'guest offers sent on WhatsApp', count: await db.guestOfferSend.count({ where: { lastSentByUserId: u } }) },
      { label: 'payouts recorded', count: await db.payout.count({ where: { createdByUserId: u } }) },
      { label: 'enquiries recorded', count: await db.enquiry.count({ where: { createdByUserId: u } }) },
      { label: 'hotel assets recorded', count: await db.hotelAsset.count({ where: { createdByUserId: u } }) },
      { label: "other employees' ID proofs uploaded", count: await db.staffDocument.count({ where: { uploadedByUserId: u, staffUserId: { not: u } } }) },
      { label: 'asset documents uploaded', count: await db.hotelAssetDocument.count({ where: { uploadedByUserId: u } }) },
      { label: 'maintenance issues reported or resolved', count: await db.maintenanceIssue.count({ where: { OR: [{ reportedByUserId: u }, { resolvedByUserId: u }] } }) },
      { label: 'maintenance scheduled or marked done', count: await db.maintenanceSchedule.count({ where: { OR: [{ createdByUserId: u }, { lastDoneByUserId: u }] } }) },
      { label: "other employees' leave days approved", count: await db.staffLeaveDay.count({ where: { approvedByUserId: u, ...others } }) },
      { label: "other employees' salary statements", count: await db.salaryStatement.count({ where: { finalizedByUserId: u, ...others } }) },
      { label: "other employees' salary settings", count: await db.staffSalary.count({ where: { updatedByUserId: u, ...others } }) },
    ].filter((item) => item.count > 0);
    const blockers =
      named.length > 0
        ? [
            `Their name is on records the hotel keeps: ${named.map((item) => `${item.count} ${item.label}`).join(', ')}. The user stays archived; deleting the whole business permanently removes them with those records.`,
          ]
        : [];
    const own = { userId: u };
    return decide(
      blockers,
      {
        action: 'DELETE',
        summary: `The user and their own attendance, leave, salary, and shift records will be deleted permanently. Audit entries about them are kept without the link to the user. ${CANNOT_UNDO}`,
        blockers: [],
        linked: [],
      },
      nonZero([
        { label: 'Attendance records', count: await db.attendanceRecord.count({ where: own }) },
        { label: 'Leave days', count: await db.staffLeaveDay.count({ where: own }) },
        { label: 'Salary statements', count: await db.salaryStatement.count({ where: own }) },
        { label: 'Shift days', count: await db.staffShiftAssignment.count({ where: own }) },
        { label: 'ID proofs', count: await db.staffDocument.count({ where: { staffUserId: u } }) },
      ]),
      'This user cannot be deleted permanently.',
    );
  }

  // ───────────── Removing ─────────────

  // Deletes the record and what belongs only to it; returns the stored files to remove after the commit.
  private async remove(tx: Tx, target: Target): Promise<string[]> {
    switch (target.kind) {
      case 'BUSINESS':
        return this.removeBusiness(tx, target.id);
      case 'LOCATION':
        return this.removeLocations(tx, [target.id]);
      case 'BUSINESS_USER':
      case 'EMPLOYEE':
        return this.removeUser(tx, target.id);
      case 'FLOOR':
        await tx.floor.delete({ where: { id: target.id } });
        return [];
      case 'ROOM_TYPE':
        await tx.roomType.delete({ where: { id: target.id } });
        return [];
      case 'ROOM':
        await tx.housekeepingTask.deleteMany({ where: { locationId: target.locationId!, roomId: target.id } });
        await tx.maintenanceIssue.deleteMany({ where: { locationId: target.locationId!, roomId: target.id } });
        await tx.maintenanceSchedule.deleteMany({ where: { locationId: target.locationId!, roomId: target.id } });
        await tx.room.delete({ where: { id: target.id } });
        return [];
      case 'ADVERTISEMENT': {
        const ad = await tx.advertisement.findUniqueOrThrow({ where: { id: target.id }, select: { imageStorageKey: true } });
        await tx.adWhatsAppRecipient.deleteMany({ where: { send: { advertisementId: target.id } } });
        await tx.adWhatsAppSend.deleteMany({ where: { advertisementId: target.id } });
        await tx.advertisement.delete({ where: { id: target.id } });
        return [ad.imageStorageKey];
      }
      case 'RESERVATION':
        await this.removeReservations(tx, [target.id]);
        return [];
      case 'PAYOUT': {
        const payout = await tx.payout.delete({ where: { id: target.id }, select: { billStorageKey: true } });
        return payout.billStorageKey ? [payout.billStorageKey] : [];
      }
      case 'GUEST': {
        const g = { guestId: target.id };
        const files = await tx.guestDocument.findMany({ where: g, select: { storageKey: true } });
        await tx.adWhatsAppRecipient.deleteMany({ where: g });
        await tx.guestOfferSend.deleteMany({ where: g });
        await tx.guestDocument.deleteMany({ where: g });
        await tx.guest.delete({ where: { id: target.id } });
        return files.map((file) => file.storageKey);
      }
    }
  }

  // Deletes reservations with their rooms, stays, bills, charges, payments, and the stock they used. Housekeeping tasks
  // of their stays stay with the room (only the link to the stay is cleared).
  private async removeReservations(tx: Tx, reservationIds: string[]): Promise<void> {
    const rooms = (await tx.reservationRoom.findMany({ where: { reservationId: { in: reservationIds } }, select: { id: true } })).map((row) => row.id);
    const stays = (await tx.stay.findMany({ where: { reservationRoomId: { in: rooms } }, select: { id: true } })).map((row) => row.id);
    const bills = (await tx.bill.findMany({ where: { stayId: { in: stays } }, select: { id: true } })).map((row) => row.id);
    const payments: Prisma.PaymentWhereInput = { OR: [{ reservationId: { in: reservationIds } }, { billId: { in: bills } }] };
    await tx.paymentAllocation.deleteMany({ where: { OR: [{ billId: { in: bills } }, { payment: payments }] } });
    await deletePayments(tx, payments);
    await deleteCharges(tx, { billId: { in: bills } });
    await tx.stayServiceCharge.deleteMany({ where: { OR: [{ stayId: { in: stays } }, { billId: { in: bills } }] } });
    // Credit notes on the bills (owner request 2026-12-02).
    await tx.creditNote.deleteMany({ where: { billId: { in: bills } } });
    await tx.stayConsumption.deleteMany({ where: { stayId: { in: stays } } });
    await tx.inventoryMovement.deleteMany({ where: { stayId: { in: stays } } });
    await tx.stayExtraBed.deleteMany({ where: { stayId: { in: stays } } });
    await tx.stayRoomShift.deleteMany({ where: { stayId: { in: stays } } });
    await tx.guestRegistrationCard.deleteMany({ where: { stayId: { in: stays } } });
    await tx.housekeepingTask.updateMany({ where: { stayId: { in: stays } }, data: { stayId: null } });
    await tx.bill.deleteMany({ where: { id: { in: bills } } });
    await tx.stay.deleteMany({ where: { id: { in: stays } } });
    await tx.reservationRoom.deleteMany({ where: { id: { in: rooms } } });
    await tx.reservation.deleteMany({ where: { id: { in: reservationIds } } });
  }

  // Deletes locations with everything in them (children first, so no foreign key is left pointing at a deleted row).
  private async removeLocations(tx: Tx, locationIds: string[]): Promise<string[]> {
    const l = { locationId: { in: locationIds } };
    const files = [
      ...(await tx.guestDocument.findMany({ where: l, select: { storageKey: true } })).map((row) => row.storageKey),
      // Hotel assets and their document scans (owner request 2026-11-30).
      ...(await tx.hotelAssetDocument.findMany({ where: l, select: { storageKey: true } })).map((row) => row.storageKey),
      ...(await tx.attendanceRecord.findMany({ where: l, select: { selfieStorageKey: true, checkOutSelfieStorageKey: true } })).flatMap((row) => [row.selfieStorageKey, row.checkOutSelfieStorageKey]),
      // The bills of expenses (owner request 2026-12-21).
      ...(await tx.payout.findMany({ where: l, select: { billStorageKey: true } })).map((row) => row.billStorageKey),
    ];
    await tx.paymentAllocation.deleteMany({ where: l });
    await deletePayments(tx, l);
    await deleteCharges(tx, l);
    await tx.stayServiceCharge.deleteMany({ where: l });
    await tx.creditNote.deleteMany({ where: l });
    await tx.stayConsumption.deleteMany({ where: l });
    await tx.inventoryMovement.deleteMany({ where: l });
    await tx.stayExtraBed.deleteMany({ where: l });
    await tx.stayRoomShift.deleteMany({ where: l });
    await tx.guestRegistrationCard.deleteMany({ where: l });
    await tx.housekeepingTask.deleteMany({ where: l });
    await tx.maintenanceIssue.deleteMany({ where: l });
    await tx.maintenanceSchedule.deleteMany({ where: l });
    await tx.hotelAssetDocument.deleteMany({ where: l });
    await tx.hotelAsset.deleteMany({ where: l });
    // Customer enquiries (owner request 2026-11-30).
    await tx.enquiry.deleteMany({ where: l });
    await tx.bill.deleteMany({ where: l });
    await tx.stay.deleteMany({ where: l });
    await tx.reservationRoom.deleteMany({ where: l });
    await tx.reservation.deleteMany({ where: l });
    await tx.conferenceHallBooking.deleteMany({ where: l });
    await tx.conferenceHall.deleteMany({ where: l });
    await tx.inventoryItem.deleteMany({ where: l });
    await this.unlinkGoogleLocations(tx, { locationId: { in: locationIds } });
    await tx.cleaner.deleteMany({ where: l });
    await tx.attendanceCorrection.deleteMany({ where: l });
    await tx.attendanceRecord.deleteMany({ where: l });
    await tx.salaryStatement.deleteMany({ where: l });
    await tx.guestDocument.deleteMany({ where: l });
    await tx.room.deleteMany({ where: l });
    await tx.floor.deleteMany({ where: l });
    await tx.roomType.deleteMany({ where: l });
    await tx.numberSequence.deleteMany({ where: l });
    await tx.payout.deleteMany({ where: l });
    await tx.expenseType.deleteMany({ where: l });
    await tx.payee.deleteMany({ where: l });
    await tx.paymentAccount.deleteMany({ where: l });
    await tx.userLocationAssignment.deleteMany({ where: l });
    // Sessions working in the location and audit entries about it lose the link (ON DELETE SET NULL).
    await tx.location.deleteMany({ where: { id: { in: locationIds } } });
    return files.filter((key): key is string => Boolean(key));
  }

  // Removes Google Business Profile location links (owner request 2026-12-11): the Google-side mirrors (reviews, photos,
  // performance) go; reply and post history stay with the business, unlinked from the removed location.
  private async unlinkGoogleLocations(tx: Tx, where: { businessId: string } | { locationId: { in: string[] } }): Promise<void> {
    const ids = (await tx.googleBusinessLocation.findMany({ where, select: { id: true } })).map((row) => row.id);
    if (ids.length === 0) return;
    const g = { googleLocationId: { in: ids } };
    const reviews = (await tx.googleBusinessReview.findMany({ where: g, select: { id: true } })).map((row) => row.id);
    await tx.googleBusinessReviewReplyHistory.updateMany({ where: { reviewId: { in: reviews } }, data: { reviewId: null } });
    await tx.googleBusinessPost.updateMany({ where: g, data: { googleLocationId: null } });
    await tx.googleBusinessReview.deleteMany({ where: g });
    await tx.googleBusinessMedia.deleteMany({ where: g });
    await tx.googleBusinessPerformance.deleteMany({ where: g });
    // Sync logs and notifications lose the link (ON DELETE SET NULL).
    await tx.googleBusinessLocation.deleteMany({ where: { id: { in: ids } } });
  }

  // Deletes a business user with their own attendance, leave, salary, and shift records. Links from other records that
  // may be empty (who closed, reviewed, finalized, cancelled, voided...) are cleared; inspectUser has already refused
  // users named on records that must keep their author.
  private async removeUser(tx: Tx, userId: string): Promise<string[]> {
    const own = { userId };
    const files = (await tx.attendanceRecord.findMany({ where: own, select: { selfieStorageKey: true, checkOutSelfieStorageKey: true } })).flatMap((row) => [row.selfieStorageKey, row.checkOutSelfieStorageKey]);
    // Their own ID proofs (owner request 2026-12-19), deleted ones included.
    files.push(...(await tx.staffDocument.findMany({ where: { staffUserId: userId }, select: { storageKey: true } })).map((row) => row.storageKey));
    await tx.staffDocument.deleteMany({ where: { staffUserId: userId } });
    await tx.attendanceRecord.updateMany({ where: { closedByUserId: userId }, data: { closedByUserId: null } });
    await tx.attendanceCorrection.updateMany({ where: { reviewedByUserId: userId }, data: { reviewedByUserId: null } });
    await tx.bill.updateMany({ where: { finalizedByUserId: userId }, data: { finalizedByUserId: null } });
    await tx.housekeepingTask.updateMany({ where: { createdByUserId: userId }, data: { createdByUserId: null } });
    await tx.housekeepingTask.updateMany({ where: { completedByUserId: userId }, data: { completedByUserId: null } });
    await tx.housekeepingTask.updateMany({ where: { assignedStaffId: userId }, data: { assignedStaffId: null } });
    await tx.reservation.updateMany({ where: { cancelledByUserId: userId }, data: { cancelledByUserId: null } });
    await tx.reservation.updateMany({ where: { deletedByUserId: userId }, data: { deletedByUserId: null } });
    await tx.stayServiceCharge.updateMany({ where: { voidedByUserId: userId }, data: { voidedByUserId: null } });
    await tx.stayServiceCharge.updateMany({ where: { updatedByUserId: userId }, data: { updatedByUserId: null } });
    await tx.stay.updateMany({ where: { checkedOutByUserId: userId }, data: { checkedOutByUserId: null } });
    await tx.payout.updateMany({ where: { updatedByUserId: userId }, data: { updatedByUserId: null } });
    await tx.attendanceCorrection.deleteMany({ where: { OR: [own, { record: own }] } });
    await tx.attendanceRecord.deleteMany({ where: own });
    await tx.staffLeaveDay.deleteMany({ where: own });
    await tx.staffSalary.deleteMany({ where: own });
    await tx.salaryStatement.deleteMany({ where: own });
    await tx.staffShiftAssignment.deleteMany({ where: own });
    await tx.userFavourite.deleteMany({ where: own });
    await tx.businessUserSession.deleteMany({ where: own });
    await tx.userLocationAssignment.deleteMany({ where: own });
    // Conference hall bookings and audit entries that name the user lose the link (ON DELETE SET NULL).
    await tx.businessUser.delete({ where: { id: userId } });
    return files.filter((key): key is string => Boolean(key));
  }

  // Deletes a business with everything in it, including its audit history.
  private async removeBusiness(tx: Tx, businessId: string): Promise<string[]> {
    const b = { businessId };
    await tx.auditLog.deleteMany({ where: b });
    const locations = (await tx.location.findMany({ where: b, select: { id: true } })).map((row) => row.id);
    // Its invoices (owner request 2026-12-09; their lines go with them), then its subscription history, payments, and
    // payment receipts (owner request 2026-12-04), before the locations, which location subscriptions point at (2026-12-11).
    await tx.businessInvoice.deleteMany({ where: b });
    const receipts = (await tx.subscriptionPayment.findMany({ where: b, select: { receiptStorageKey: true } })).map((row) => row.receiptStorageKey).filter((key): key is string => Boolean(key));
    await tx.subscriptionPayment.deleteMany({ where: b });
    await tx.businessSubscription.updateMany({ where: b, data: { renewalOfId: null } });
    await tx.businessSubscription.deleteMany({ where: b });
    // Its Google Business Profile connection, mirrors, history, notifications, and sync logs (owner request 2026-12-11).
    await this.unlinkGoogleLocations(tx, b);
    await tx.googleBusinessReviewReplyHistory.deleteMany({ where: b });
    await tx.googleBusinessPost.deleteMany({ where: b });
    await tx.googleBusinessNotification.deleteMany({ where: b });
    await tx.googleBusinessSyncLog.deleteMany({ where: b });
    await tx.googleOAuthState.deleteMany({ where: b });
    await tx.googleBusinessConnection.deleteMany({ where: b });
    // CloudMyHotel ratings by its users (owner request 2026-12-11).
    await tx.appFeedback.deleteMany({ where: b });
    const files = [...receipts, ...(await this.removeLocations(tx, locations))];
    files.push(...(await tx.advertisement.findMany({ where: b, select: { imageStorageKey: true } })).map((row) => row.imageStorageKey));
    // The hotel website and its images (owner request 2026-11-29).
    files.push(...(await tx.websiteFile.findMany({ where: b, select: { storageKey: true } })).map((row) => row.storageKey));
    await tx.websiteFile.deleteMany({ where: b });
    await tx.website.deleteMany({ where: b });
    files.push(...(await tx.guestDocument.findMany({ where: b, select: { storageKey: true } })).map((row) => row.storageKey));
    await tx.adWhatsAppRecipient.deleteMany({ where: b });
    await tx.adWhatsAppSend.deleteMany({ where: b });
    await tx.advertisement.deleteMany({ where: b });
    // Guest offers, their tracking, and their images (owner request 2026-12-07).
    files.push(...(await tx.guestOffer.findMany({ where: b, select: { imageStorageKey: true } })).map((row) => row.imageStorageKey));
    await tx.guestOfferSend.deleteMany({ where: b });
    await tx.guestOffer.deleteMany({ where: b });
    await tx.guestDocument.deleteMany({ where: b });
    await tx.guest.deleteMany({ where: b });
    await tx.staffLeaveDay.deleteMany({ where: b });
    await tx.staffSalary.deleteMany({ where: b });
    await tx.salaryStatement.deleteMany({ where: b });
    await tx.staffShiftAssignment.deleteMany({ where: b });
    await tx.staffShift.deleteMany({ where: b });
    await tx.userFavourite.deleteMany({ where: b });
    await tx.businessUserSession.deleteMany({ where: b });
    await tx.userLocationAssignment.deleteMany({ where: b });
    // Staff ID proofs (owner request 2026-12-19).
    files.push(...(await tx.staffDocument.findMany({ where: b, select: { storageKey: true } })).map((row) => row.storageKey));
    await tx.staffDocument.deleteMany({ where: b });
    await tx.businessUser.deleteMany({ where: b });
    await tx.staffDesignation.deleteMany({ where: b });
    await tx.staffDepartment.deleteMany({ where: b });
    await tx.businessWhatsAppSettings.deleteMany({ where: b });
    await tx.grcSequence.deleteMany({ where: b });
    // Its GRC number configuration and custom running numbers (owner request 2026-12-11).
    await tx.grcCustomSequence.deleteMany({ where: b });
    await tx.grcNumberSetting.deleteMany({ where: b });
    // Its referral code (a business with referrals or cashback is never purged; see inspect). Wallets are empty here.
    await tx.referralWalletTransaction.deleteMany({ where: b });
    await tx.referralWallet.deleteMany({ where: b });
    await tx.businessReferralCode.deleteMany({ where: b });
    await tx.business.delete({ where: { id: businessId } });
    return files;
  }

  // Removes stored files after the commit; a file that cannot be removed is only logged (the record is already gone).
  private async removeFiles(keys: string[]): Promise<void> {
    for (const key of keys) {
      await this.storage.delete(key).catch(() => this.logger.warn('Could not remove a stored file of a permanently deleted record.'));
    }
  }
}

// An allowed purge with the records it takes along.
function allowed(summary: string, linked: LinkedRecordCount[]): DeletionCheck {
  return { action: 'DELETE', summary: `${summary} ${CANNOT_UNDO}`, blockers: [], linked: nonZero(linked) };
}

// Deletes payments; reversal and refund entries point at the payment they reverse or refund, so they go first.
async function deletePayments(tx: Tx, where: Prisma.PaymentWhereInput): Promise<void> {
  await tx.payment.deleteMany({ where: { AND: [where, { OR: [{ reversesPaymentId: { not: null } }, { refundsPaymentId: { not: null } }] }] } });
  await tx.payment.deleteMany({ where });
}

// Deletes bill charges; reversing charges point at the charge they reverse, so they go first.
async function deleteCharges(tx: Tx, where: Prisma.ChargeWhereInput): Promise<void> {
  await tx.charge.deleteMany({ where: { AND: [where, { reversesChargeId: { not: null } }] } });
  await tx.charge.deleteMany({ where });
}

