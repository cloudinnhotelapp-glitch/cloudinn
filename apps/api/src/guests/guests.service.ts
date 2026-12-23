// Guest profiles for one business: list with search and filters, view, create, and edit. Every query is limited to the
// business from the server-side session, so a guest ID of another business is simply "not found".
// Rules: the email address and the ID document (type + number) are unique within a business; the ID type and number are
// given together or not at all; restricted notes are read and written only by roles with "guests.notes.view".
// Delete (owner request 2026-12-21) archives a guest: it leaves the guest list, the pickers, and the offers, while bookings
// and bills keep it; a guest with an open booking is refused, and a deleted guest's email and ID can be used again. Audit entries record which fields changed,
// never the personal values themselves. Consent to WhatsApp offers is off unless staff record the guest's agreement; its
// time is kept, and withdrawing it clears the time (owner decision 2026-11-11).
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { DeletionCheck, DeletionResult, GuestDetail, GuestListItem, GuestOtherId, GuestSummary, Paginated } from '@hms/shared';
import type { Guest, Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { ARCHIVED_NOTE, OPEN_RESERVATION_STATUSES, assertNotBlocked, countOf, decide, nonZero } from '../common/database/archive.js';
import { pageArgs, toPage } from '../common/http/pagination.js';
import type { AuditActor } from '../common/tenancy/property-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AADHAAR_MESSAGE, aadhaarDigits, type CreateGuestDto, type ListGuestsQueryDto, type UpdateGuestDto } from './dto/guest.dto.js';

// Who is asking: the business and active location from the session, and whether they may see restricted notes.
export interface GuestAccess {
  businessId: string;
  locationId: string;
  canSeeNotes: boolean;
}

// Counts loaded with every guest (deleted ID files are not counted).
const WITH_COUNTS = { _count: { select: { reservations: { where: { deletedAt: null } }, documents: { where: { deletedAt: null } } } } } as const;

// A guest row with its counts.
export type GuestWithCounts = Guest & { _count: { reservations: number; documents: number } };

// Editable fields, in the order they are reported in audit entries.
const FIELDS = [
  'fullName',
  'email',
  'phone',
  'addressLine',
  'city',
  'state',
  'country',
  'postalCode',
  'nationality',
  'dateOfBirth',
  'idDocumentType',
  'idDocumentNumber',
  'otherIds',
  'gstin',
  'companyName',
  'companyAddress',
  'notes',
  'whatsappOffersConsent',
] as const;

// Service holding the guest rules for business users.
@Injectable()
export class GuestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // Returns one page of the business's guests, newest first (or by name), optionally searched and filtered.
  async list(access: GuestAccess, query: ListGuestsQueryDto): Promise<Paginated<GuestListItem>> {
    const search = query.search?.trim();
    const where: Prisma.GuestWhereInput = {
      businessId: access.businessId,
      archivedAt: null,
      ...(query.idDocumentType ? { idDocumentType: query.idDocumentType } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search } },
              { idDocumentNumber: { contains: search.toUpperCase() } },
              // A GRC number finds its guest (owner request 2026-12-22).
              // Scoped to the business, so PostgreSQL searches only its cards (index businessId, grcNumber); without it the
              // search read every business's cards (found in the 2026-12-23 load test).
              { registrationCards: { some: { businessId: access.businessId, grcNumber: { contains: search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.GuestOrderByWithRelationInput[] =
      query.sort === 'name' ? [{ fullName: 'asc' }, { createdAt: 'desc' }] : [{ createdAt: 'desc' }, { fullName: 'asc' }];
    const [rows, total] = await this.prisma.$transaction([
      // Counts are fetched for this page only (below): Prisma's _count here made PostgreSQL count the bookings and
      // documents of every guest first (found in the 2026-12-23 load test).
      this.prisma.guest.findMany({ where, orderBy, ...pageArgs(query) }),
      this.prisma.guest.count({ where }),
    ]);
    const ids = rows.map((row) => row.id);
    const [paid, grcs, counts] = await Promise.all([this.paidByGuest(access.businessId, ids), this.latestGrcByGuest(access.businessId, ids), this.countsByGuest(access.businessId, ids)]);
    return toPage(
      rows.map((row) => {
        const _count = counts.get(row.id) ?? { reservations: 0, documents: 0 };
        return { ...toSummary({ ...row, _count }), documentCount: _count.documents, totalPaid: paid.get(row.id) ?? [], latestGrcNumber: grcs.get(row.id) ?? null };
      }),
      total,
      query,
    );
  }

  // Bookings and ID documents (not deleted) of each listed guest, counted with the guestId indexes.
  private async countsByGuest(businessId: string, guestIds: string[]): Promise<Map<string, GuestWithCounts['_count']>> {
    const counts = new Map<string, GuestWithCounts['_count']>();
    if (guestIds.length === 0) return counts;
    const where = { businessId, guestId: { in: guestIds }, deletedAt: null };
    const [bookings, documents] = await Promise.all([
      this.prisma.reservation.groupBy({ by: ['guestId'], where, _count: { _all: true } }),
      this.prisma.guestDocument.groupBy({ by: ['guestId'], where, _count: { _all: true } }),
    ]);
    const entry = (guestId: string) => counts.get(guestId) ?? counts.set(guestId, { reservations: 0, documents: 0 }).get(guestId)!;
    for (const row of bookings) entry(row.guestId).reservations = row._count._all;
    for (const row of documents) entry(row.guestId).documents = row._count._all;
    return counts;
  }

  // Each guest's latest GRC number, at any location of the business (owner request 2026-12-22 "add grcno").
  private async latestGrcByGuest(businessId: string, guestIds: string[]): Promise<Map<string, string>> {
    if (guestIds.length === 0) return new Map();
    const cards = await this.prisma.guestRegistrationCard.findMany({
      where: { businessId, guestId: { in: guestIds } },
      orderBy: [{ guestId: 'asc' }, { issuedAt: 'desc' }],
      distinct: ['guestId'],
      select: { guestId: true, grcNumber: true },
    });
    return new Map(cards.map((card) => [card.guestId, card.grcNumber]));
  }

  // What each guest paid for their bookings, at every location of the business: payments less reversals and refunds
  // (owner request 2026-12-21 "add guest table total paid column"). Deleted bookings are left out, like in the count.
  private async paidByGuest(businessId: string, guestIds: string[]): Promise<Map<string, GuestListItem['totalPaid']>> {
    if (guestIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<{ guestId: string; currencyCode: string; amount: string }[]>`
      SELECT r."guestId", p."currencyCode", SUM(CASE WHEN p."entryType" = 'PAYMENT' THEN p."amount" ELSE -p."amount" END)::text AS amount
      FROM "payments" p JOIN "reservations" r ON r."id" = p."reservationId"
      WHERE r."businessId" = ${businessId}::uuid AND r."deletedAt" IS NULL AND r."guestId" = ANY(${guestIds}::uuid[])
      GROUP BY r."guestId", p."currencyCode" ORDER BY p."currencyCode"`;
    const paid = new Map<string, GuestListItem['totalPaid']>();
    for (const row of rows) paid.set(row.guestId, [...(paid.get(row.guestId) ?? []), { currencyCode: row.currencyCode, amount: row.amount }]);
    return paid;
  }

  // Returns one guest of the business, or 404.
  async get(access: GuestAccess, id: string): Promise<GuestDetail> {
    return toDetail(await this.findOrThrow(access, id), access.canSeeNotes);
  }

  // Creates a guest after checking the ID pair, duplicates, and the notes permission.
  async create(access: GuestAccess, dto: CreateGuestDto, actor: AuditActor): Promise<GuestDetail> {
    const guest = await this.prisma.$transaction((tx) => this.createWithin(tx, access, dto, actor));
    return toDetail(guest, access.canSeeNotes);
  }

  // Creates a guest inside the caller's transaction (used by "new guest" in the reservation form, so the guest and the
  // reservation are saved together or not at all). Same rules and audit entry as create().
  async createWithin(tx: Prisma.TransactionClient, access: GuestAccess, dto: CreateGuestDto, actor: AuditActor): Promise<GuestWithCounts> {
    assertNotesAllowed(access, dto);
    const values = toData(dto);
    assertIdPair(values.idDocumentType ?? null, values.idDocumentNumber ?? null);
    await assertNoDuplicate(tx, access.businessId, values.email ?? null, values.idDocumentType ?? null, values.idDocumentNumber ?? null);
    const consentAt = values.whatsappOffersConsent ? { whatsappOffersConsentAt: new Date() } : {};
    const created = await tx.guest.create({ data: { ...values, ...consentAt, fullName: dto.fullName, businessId: access.businessId }, include: WITH_COUNTS });
    await this.audit.record(
      {
        ...actor,
        businessId: access.businessId,
        locationId: access.locationId,
        action: 'guest.created',
        entityType: 'Guest',
        entityId: created.id,
        metadata: { providedFields: FIELDS.filter((key) => created[key] !== null && created[key] !== false && !(Array.isArray(created[key]) && created[key].length === 0)) },
      },
      tx,
    );
    return created;
  }

  // Edits a guest; only the fields sent change. Reports which fields changed in the audit log (not their values).
  async update(access: GuestAccess, id: string, dto: UpdateGuestDto, actor: AuditActor): Promise<GuestDetail> {
    if (dto.fullName === null) throw new BadRequestException(['fullName must not be empty']);
    assertNotesAllowed(access, dto);
    const existing = await this.findOrThrow(access, id);
    if (existing.archivedAt) throw new ConflictException('This guest was deleted and can no longer be changed.');
    const values = toData(dto);
    const next = { ...existing, ...values };
    assertIdPair(next.idDocumentType, next.idDocumentNumber);
    // An edit may change only the type or only the number, so the Aadhaar rule is checked on the combined values.
    if (next.idDocumentType === 'AADHAAR' && next.idDocumentNumber !== null) {
      const digits = aadhaarDigits(next.idDocumentNumber);
      if (!/^\d{12}$/.test(digits)) throw new BadRequestException([AADHAAR_MESSAGE]);
      if (digits !== next.idDocumentNumber) next.idDocumentNumber = values.idDocumentNumber = digits;
    }
    const changed = FIELDS.filter((key) => key in values && !sameValue(existing[key], values[key]));
    if (changed.length === 0) return toDetail(existing, access.canSeeNotes);

    const guest = await this.prisma.$transaction(async (tx) => {
      const emailChanged = changed.includes('email');
      const idChanged = changed.includes('idDocumentType') || changed.includes('idDocumentNumber');
      if (emailChanged || idChanged) {
        await assertNoDuplicate(
          tx,
          access.businessId,
          emailChanged ? next.email : null,
          idChanged ? next.idDocumentType : null,
          idChanged ? next.idDocumentNumber : null,
          id,
        );
      }
      const consentAt = changed.includes('whatsappOffersConsent') ? { whatsappOffersConsentAt: values.whatsappOffersConsent ? new Date() : null } : {};
      const updated = await tx.guest.update({ where: { id }, data: { ...values, ...consentAt }, include: WITH_COUNTS });
      await this.audit.record(
        {
          ...actor,
          businessId: access.businessId,
          locationId: access.locationId,
          action: 'guest.updated',
          entityType: 'Guest',
          entityId: id,
          metadata: { changedFields: changed },
        },
        tx,
      );
      return updated;
    });
    return toDetail(guest, access.canSeeNotes);
  }

  // Says what deleting the guest does, or why it is not possible.
  async deletionCheck(access: GuestAccess, id: string, tx: Prisma.TransactionClient = this.prisma): Promise<DeletionCheck> {
    const guest = await tx.guest.findFirst({ where: { id, businessId: access.businessId, archivedAt: null }, include: WITH_COUNTS });
    if (!guest) throw new NotFoundException('Guest not found.');
    const open = await tx.reservation.count({ where: { guestId: id, businessId: access.businessId, deletedAt: null, status: { in: [...OPEN_RESERVATION_STATUSES] } } });
    const linked = nonZero([
      { label: 'Bookings', count: guest._count.reservations },
      { label: 'ID documents', count: guest._count.documents },
    ]);
    return decide(
      open > 0 ? [`${guest.fullName} has ${countOf(open, 'open booking')}. Check out or cancel ${open === 1 ? 'it' : 'them'} first.`] : [],
      { action: 'ARCHIVE', summary: `The guest leaves the guest list; past bookings and bills keep the name. ${ARCHIVED_NOTE}`, blockers: [], linked },
      linked,
      'This guest cannot be deleted now.',
    );
  }

  // Deletes a guest from the lists (archives it).
  async remove(access: GuestAccess, id: string, actor: AuditActor): Promise<DeletionResult> {
    await this.prisma.$transaction(async (tx) => {
      // A booking being made for this guest is finished first, so it is counted.
      await tx.$queryRaw`SELECT 1 FROM "guests" WHERE "id" = ${id}::uuid AND "businessId" = ${access.businessId}::uuid FOR UPDATE`;
      assertNotBlocked(await this.deletionCheck(access, id, tx));
      await tx.guest.update({ where: { id }, data: { archivedAt: new Date() } });
      await this.audit.record({ ...actor, businessId: access.businessId, locationId: access.locationId, action: 'guest.deleted', entityType: 'Guest', entityId: id }, tx);
    });
    return { outcome: 'ARCHIVED', message: 'Guest deleted. Past bookings and bills keep the name.' };
  }

  // Loads a guest of the caller's business with its counts, or answers 404 (also for other businesses' guests).
  private async findOrThrow(access: GuestAccess, id: string): Promise<GuestWithCounts> {
    const guest = await this.prisma.guest.findFirst({ where: { id, businessId: access.businessId }, include: WITH_COUNTS });
    if (!guest) throw new NotFoundException('Guest not found.');
    return guest;
  }
}

// Refuses notes in a request from a role that may not read restricted notes.
function assertNotesAllowed(access: GuestAccess, dto: CreateGuestDto | UpdateGuestDto): void {
  if (dto.notes !== undefined && !access.canSeeNotes) {
    throw new ForbiddenException('You do not have permission to add or change restricted guest notes.');
  }
}

// An ID number needs its ID type; the ID type alone is enough (owner request 2026-12-01: the guest form asks for the ID
// type only, no ID number).
function assertIdPair(type: string | null, number: string | null): void {
  if (type === null && number !== null) {
    throw new BadRequestException(['Choose the ID type for the ID number.']);
  }
}

// Refuses an email or ID document already used by another guest of the same business (the guest's name is given so
// staff can find the existing profile instead of creating a second one).
async function assertNoDuplicate(
  tx: Prisma.TransactionClient,
  businessId: string,
  email: string | null,
  idType: Guest['idDocumentType'],
  idNumber: string | null,
  excludeId?: string,
): Promise<void> {
  const notSelf = excludeId ? { NOT: { id: excludeId } } : {};
  if (email) {
    const match = await tx.guest.findFirst({ where: { businessId, archivedAt: null, email: { equals: email, mode: 'insensitive' }, ...notSelf }, select: { fullName: true } });
    if (match) throw new ConflictException(`A guest with this email address already exists: ${match.fullName}.`);
  }
  if (idType && idNumber) {
    const match = await tx.guest.findFirst({ where: { businessId, archivedAt: null, idDocumentType: idType, idDocumentNumber: idNumber, ...notSelf }, select: { fullName: true } });
    if (match) throw new ConflictException(`A guest with this ID document already exists: ${match.fullName}.`);
  }
}

// Converts validated request fields into database values (only the fields that were sent).
// The guest columns a request can set (the extra IDs as a JSON list).
type GuestData = Partial<Omit<Pick<Guest, (typeof FIELDS)[number]>, 'otherIds'> & { otherIds: GuestOtherId[] & Prisma.InputJsonArray }>;

function toData(dto: CreateGuestDto | UpdateGuestDto): GuestData {
  const data: Record<string, unknown> = {};
  for (const key of FIELDS) {
    const value = dto[key];
    if (value === undefined) continue;
    if (key === 'otherIds') {
      data[key] = otherIdsOf(value as GuestOtherId[] | null);
      continue;
    }
    data[key] = key === 'dateOfBirth' && typeof value === 'string' ? new Date(`${value}T00:00:00Z`) : value;
  }
  return data as GuestData;
}

// The extra IDs to store: an empty list for none, each Aadhaar number checked as 12 digits, no ID listed twice.
function otherIdsOf(list: GuestOtherId[] | null): GuestOtherId[] {
  const ids = (list ?? []).map((id) => ({ type: id.type, number: id.type === 'AADHAAR' ? aadhaarDigits(id.number) : id.number }));
  if (ids.some((id) => id.type === 'AADHAAR' && !/^\d{12}$/.test(id.number))) throw new BadRequestException([AADHAAR_MESSAGE]);
  if (new Set(ids.map((id) => `${id.type}:${id.number}`)).size !== ids.length) throw new BadRequestException(['The same extra ID is listed twice.']);
  return ids;
}

// The stored extra IDs as a list.
function storedOtherIds(value: unknown): GuestOtherId[] {
  return Array.isArray(value) ? (value as GuestOtherId[]) : [];
}

// True when a stored value equals a new value (dates compared by day, lists by content).
function sameValue(current: unknown, next: unknown): boolean {
  if (Array.isArray(current) || Array.isArray(next)) return JSON.stringify(current ?? []) === JSON.stringify(next ?? []);
  if (current instanceof Date || next instanceof Date) {
    const day = (value: unknown) => (value instanceof Date ? value.toISOString().slice(0, 10) : value);
    return day(current) === day(next);
  }
  return (current ?? null) === (next ?? null);
}

// Shows only the last 4 characters of an ID number, for lists.
export function maskIdNumber(value: string | null): string | null {
  if (!value) return null;
  const compact = value.replace(/[^A-Z0-9]/gi, '');
  return `•••• ${compact.slice(-4)}`;
}

// Converts a guest row into the list response.
function toSummary(guest: GuestWithCounts): GuestSummary {
  return {
    id: guest.id,
    fullName: guest.fullName,
    email: guest.email,
    phone: guest.phone,
    city: guest.city,
    country: guest.country,
    nationality: guest.nationality,
    idDocumentType: guest.idDocumentType,
    idDocumentNumberMasked: maskIdNumber(guest.idDocumentNumber),
    reservationCount: guest._count.reservations,
    whatsappOffersConsent: guest.whatsappOffersConsent,
    createdAt: guest.createdAt.toISOString(),
  };
}

// Converts a guest row into the detail response; notes are left out for roles that may not read them.
function toDetail(guest: GuestWithCounts, canSeeNotes: boolean): GuestDetail {
  const { idDocumentNumberMasked: _masked, ...summary } = toSummary(guest);
  return {
    ...summary,
    addressLine: guest.addressLine,
    state: guest.state,
    postalCode: guest.postalCode,
    dateOfBirth: guest.dateOfBirth ? guest.dateOfBirth.toISOString().slice(0, 10) : null,
    idDocumentNumber: guest.idDocumentNumber,
    gstin: guest.gstin,
    companyName: guest.companyName,
    companyAddress: guest.companyAddress,
    otherIds: storedOtherIds(guest.otherIds),
    notesVisible: canSeeNotes,
    notes: canSeeNotes ? guest.notes : null,
    documentCount: guest._count.documents,
    whatsappOffersConsentAt: guest.whatsappOffersConsentAt ? guest.whatsappOffersConsentAt.toISOString() : null,
    updatedAt: guest.updatedAt.toISOString(),
  };
}
