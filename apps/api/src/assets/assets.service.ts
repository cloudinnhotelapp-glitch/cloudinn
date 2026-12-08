// Hotel assets / equipment register (owner request 2026-11-30: "record hotel assets/equipment such as fan, AC,
// refrigerator, etc., along with warranty/guarantee document scans, shop/vendor name, purchase details, and other
// relevant information"). Everything is for the session's active location.
// - Assets: what the item is (kind, name, brand, model, serial number, the hotel's tag), where it is (a room of the
//   location or a place such as Lobby), how many, its condition, the purchase (shop / vendor, invoice, date, price), and
//   its warranty or guarantee (type and end date, service contact). Deleting an asset archives it.
// - Documents: private scans of the warranty or guarantee card, the invoice, photos, and manuals (JPG, PNG, or PDF up to
//   5 MB, checked like guest ID files). They are never public: viewing and downloading go through authorized endpoints.
//   Upload stores the file first and removes it again if the database write fails; delete marks the row deleted (kept
//   for the audit trail) and then removes the file.
// Every change is audited (never with file names or contents).
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import {
  ASSET_DOCUMENT_MAX_PER_ASSET,
  ASSET_EXPIRING_DAYS,
  assetCoverageState,
  type AssetCategory,
  type AssetCoverageState,
  type AssetDocumentKind,
  type AssetDocumentView,
  type AssetList,
  type AssetRoomOption,
  type AssetStatus,
  type AssetView,
} from '@hms/shared';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import type { PrivateFile } from '../common/http/private-file.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import { dateOnly, formatDateOnly, todayInTimeZone } from '../common/time/location-date.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { Prisma } from '../generated/prisma/client.js';
import { compressUpload, DOCUMENT_WEBP } from '../common/files/webp.js';
import { displayFileName, verifyUploadedFile, type UploadedFileInput } from '../guests/documents/file-checks.js';
import { PrismaService } from '../prisma/prisma.service.js';

// What the list and the views read about an asset.
const ASSET_INCLUDE = {
  room: { select: { id: true, roomNumber: true } },
  createdBy: { select: { name: true } },
  _count: { select: { documents: { where: { deletedAt: null } } } },
} satisfies Prisma.HotelAssetInclude;
type AssetRow = Prisma.HotelAssetGetPayload<{ include: typeof ASSET_INCLUDE }>;

// The values of a new or edited asset (already trimmed by the DTO).
export interface AssetInput {
  name: string;
  category: AssetCategory;
  brand?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  assetTag?: string | null;
  roomId?: string | null;
  placement?: string | null;
  quantity?: number;
  status?: AssetStatus;
  vendorName?: string | null;
  vendorPhone?: string | null;
  vendorAddress?: string | null;
  invoiceNumber?: string | null;
  purchaseDate?: string | null;
  purchasePrice?: string | null;
  coverageType?: 'WARRANTY' | 'GUARANTEE' | null;
  coverageEndsOn?: string | null;
  serviceContact?: string | null;
  notes?: string | null;
}

// List filters.
export interface AssetListQuery {
  search?: string;
  category?: AssetCategory;
  status?: AssetStatus;
  coverage?: AssetCoverageState;
  roomId?: string;
  page?: number;
  pageSize?: number;
}

// Adds days to a "YYYY-MM-DD" date.
function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// The database filter for one cover state on `today` (matches assetCoverageState).
export function coverageWhere(state: AssetCoverageState, today: string): Prisma.HotelAssetWhereInput {
  const soon = dateOnly(addDays(today, ASSET_EXPIRING_DAYS));
  switch (state) {
    case 'NONE':
      return { coverageEndsOn: null };
    case 'EXPIRED':
      return { coverageEndsOn: { lt: dateOnly(today) } };
    case 'EXPIRING':
      return { coverageEndsOn: { gte: dateOnly(today), lte: soon } };
    case 'ACTIVE':
      return { coverageEndsOn: { gt: soon } };
  }
}

// Checks the rules the DTO cannot check alone; returns the problems (empty when fine).
export function assetProblems(input: AssetInput, today: string): string[] {
  const problems: string[] = [];
  if (input.coverageEndsOn && !input.coverageType) problems.push('Choose Warranty or Guarantee for the end date.');
  if (input.coverageType && !input.coverageEndsOn) problems.push('Enter the date the warranty / guarantee ends.');
  if (input.purchaseDate && input.purchaseDate > today) problems.push('The purchase date cannot be in the future.');
  if (input.purchaseDate && input.coverageEndsOn && input.coverageEndsOn < input.purchaseDate) problems.push('The warranty / guarantee cannot end before the purchase date.');
  return problems;
}

@Injectable()
export class AssetsService {
  private readonly logger = new Logger(AssetsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  // One page of the location's assets (newest first) with the counters for the whole location.
  async list(scope: PropertyScope, query: AssetListQuery): Promise<AssetList> {
    const location = await this.location(scope);
    const today = todayInTimeZone(location.timezone);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const base: Prisma.HotelAssetWhereInput = { ...scope, archivedAt: null };
    const where: Prisma.HotelAssetWhereInput = { ...base };
    const and: Prisma.HotelAssetWhereInput[] = [];
    if (query.category) where.category = query.category;
    if (query.status) where.status = query.status;
    if (query.roomId) where.roomId = query.roomId;
    if (query.coverage) and.push(coverageWhere(query.coverage, today));
    const search = query.search?.trim();
    if (search) {
      const text = { contains: search, mode: 'insensitive' as const };
      and.push({
        OR: [
          { name: text },
          { brand: text },
          { model: text },
          { serialNumber: text },
          { assetTag: text },
          { placement: text },
          { vendorName: text },
          { invoiceNumber: text },
          { room: { roomNumber: text } },
        ],
      });
    }
    if (and.length > 0) where.AND = and;
    const [rows, total, assets, covered, expiring, expired, underRepair] = await Promise.all([
      this.prisma.hotelAsset.findMany({ where, include: ASSET_INCLUDE, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.hotelAsset.count({ where }),
      this.prisma.hotelAsset.count({ where: base }),
      this.prisma.hotelAsset.count({ where: { ...base, coverageEndsOn: { gte: dateOnly(today) } } }),
      this.prisma.hotelAsset.count({ where: { ...base, ...coverageWhere('EXPIRING', today) } }),
      this.prisma.hotelAsset.count({ where: { ...base, ...coverageWhere('EXPIRED', today) } }),
      this.prisma.hotelAsset.count({ where: { ...base, status: 'UNDER_REPAIR' } }),
    ]);
    return { items: rows.map((row) => toView(row, today)), total, page, pageSize, counts: { assets, covered, expiring, expired, underRepair }, currencyCode: location.currencyCode };
  }

  // One asset of the location.
  async get(scope: PropertyScope, assetId: string): Promise<AssetView> {
    const location = await this.location(scope);
    return toView(await this.findOrThrow(scope, assetId), todayInTimeZone(location.timezone));
  }

  // The location's rooms the form offers (deleted rooms are left out).
  async rooms(scope: PropertyScope): Promise<AssetRoomOption[]> {
    return this.prisma.room.findMany({ where: { ...scope, archivedAt: null }, select: { id: true, roomNumber: true }, orderBy: { roomNumber: 'asc' } });
  }

  // Records a new asset.
  async create(scope: PropertyScope, input: AssetInput, userId: string, actor: AuditActor): Promise<AssetView> {
    const today = await this.checkInput(scope, input);
    const asset = await this.prisma.$transaction(async (tx) => {
      const created = await tx.hotelAsset.create({ data: { ...scope, ...values(input), createdByUserId: userId }, include: ASSET_INCLUDE });
      await this.audit.record({ ...actor, ...scope, action: 'asset.created', entityType: 'HotelAsset', entityId: created.id, metadata: { name: created.name, category: created.category, quantity: created.quantity } }, tx);
      return created;
    });
    return toView(asset, today);
  }

  // Saves all the values of an asset.
  async update(scope: PropertyScope, assetId: string, input: AssetInput, userId: string, actor: AuditActor): Promise<AssetView> {
    const before = await this.findOrThrow(scope, assetId);
    const today = await this.checkInput(scope, input);
    const asset = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.hotelAsset.updateMany({ where: { id: before.id, ...scope, archivedAt: null }, data: { ...values(input), updatedByUserId: userId } });
      if (count === 0) throw new NotFoundException('Asset not found.');
      const changed = changedFields(before, input);
      await this.audit.record({ ...actor, ...scope, action: 'asset.updated', entityType: 'HotelAsset', entityId: before.id, metadata: { name: input.name, changed } }, tx);
      return tx.hotelAsset.findUniqueOrThrow({ where: { id: before.id }, include: ASSET_INCLUDE });
    });
    return toView(asset, today);
  }

  // Deletes an asset from the register (archived: kept for the audit trail with its documents, hidden everywhere).
  async archive(scope: PropertyScope, assetId: string, actor: AuditActor): Promise<void> {
    const asset = await this.findOrThrow(scope, assetId);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.hotelAsset.updateMany({ where: { id: asset.id, ...scope, archivedAt: null }, data: { archivedAt: new Date() } });
      if (count === 0) throw new NotFoundException('Asset not found.');
      await this.audit.record({ ...actor, ...scope, action: 'asset.deleted', entityType: 'HotelAsset', entityId: asset.id, metadata: { name: asset.name, category: asset.category } }, tx);
    });
  }

  // ───────────── Documents ─────────────

  // The asset's current documents, newest first.
  async documents(scope: PropertyScope, assetId: string): Promise<AssetDocumentView[]> {
    await this.findOrThrow(scope, assetId);
    const rows = await this.prisma.hotelAssetDocument.findMany({
      where: { assetId, ...scope, deletedAt: null },
      include: { uploadedBy: { select: { name: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toDocumentView);
  }

  // Verifies and stores one file for the asset, then records it.
  async upload(scope: PropertyScope, assetId: string, kind: AssetDocumentKind, file: UploadedFileInput | undefined, userId: string, actor: AuditActor): Promise<AssetDocumentView> {
    const asset = await this.findOrThrow(scope, assetId);
    const checkedType = verifyUploadedFile(file);
    if ((await this.prisma.hotelAssetDocument.count({ where: { assetId: asset.id, deletedAt: null } })) >= ASSET_DOCUMENT_MAX_PER_ASSET) throw tooMany();

    // Pictures are kept as compressed WebP (owner request 2026-12-08); PDFs as they are.
    const { content, contentType, fileName } = await compressUpload(file!.buffer, checkedType, displayFileName(file!.originalname), DOCUMENT_WEBP);
    const storageKey = `asset-documents/${scope.businessId}/${randomUUID()}`;
    await this.storage.put(storageKey, content);
    try {
      const document = await this.prisma.$transaction(async (tx) => {
        // The asset row is locked so two uploads at once cannot pass the limit together.
        await tx.$queryRaw`SELECT 1 FROM "hotel_assets" WHERE "id" = ${asset.id}::uuid FOR UPDATE`;
        if ((await tx.hotelAssetDocument.count({ where: { assetId: asset.id, deletedAt: null } })) >= ASSET_DOCUMENT_MAX_PER_ASSET) throw tooMany();
        const created = await tx.hotelAssetDocument.create({
          data: {
            ...scope,
            assetId: asset.id,
            kind,
            storageKey,
            originalFileName: fileName,
            contentType,
            sizeBytes: content.length,
            sha256: createHash('sha256').update(content).digest('hex'),
            uploadedByUserId: userId,
          },
          include: { uploadedBy: { select: { name: true } } },
        });
        await this.audit.record(
          { ...actor, ...scope, action: 'asset_document.uploaded', entityType: 'HotelAssetDocument', entityId: created.id, metadata: { assetId: asset.id, kind, contentType, sizeBytes: content.length } },
          tx,
        );
        return created;
      });
      return toDocumentView(document);
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => this.logger.warn('Could not remove a stored file after a failed upload.'));
      throw error;
    }
  }

  // A document's file for viewing or downloading.
  async readDocument(scope: PropertyScope, assetId: string, documentId: string, purpose: 'preview' | 'download', actor: AuditActor): Promise<PrivateFile> {
    const document = await this.findDocumentOrThrow(scope, assetId, documentId);
    const content = await this.storage.read(document.storageKey);
    if (!content) {
      this.logger.warn(`The stored file of asset document ${document.id} is missing.`);
      throw new NotFoundException('The file of this document is no longer available.');
    }
    if (purpose === 'download') {
      await this.audit.record({ ...actor, ...scope, action: 'asset_document.downloaded', entityType: 'HotelAssetDocument', entityId: document.id, metadata: { assetId, kind: document.kind } });
    }
    return { fileName: document.originalFileName, contentType: document.contentType, content };
  }

  // Marks a document deleted (kept for the audit trail) and removes its file.
  async removeDocument(scope: PropertyScope, assetId: string, documentId: string, actor: AuditActor): Promise<void> {
    const document = await this.findDocumentOrThrow(scope, assetId, documentId);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.hotelAssetDocument.updateMany({ where: { id: document.id, deletedAt: null }, data: { deletedAt: new Date() } });
      if (count === 0) throw new NotFoundException('Document not found.');
      await this.audit.record({ ...actor, ...scope, action: 'asset_document.deleted', entityType: 'HotelAssetDocument', entityId: document.id, metadata: { assetId, kind: document.kind } }, tx);
    });
    try {
      await this.storage.delete(document.storageKey);
    } catch {
      this.logger.warn(`Could not remove the stored file of deleted asset document ${document.id}.`);
    }
  }

  // ───────────── Helpers ─────────────

  // The location's time zone and currency.
  private async location(scope: PropertyScope) {
    const location = await this.prisma.location.findFirst({ where: { id: scope.locationId, businessId: scope.businessId }, select: { timezone: true, currencyCode: true } });
    if (!location) throw new NotFoundException('Location not found.');
    return location;
  }

  // Checks the dates and the room; returns today at the hotel.
  private async checkInput(scope: PropertyScope, input: AssetInput): Promise<string> {
    const today = todayInTimeZone((await this.location(scope)).timezone);
    const problems = assetProblems(input, today);
    if (input.roomId) {
      const room = await this.prisma.room.findFirst({ where: { id: input.roomId, ...scope, archivedAt: null }, select: { id: true } });
      if (!room) problems.push('Choose a room of this location.');
    }
    if (problems.length > 0) throw new BadRequestException(problems);
    return today;
  }

  // Loads a current asset of the location, or answers 404.
  private async findOrThrow(scope: PropertyScope, assetId: string): Promise<AssetRow> {
    const asset = await this.prisma.hotelAsset.findFirst({ where: { id: assetId, ...scope, archivedAt: null }, include: ASSET_INCLUDE });
    if (!asset) throw new NotFoundException('Asset not found.');
    return asset;
  }

  // Loads a current document of a current asset of the location, or answers 404.
  private async findDocumentOrThrow(scope: PropertyScope, assetId: string, documentId: string) {
    const document = await this.prisma.hotelAssetDocument.findFirst({ where: { id: documentId, assetId, ...scope, deletedAt: null, asset: { archivedAt: null } } });
    if (!document) throw new NotFoundException('Document not found.');
    return document;
  }
}

// Error for an asset that already has the maximum number of files.
function tooMany(): ConflictException {
  return new ConflictException(`This item already has ${ASSET_DOCUMENT_MAX_PER_ASSET} documents. Delete one before uploading another.`);
}

// The database values of an input.
function values(input: AssetInput) {
  return {
    name: input.name,
    category: input.category,
    brand: input.brand ?? null,
    model: input.model ?? null,
    serialNumber: input.serialNumber ?? null,
    assetTag: input.assetTag ?? null,
    roomId: input.roomId ?? null,
    placement: input.placement ?? null,
    quantity: input.quantity ?? 1,
    status: input.status ?? 'IN_USE',
    vendorName: input.vendorName ?? null,
    vendorPhone: input.vendorPhone ?? null,
    vendorAddress: input.vendorAddress ?? null,
    invoiceNumber: input.invoiceNumber ?? null,
    purchaseDate: input.purchaseDate ? dateOnly(input.purchaseDate) : null,
    purchasePrice: input.purchasePrice ? new Prisma.Decimal(input.purchasePrice) : null,
    coverageType: input.coverageType ?? null,
    coverageEndsOn: input.coverageEndsOn ? dateOnly(input.coverageEndsOn) : null,
    serviceContact: input.serviceContact ?? null,
    notes: input.notes ?? null,
  };
}

// The names of the fields an edit changes (for the audit entry; values are not repeated).
function changedFields(before: AssetRow, input: AssetInput): string[] {
  const after = values(input);
  const old: Record<string, unknown> = before;
  return Object.entries(after)
    .filter(([key, value]) => {
      const previous = old[key];
      const a = previous instanceof Date ? formatDateOnly(previous) : previous === null || previous === undefined ? null : String(previous);
      const b = value instanceof Date ? formatDateOnly(value) : value === null ? null : String(value);
      return a !== b;
    })
    .map(([key]) => key);
}

// The API view of an asset.
function toView(row: AssetRow, today: string): AssetView {
  const coverageEndsOn = row.coverageEndsOn ? formatDateOnly(row.coverageEndsOn) : null;
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    brand: row.brand,
    model: row.model,
    serialNumber: row.serialNumber,
    assetTag: row.assetTag,
    room: row.room,
    placement: row.placement,
    quantity: row.quantity,
    status: row.status,
    vendorName: row.vendorName,
    vendorPhone: row.vendorPhone,
    vendorAddress: row.vendorAddress,
    invoiceNumber: row.invoiceNumber,
    purchaseDate: row.purchaseDate ? formatDateOnly(row.purchaseDate) : null,
    purchasePrice: row.purchasePrice ? row.purchasePrice.toFixed(2) : null,
    coverageType: row.coverageType,
    coverageEndsOn,
    coverageState: assetCoverageState(coverageEndsOn, today),
    serviceContact: row.serviceContact,
    notes: row.notes,
    documentCount: row._count.documents,
    createdBy: row.createdBy.name,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// The API view of a document (never the storage key or checksum).
function toDocumentView(row: { id: string; kind: AssetDocumentKind; originalFileName: string; contentType: string; sizeBytes: number; createdAt: Date; uploadedBy: { name: string } }): AssetDocumentView {
  return {
    id: row.id,
    kind: row.kind,
    fileName: row.originalFileName,
    contentType: row.contentType as AssetDocumentView['contentType'],
    sizeBytes: row.sizeBytes,
    uploadedBy: row.uploadedBy.name,
    uploadedAt: row.createdAt.toISOString(),
  };
}
