// The Archived lists (owner request 2026-11-27): records removed with Delete, newest first, for "Delete permanently".
// The Super Admin's list holds archived businesses, locations, business users, floors, room types, and rooms; a record
// inside an archived business or location is not listed on its own (it goes with its business or location). A hotel's
// list holds its archived employees and deleted reservations of the active location, and its deleted advertisements,
// each only for users who may delete that kind of record.
import { Injectable } from '@nestjs/common';
import { ARCHIVED_KINDS, MANAGED_ACCOUNT_ROLES, type ArchivedItem, type ArchivedKind, type ArchivedList } from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

// At most this many items are returned (newest first).
const LIMIT = 500;

// Filters of a list request.
export interface ArchivedFilters {
  kind?: ArchivedKind;
  search?: string;
  /** Super Admin only: one business's (or one location's) archived records, for the Archived status filter of a list. */
  businessId?: string;
  locationId?: string;
}

// The hotel's view: its business and active location, and which kinds the user may see.
export interface BusinessArchiveScope {
  businessId: string;
  locationId: string;
  kinds: readonly ArchivedKind[];
}

// Live (not archived) location of a live business.
const LIVE_LOCATION = { archivedAt: null, business: { archivedAt: null } } as const;

// Case-insensitive "contains" on a column, or nothing when there is no search.
function contains(search: string | undefined): Prisma.StringFilter | undefined {
  return search ? { contains: search, mode: 'insensitive' } : undefined;
}

// Readable role names for the details line.
const ROLE_NAMES: Record<string, string> = { ADMIN: 'Admin', MANAGER: 'Manager', RECEPTIONIST: 'Receptionist', STAFF: 'Staff' };

@Injectable()
export class ArchivedListService {
  constructor(private readonly prisma: PrismaService) {}

  // The Super Admin's Archived list.
  async platform(filters: ArchivedFilters): Promise<ArchivedList> {
    const want = (kind: ArchivedKind) => !filters.kind || filters.kind === kind;
    const q = contains(filters.search);
    const archived = { not: null } as const;
    const inBusiness = filters.businessId ? { businessId: filters.businessId } : {};
    const inLocation = { ...inBusiness, ...(filters.locationId ? { locationId: filters.locationId } : {}) };
    const items: ArchivedItem[] = [];
    if (want('BUSINESS') && !filters.locationId) {
      const rows = await this.prisma.business.findMany({ where: { archivedAt: archived, name: q, ...(filters.businessId ? { id: filters.businessId } : {}) }, orderBy: { archivedAt: 'desc' }, take: LIMIT, include: { _count: { select: { locations: true, users: true } } } });
      for (const row of rows) {
        items.push(item('BUSINESS', row.id, row.name, [`${row._count.locations} location${row._count.locations === 1 ? '' : 's'}`, `${row._count.users} user${row._count.users === 1 ? '' : 's'}`], null, null, row.archivedAt!));
      }
    }
    if (want('LOCATION')) {
      const rows = await this.prisma.location.findMany({ where: { archivedAt: archived, business: { archivedAt: null }, name: q, ...inBusiness, ...(filters.locationId ? { id: filters.locationId } : {}) }, orderBy: { archivedAt: 'desc' }, take: LIMIT, include: { business: { select: { name: true } } } });
      for (const row of rows) items.push(item('LOCATION', row.id, row.name, [row.code], row.business.name, null, row.archivedAt!));
    }
    if (want('BUSINESS_USER')) {
      const where: Prisma.BusinessUserWhereInput = {
        archivedAt: archived,
        business: { archivedAt: null },
        ...inBusiness,
        ...(filters.locationId ? { locationAssignments: { some: { locationId: filters.locationId } } } : {}),
        ...(q ? { OR: [{ name: q }, { email: q }, { username: q }] } : {}),
      };
      const rows = await this.prisma.businessUser.findMany({ where, orderBy: { archivedAt: 'desc' }, take: LIMIT, include: { business: { select: { name: true } } } });
      for (const row of rows) items.push(item('BUSINESS_USER', row.id, row.name, [row.email ?? row.username ?? '', ROLE_NAMES[row.role] ?? row.role], row.business.name, null, row.archivedAt!));
    }
    const place = { include: { location: { select: { name: true, business: { select: { name: true } } } } } } as const;
    if (want('FLOOR')) {
      const rows = await this.prisma.floor.findMany({ where: { archivedAt: archived, location: LIVE_LOCATION, name: q, ...inLocation }, orderBy: { archivedAt: 'desc' }, take: LIMIT, ...place });
      for (const row of rows) items.push(item('FLOOR', row.id, row.name, [], row.location.business.name, row.location.name, row.archivedAt!));
    }
    if (want('ROOM_TYPE')) {
      const rows = await this.prisma.roomType.findMany({ where: { archivedAt: archived, location: LIVE_LOCATION, name: q, ...inLocation }, orderBy: { archivedAt: 'desc' }, take: LIMIT, ...place });
      for (const row of rows) items.push(item('ROOM_TYPE', row.id, row.name, [], row.location.business.name, row.location.name, row.archivedAt!));
    }
    if (want('ROOM')) {
      const rows = await this.prisma.room.findMany({
        where: { archivedAt: archived, location: LIVE_LOCATION, roomNumber: q, ...inLocation },
        orderBy: { archivedAt: 'desc' },
        take: LIMIT,
        include: { ...place.include, roomType: { select: { name: true } }, floor: { select: { name: true } } },
      });
      for (const row of rows) items.push(item('ROOM', row.id, `Room ${row.roomNumber}`, [row.roomType.name, ...(row.floor ? [row.floor.name] : [])], row.location.business.name, row.location.name, row.archivedAt!));
    }
    return newestFirst(items);
  }

  // A hotel's Archived list.
  async business(scope: BusinessArchiveScope, filters: ArchivedFilters): Promise<ArchivedList> {
    const want = (kind: ArchivedKind) => scope.kinds.includes(kind) && (!filters.kind || filters.kind === kind);
    const q = contains(filters.search);
    const archived = { not: null } as const;
    const items: ArchivedItem[] = [];
    if (want('EMPLOYEE')) {
      const rows = await this.prisma.businessUser.findMany({
        where: {
          archivedAt: archived,
          businessId: scope.businessId,
          role: { in: [...MANAGED_ACCOUNT_ROLES] },
          locationAssignments: { some: { locationId: scope.locationId } },
          ...(q ? { OR: [{ name: q }, { employeeCode: q }, { email: q }, { username: q }] } : {}),
        },
        orderBy: { archivedAt: 'desc' },
        take: LIMIT,
      });
      for (const row of rows) items.push(item('EMPLOYEE', row.id, row.name, [ROLE_NAMES[row.role] ?? row.role, row.employeeCode ?? ''], null, null, row.archivedAt!));
    }
    if (want('ADVERTISEMENT')) {
      const rows = await this.prisma.advertisement.findMany({ where: { deletedAt: archived, businessId: scope.businessId, title: q }, orderBy: { deletedAt: 'desc' }, take: LIMIT });
      for (const row of rows) items.push(item('ADVERTISEMENT', row.id, row.title, [row.originalFileName], null, null, row.deletedAt!));
    }
    if (want('RESERVATION')) {
      const rows = await this.prisma.reservation.findMany({
        where: {
          deletedAt: archived,
          businessId: scope.businessId,
          locationId: scope.locationId,
          ...(q ? { OR: [{ reservationNumber: q }, { guest: { fullName: q } }] } : {}),
        },
        orderBy: { deletedAt: 'desc' },
        take: LIMIT,
        include: { guest: { select: { fullName: true } } },
      });
      for (const row of rows) {
        items.push(item('RESERVATION', row.id, row.reservationNumber, [row.guest.fullName, `${day(row.checkInDate)} – ${day(row.checkOutDate)}`, row.deletionReason ? `Reason: ${row.deletionReason}` : ''], null, null, row.deletedAt!));
      }
    }
    if (want('PAYOUT')) {
      const rows = await this.prisma.payout.findMany({
        where: { archivedAt: archived, businessId: scope.businessId, locationId: scope.locationId, ...(q ? { OR: [{ name: q }, { description: q }, { payee: { name: q } }, { expenseType: { name: q } }] } : {}) },
        orderBy: { archivedAt: 'desc' },
        take: LIMIT,
        include: { expenseType: { select: { name: true } }, payee: { select: { name: true } } },
      });
      for (const row of rows) {
        items.push(item('PAYOUT', row.id, `${row.name} (${row.total.toFixed(2)})`, [day(row.payoutDate), row.expenseType.name, `Paid to ${row.payee.name}`], null, null, row.archivedAt!));
      }
    }
    if (want('GUEST')) {
      const rows = await this.prisma.guest.findMany({
        where: { archivedAt: archived, businessId: scope.businessId, ...(q ? { OR: [{ fullName: q }, { phone: q }, { email: q }] } : {}) },
        orderBy: { archivedAt: 'desc' },
        take: LIMIT,
        include: { _count: { select: { reservations: true } } },
      });
      for (const row of rows) {
        items.push(item('GUEST', row.id, row.fullName, [row.phone ?? '', row.email ?? '', `${row._count.reservations} booking${row._count.reservations === 1 ? '' : 's'}`], null, null, row.archivedAt!));
      }
    }
    return newestFirst(items);
  }
}

// Builds one list row (empty details are left out).
function item(kind: ArchivedKind, id: string, name: string, details: string[], businessName: string | null, locationName: string | null, archivedAt: Date): ArchivedItem {
  return { kind, id, name, details: details.filter(Boolean), businessName, locationName, archivedAt: archivedAt.toISOString() };
}

// Sorts all kinds together, newest first, and keeps the first LIMIT items.
function newestFirst(items: ArchivedItem[]): ArchivedList {
  items.sort((a, b) => b.archivedAt.localeCompare(a.archivedAt) || ARCHIVED_KINDS.indexOf(a.kind) - ARCHIVED_KINDS.indexOf(b.kind));
  return { items: items.slice(0, LIMIT), truncated: items.length > LIMIT };
}

// A date column as YYYY-MM-DD.
function day(value: Date): string {
  return value.toISOString().slice(0, 10);
}
