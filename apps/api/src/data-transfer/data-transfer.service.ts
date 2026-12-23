// Data import and export (owner request 2026-11-19 "add export and import data option, and I can import old data"):
// guests of the business and rooms of the active location, as CSV files.
//
// Export: every guest of the business (restricted notes only for roles that may read them) or every room of the active
// location, with the same headers the import reads. A blank template (headers and one example row) helps fill in old
// data by hand.
//
// Import: the file's header row is matched to CloudMyHotel fields by name, also accepting the names older hotel software
// commonly uses ("Mobile", "Guest Name", "Tariff", ...); unknown columns are ignored and reported. Every row is checked
// with the same rules as the add forms. A check run ("dryRun") saves nothing and reports what would happen; the real
// import adds all good rows in one transaction, so it is all or nothing for those rows. Records already in CloudMyHotel
// (and rows repeated in the same file) are skipped, never overwritten, so importing the same file twice adds nothing
// the second time. Rows with mistakes are listed by line number and not saved. Rooms whose floor or room type does not
// exist yet create it. One audit entry records each import and export (counts only, never personal values).
//
// Check-ins and check-outs (export of every stay and of the guests in house, import of past stays as history) are in
// stay-transfer.service.ts; the file reading and shared helpers are in transfer-helpers.ts.
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DATA_IMPORT_KINDS,
  DATA_TRANSFER_TITLES,
  GUEST_COLUMNS,
  GUEST_DOCUMENT_TYPE_LABELS,
  NUMERIC_FIELDS,
  headerKey,
  type DataColumn,
  type DataExportFormat,
  type DataExportTable,
  type DataImportResult,
  type DataTransferKind,
} from '@hms/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { LIVE_ROOM } from '../common/database/archive.js';
import { isUniqueViolation } from '../common/database/prisma-errors.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { ImportedGuestDto } from '../guests/dto/guest.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toCsv } from './csv.js';
import { toXlsx } from './xlsx.js';
import { InHouseTransferService } from './in-house-transfer.service.js';
import { ReservationTransferService } from './reservation-transfer.service.js';
import { StayTransferService } from './stay-transfer.service.js';
import {
  ID_TYPE_WORDS,
  duplicateReason,
  emptyResult,
  guestKeys,
  labelToIdType,
  money,
  normaliseDate,
  readSheet,
  readable,
  summary,
  today,
  visibleColumns,
  wholeNumber,
  type CsvFile,
  type ImportFile,
  type Sheet,
  type TransferAccess,
  fitAadhaar,
} from './transfer-helpers.js';

export type { CsvFile, ImportFile, TransferAccess } from './transfer-helpers.js';

// An export file ready to send.
export interface ExportFile {
  fileName: string;
  contentType: string;
  content: Buffer;
}

// Media type of Excel workbooks.
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// True for the kinds that can be imported (and have a template).
const importable = (kind: DataTransferKind) => (DATA_IMPORT_KINDS as readonly string[]).includes(kind);

// Room states, with the words an old file may use for them.
const ROOM_STATUS_WORDS: Record<string, 'ACTIVE' | 'OUT_OF_SERVICE' | 'INACTIVE'> = {
  active: 'ACTIVE',
  available: 'ACTIVE',
  open: 'ACTIVE',
  yes: 'ACTIVE',
  outofservice: 'OUT_OF_SERVICE',
  outoforder: 'OUT_OF_SERVICE',
  maintenance: 'OUT_OF_SERVICE',
  blocked: 'OUT_OF_SERVICE',
  inactive: 'INACTIVE',
  closed: 'INACTIVE',
  disabled: 'INACTIVE',
  no: 'INACTIVE',
};

// Room state labels written by the export.
const ROOM_STATUS_LABELS = {
  ACTIVE: 'Active',
  OUT_OF_SERVICE: 'Maintenance',
  INACTIVE: 'Inactive',
} as const;

// Service for CSV import and export.
@Injectable()
export class DataTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly stays: StayTransferService,
    private readonly reservations: ReservationTransferService,
    private readonly inHouse: InHouseTransferService,
  ) {}

  // Builds the template of one kind: the headers and one example row (notes left out for roles that may not write them).
  template(kind: DataTransferKind, access: TransferAccess): CsvFile {
    if (!importable(kind)) throw new BadRequestException(['This list can only be exported.']);
    const columns = visibleColumns(kind, access);
    return {
      fileName: `cloudmyhotel-${kind}-template.csv`,
      content: toCsv(
        columns.map((c) => c.header),
        [columns.map((c) => c.example)],
      ),
    };
  }

  // Exports every guest of the business or every room of the active location, and records the export.
  async export(kind: DataTransferKind, access: TransferAccess, actor: AuditActor, format: DataExportFormat = 'csv'): Promise<ExportFile> {
    const table = await this.table(kind, access, actor, format);
    const name = `cloudmyhotel-${kind}-${today()}`;
    if (format === 'xlsx') {
      const numeric = new Set(table.numericColumns);
      return { fileName: `${name}.xlsx`, contentType: XLSX_TYPE, content: toXlsx(table.title, table.header, table.rows, numeric) };
    }
    return { fileName: `${name}.csv`, contentType: 'text/csv; charset=utf-8', content: Buffer.from(toCsv(table.header, table.rows), 'utf8') };
  }

  // Builds the export as a table (also sent as JSON for the printed PDF report) and records the export.
  async table(kind: DataTransferKind, access: TransferAccess, actor: AuditActor, format: DataExportFormat = 'json'): Promise<DataExportTable> {
    const columns = visibleColumns(kind, access);
    const place = await this.prisma.location.findFirstOrThrow({
      where: { id: access.locationId, businessId: access.businessId },
      select: { name: true, business: { select: { name: true } } },
    });
    const rows =
      kind === 'guests'
        ? await this.guestRows(access, columns)
        : kind === 'rooms'
          ? await this.roomRows(access)
          : kind === 'stays'
            ? await this.stays.stayRows(access)
            : kind === 'reservations'
              ? await this.reservations.reservationRows(access)
              : await this.stays.inHouseRows(access);
    await this.audit.record({
      ...actor,
      businessId: access.businessId,
      locationId: access.locationId,
      action: 'data.exported',
      entityType: 'DataTransfer',
      metadata: { kind, rows: rows.length, format },
    });
    return {
      kind,
      title: DATA_TRANSFER_TITLES[kind],
      business: place.business.name,
      // Guests belong to the whole business; the other lists to the active location.
      location: kind === 'guests' ? 'All locations' : place.name,
      generatedAt: new Date().toISOString(),
      header: columns.map((c) => c.header),
      numericColumns: columns.flatMap((c, i) => (NUMERIC_FIELDS.has(c.field) ? [i] : [])),
      rows,
    };
  }

  // Checks (dryRun) or imports a CSV file of one kind.
  async import(kind: DataTransferKind, access: TransferAccess, file: ImportFile | undefined, dryRun: boolean, actor: AuditActor): Promise<DataImportResult> {
    if (!importable(kind)) throw new BadRequestException(['This list can only be exported.']);
    const sheet = readSheet(kind, access, file);
    if (kind === 'stays') return this.stays.importStays(access, sheet, dryRun, actor);
    if (kind === 'in-house') return this.inHouse.importInHouse(access, sheet, dryRun, actor);
    if (kind === 'reservations') return this.reservations.importReservations(access, sheet, dryRun, actor);
    return kind === 'guests' ? this.importGuests(access, sheet, dryRun, actor) : this.importRooms(access, sheet, dryRun, actor);
  }

  // Rows of the guest export, oldest first.
  private async guestRows(access: TransferAccess, columns: readonly DataColumn[]): Promise<string[][]> {
    const guests = await this.prisma.guest.findMany({
      where: { businessId: access.businessId, archivedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return guests.map((guest) =>
      columns.map((column) => {
        switch (column.field) {
          case 'dateOfBirth':
            return guest.dateOfBirth ? guest.dateOfBirth.toISOString().slice(0, 10) : '';
          case 'idDocumentType':
            return guest.idDocumentType ? GUEST_DOCUMENT_TYPE_LABELS[guest.idDocumentType] : '';
          case 'whatsappOffersConsent':
            return guest.whatsappOffersConsent ? 'Yes' : 'No';
          default:
            return (guest[column.field as keyof typeof guest] as string | null) ?? '';
        }
      }),
    );
  }

  // Rows of the room export, by floor order then room number.
  private async roomRows(scope: PropertyScope): Promise<string[][]> {
    const rooms = await this.prisma.room.findMany({
      where: {
        businessId: scope.businessId,
        locationId: scope.locationId,
        ...LIVE_ROOM,
      },
      include: {
        floor: { select: { name: true } },
        roomType: { select: { name: true } },
      },
      orderBy: [{ floor: { sortOrder: 'asc' } }, { roomNumber: 'asc' }],
    });
    return rooms.map((room) => [
      room.roomNumber,
      room.floor?.name ?? '',
      room.roomType.name,
      String(room.capacity),
      String(room.maxExtraBeds),
      room.standardRate.toFixed(2),
      room.extraBedRate.toFixed(2),
      ROOM_STATUS_LABELS[room.operationalStatus],
      room.notes ?? '',
    ]);
  }

  // Checks every guest row, skips guests already in the business, and adds the rest (unless only checking).
  private async importGuests(access: TransferAccess, sheet: Sheet, dryRun: boolean, actor: AuditActor): Promise<DataImportResult> {
    const result = emptyResult('guests', dryRun, sheet);
    const existing = await this.prisma.guest.findMany({
      where: { businessId: access.businessId, archivedAt: null },
      select: {
        fullName: true,
        phone: true,
        email: true,
        idDocumentType: true,
        idDocumentNumber: true,
      },
    });
    const seen = new Set<string>();
    const remember = (keys: string[]) => keys.forEach((key) => seen.add(key));
    for (const guest of existing) remember(guestKeys(guest));

    const toCreate: Prisma.GuestCreateManyInput[] = [];
    for (const { line, values } of sheet.rows) {
      const input: Record<string, unknown> = {};
      const messages: string[] = [];
      for (const [field, raw] of Object.entries(values)) {
        if (raw === '') continue;
        if (field === 'dateOfBirth') {
          const date = normaliseDate(raw);
          if (date === null) messages.push(`Date of birth "${raw}" is not a date (use YYYY-MM-DD or DD/MM/YYYY).`);
          else input.dateOfBirth = date;
        } else if (field === 'idDocumentType') input.idDocumentType = ID_TYPE_WORDS[headerKey(raw)] ?? labelToIdType(raw) ?? 'OTHER';
        else if (field === 'whatsappOffersConsent') input.whatsappOffersConsent = /^(yes|y|true|1|agreed|consented)$/i.test(raw.trim());
        else input[field] = raw;
      }
      // An ID number without a type is kept as "Other ID"; a type without a number is dropped (it identifies nothing).
      if (input.idDocumentNumber && !input.idDocumentType) input.idDocumentType = 'OTHER';
      if (input.idDocumentType && !input.idDocumentNumber) delete input.idDocumentType;
      fitAadhaar(input);

      const dto = plainToInstance(ImportedGuestDto, input);
      const errors = await validate(dto, { whitelist: true });
      messages.push(...errors.flatMap((error) => Object.values(error.constraints ?? {}).map((message) => readable(message, GUEST_COLUMNS))));
      if (messages.length > 0) {
        result.failed.push({ row: line, messages });
        continue;
      }
      const keys = guestKeys(dto);
      if (keys.some((key) => seen.has(key))) {
        result.skipped.push({
          row: line,
          messages: [`${dto.fullName} is already in CloudMyHotel (same ${duplicateReason(keys, seen)}).`],
        });
        continue;
      }
      remember(keys);
      toCreate.push({
        businessId: access.businessId,
        fullName: dto.fullName,
        email: dto.email ?? null,
        phone: dto.phone ?? null,
        addressLine: dto.addressLine ?? null,
        city: dto.city ?? null,
        state: dto.state ?? null,
        country: dto.country ?? null,
        postalCode: dto.postalCode ?? null,
        nationality: dto.nationality ?? null,
        dateOfBirth: dto.dateOfBirth ? new Date(`${dto.dateOfBirth}T00:00:00Z`) : null,
        idDocumentType: dto.idDocumentType ?? null,
        idDocumentNumber: dto.idDocumentNumber ?? null,
        notes: access.canSeeNotes ? (dto.notes ?? null) : null,
        whatsappOffersConsent: dto.whatsappOffersConsent ?? false,
        whatsappOffersConsentAt: dto.whatsappOffersConsent ? new Date() : null,
      });
    }
    result.created = toCreate.length;
    if (!dryRun) {
      await this.prisma.$transaction(
        async (tx) => {
          for (let start = 0; start < toCreate.length; start += 500)
            await tx.guest.createMany({
              data: toCreate.slice(start, start + 500),
            });
          await this.audit.record(
            {
              ...actor,
              businessId: access.businessId,
              locationId: access.locationId,
              action: 'data.imported',
              entityType: 'Guest',
              metadata: summary(result, sheet.fileName),
            },
            tx,
          );
        },
        { timeout: 60_000 },
      );
    }
    return result;
  }

  // Checks every room row, skips room numbers already in the location, adds missing floors and room types, and adds
  // the rooms (unless only checking).
  private async importRooms(scope: PropertyScope, sheet: Sheet, dryRun: boolean, actor: AuditActor): Promise<DataImportResult> {
    const result = emptyResult('rooms', dryRun, sheet);
    const where = {
      businessId: scope.businessId,
      locationId: scope.locationId,
    };
    const [rooms, floors, types] = await Promise.all([
      this.prisma.room.findMany({ where, select: { roomNumber: true } }),
      this.prisma.floor.findMany({
        where: { ...where, archivedAt: null },
        select: { id: true, name: true, isActive: true, sortOrder: true },
      }),
      this.prisma.roomType.findMany({
        where: { ...where, archivedAt: null },
        select: { id: true, name: true, isActive: true },
      }),
    ]);
    const taken = new Set(rooms.map((room) => room.roomNumber));
    const floorByName = new Map(floors.map((floor) => [floor.name.toLowerCase(), floor]));
    const typeByName = new Map(types.map((type) => [type.name.toLowerCase(), type]));
    const newFloors = new Map<string, string>();
    const newTypes = new Map<string, { name: string; capacity: number; rate: string; extraBedRate: string }>();

    type RoomRow = {
      roomNumber: string;
      floor: string;
      roomType: string;
      capacity: number;
      maxExtraBeds: number;
      standardRate: string;
      extraBedRate: string;
      status: 'ACTIVE' | 'OUT_OF_SERVICE' | 'INACTIVE';
      notes: string | null;
    };
    const toCreate: RoomRow[] = [];
    for (const { line, values } of sheet.rows) {
      const messages: string[] = [];
      const roomNumber = (values.roomNumber ?? '').trim().toUpperCase();
      const floor = (values.floor ?? '').trim().replace(/\s+/g, ' ');
      const roomType = (values.roomType ?? '').trim().replace(/\s+/g, ' ');
      if (!/^[A-Z0-9][A-Z0-9 ./-]{0,19}$/.test(roomNumber))
        messages.push(roomNumber ? `Room number "${roomNumber}" must be 1-20 letters, digits, spaces, dashes, dots, or slashes.` : 'Room number is missing.');
      // The floor is optional (owner request 2026-12-08): resort cottages and villas have none.
      if (floor.length > 60) messages.push('Floor must be at most 60 characters.');
      if (!roomType) messages.push('Room type is missing.');
      else if (roomType.length > 80) messages.push('Room type must be at most 80 characters.');
      const capacity = wholeNumber(values.capacity, 2, 1, 20, 'Capacity', messages);
      const maxExtraBeds = wholeNumber(values.maxExtraBeds, 0, 0, 10, 'Max extra beds', messages);
      const standardRate = money(values.standardRate, null, 'Rate', messages);
      const extraBedRate = money(values.extraBedRate, '0.00', 'Extra bed rate', messages) ?? '0.00';
      const statusWord = headerKey(values.status ?? '');
      const status = statusWord === '' ? 'ACTIVE' : ROOM_STATUS_WORDS[statusWord];
      if (!status) messages.push(`Status "${values.status}" must be Active, Maintenance, or Inactive.`);
      const notes = (values.notes ?? '').trim() || null;
      if (notes && notes.length > 500) messages.push('Notes must be at most 500 characters.');
      const existingFloor = floorByName.get(floor.toLowerCase());
      const existingType = typeByName.get(roomType.toLowerCase());
      if (existingFloor && !existingFloor.isActive) messages.push(`Floor "${existingFloor.name}" is inactive; activate it in Property Setup first.`);
      if (existingType && !existingType.isActive) messages.push(`Room type "${existingType.name}" is inactive; activate it in Property Setup first.`);
      if (messages.length > 0) {
        result.failed.push({ row: line, messages });
        continue;
      }
      if (taken.has(roomNumber)) {
        result.skipped.push({
          row: line,
          messages: [`Room ${roomNumber} is already in CloudMyHotel.`],
        });
        continue;
      }
      taken.add(roomNumber);
      if (floor && !existingFloor && !newFloors.has(floor.toLowerCase())) newFloors.set(floor.toLowerCase(), floor);
      if (!existingType && !newTypes.has(roomType.toLowerCase()))
        newTypes.set(roomType.toLowerCase(), {
          name: roomType,
          capacity,
          rate: standardRate!,
          extraBedRate,
        });
      toCreate.push({
        roomNumber,
        floor,
        roomType,
        capacity,
        maxExtraBeds,
        standardRate: standardRate!,
        extraBedRate,
        status: status!,
        notes,
      });
    }
    result.created = toCreate.length;
    result.newFloors = [...newFloors.values()];
    result.newRoomTypes = [...newTypes.values()].map((type) => type.name);
    if (!dryRun) {
      await this.saveRooms(async (tx) => {
        let sortOrder = Math.max(-1, ...floors.map((floor) => floor.sortOrder));
        const floorIds = new Map(floors.map((floor) => [floor.name.toLowerCase(), floor.id]));
        const typeIds = new Map(types.map((type) => [type.name.toLowerCase(), type.id]));
        for (const [key, name] of newFloors) {
          const created = await tx.floor.create({
            data: { ...where, name, sortOrder: ++sortOrder },
          });
          floorIds.set(key, created.id);
          await this.audit.record(
            {
              ...actor,
              ...where,
              action: 'floor.created',
              entityType: 'Floor',
              entityId: created.id,
              metadata: { name, imported: true },
            },
            tx,
          );
        }
        for (const [key, type] of newTypes) {
          const created = await tx.roomType.create({
            data: {
              ...where,
              name: type.name,
              defaultCapacity: type.capacity,
              defaultStandardRate: type.rate,
              defaultExtraBedRate: type.extraBedRate,
            },
          });
          typeIds.set(key, created.id);
          await this.audit.record(
            {
              ...actor,
              ...where,
              action: 'room_type.created',
              entityType: 'RoomType',
              entityId: created.id,
              metadata: { name: type.name, imported: true },
            },
            tx,
          );
        }
        if (toCreate.length > 0)
          await tx.room.createMany({
            data: toCreate.map((room) => ({
              ...where,
              roomNumber: room.roomNumber,
              floorId: room.floor ? floorIds.get(room.floor.toLowerCase())! : null,
              roomTypeId: typeIds.get(room.roomType.toLowerCase())!,
              capacity: room.capacity,
              maxExtraBeds: room.maxExtraBeds,
              standardRate: room.standardRate,
              extraBedRate: room.extraBedRate,
              operationalStatus: room.status,
              notes: room.notes,
            })),
          });
        await this.audit.record(
          {
            ...actor,
            ...where,
            action: 'data.imported',
            entityType: 'Room',
            metadata: {
              ...summary(result, sheet.fileName),
              newFloors: newFloors.size,
              newRoomTypes: newTypes.size,
            },
          },
          tx,
        );
      });
    }
    return result;
  }

  // Saves a room import in one transaction. If someone added one of the same rooms, floors, or room types at the same
  // moment, nothing is saved and the user is asked to check the file again.
  private async saveRooms(work: (tx: Prisma.TransactionClient) => Promise<void>): Promise<void> {
    try {
      await this.prisma.$transaction(work, { timeout: 60_000 });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Rooms, floors, or room types were changed while importing. Nothing was saved; check the file again.');
      throw error;
    }
  }
}
