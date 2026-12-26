// Restaurant menu and the room service QR code of the active location (owner request 2026-12-24): outlets, categories,
// items (with pictures, tax, veg or non-veg, preparation time, availability), and the one common QR code that opens the
// guest menu. Every query is limited to the business and location of the session.
import { randomBytes, randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FOOD_ITEM_MAX_PRICE,
  ROOM_SERVICE_QR_DEFAULT_NAME,
  ROOM_SERVICE_QR_TYPE_LABEL,
  WEBSITE_IMAGE_MAX_BYTES,
  propertyLabel,
  roomServicePath,
  type FoodCategoryView,
  type FoodImageUpload,
  type FoodItemView,
  type RestaurantMenuAdmin,
  type RestaurantOutletView,
  type RoomServiceQrView,
} from '@hms/shared';
import { Prisma } from '../generated/prisma/client.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { DISPLAY_WEBP, toWebp } from '../common/files/webp.js';
import type { PrivateFile } from '../common/http/private-file.js';
import type { AuditActor, PropertyScope } from '../common/tenancy/property-scope.js';
import type { Env } from '../config/env.validation.js';
import { FILE_STORAGE, type FileStorage } from '../file-storage/file-storage.js';
import { verifyUploadedFile, type UploadedFileInput } from '../guests/documents/file-checks.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SaveCategoryDto, SaveFoodItemDto, SaveOutletDto, SaveRoomServiceQrDto } from './room-service.dto.js';

type OutletRow = { id: string; name: string; description: string | null; isActive: boolean; sortOrder: number };
type CategoryRow = OutletRow & { outletId: string; imageId: string | null };
type ItemRow = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  imageId: string | null;
  price: Prisma.Decimal;
  taxRatePercent: Prisma.Decimal;
  foodType: 'VEG' | 'NON_VEG';
  prepMinutes: number | null;
  isAvailable: boolean;
  isActive: boolean;
  allowInstructions: boolean;
  sortOrder: number;
  category: { outletId: string };
};

const ITEM_SELECT = {
  id: true,
  categoryId: true,
  name: true,
  description: true,
  imageId: true,
  price: true,
  taxRatePercent: true,
  foodType: true,
  prepMinutes: true,
  isAvailable: true,
  isActive: true,
  allowInstructions: true,
  sortOrder: true,
  category: { select: { outletId: true } },
} as const;

/** The staff address of a menu picture. */
export function staffImageUrl(imageId: string): string {
  return `/api/v1/restaurant/images/${imageId}`;
}

export function toOutletView(row: OutletRow): RestaurantOutletView {
  return { id: row.id, name: row.name, description: row.description, isActive: row.isActive, sortOrder: row.sortOrder };
}

function toCategoryView(row: CategoryRow): FoodCategoryView {
  return { ...toOutletView(row), outletId: row.outletId, imageId: row.imageId, imageUrl: row.imageId ? staffImageUrl(row.imageId) : null };
}

function toItemView(row: ItemRow): FoodItemView {
  return {
    id: row.id,
    categoryId: row.categoryId,
    outletId: row.category.outletId,
    name: row.name,
    description: row.description,
    imageId: row.imageId,
    imageUrl: row.imageId ? staffImageUrl(row.imageId) : null,
    price: row.price.toFixed(2),
    taxRatePercent: row.taxRatePercent.toFixed(2),
    foodType: row.foodType,
    prepMinutes: row.prepMinutes,
    isAvailable: row.isAvailable,
    isActive: row.isActive,
    allowInstructions: row.allowInstructions,
    sortOrder: row.sortOrder,
  };
}

/** A new, unguessable QR token (24 URL-safe characters). */
export function newQrToken(): string {
  return randomBytes(18).toString('base64url');
}

@Injectable()
export class RestaurantMenuService {
  private readonly logger = new Logger(RestaurantMenuService.name);
  private readonly webOrigin: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    config: ConfigService<Env, true>,
  ) {
    this.webOrigin = config.get('FRONTEND_ORIGIN', { infer: true });
  }

  // Everything the Restaurant Menu page shows.
  async admin(scope: PropertyScope): Promise<RestaurantMenuAdmin> {
    const [location, outlets, categories, items, qr] = await Promise.all([
      this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { currencyCode: true } }),
      this.prisma.restaurantOutlet.findMany({ where: scope, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.foodCategory.findMany({ where: scope, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.foodItem.findMany({ where: scope, select: ITEM_SELECT, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.qrView(scope),
    ]);
    return { currencyCode: location.currencyCode, outlets: outlets.map(toOutletView), categories: categories.map(toCategoryView), items: items.map(toItemView), qr };
  }

  // ---- Outlets ----

  async createOutlet(scope: PropertyScope, dto: SaveOutletDto, actor: AuditActor): Promise<RestaurantOutletView> {
    const row = await this.prisma.restaurantOutlet.create({ data: { ...scope, name: dto.name, description: dto.description ?? null, isActive: dto.isActive ?? true, sortOrder: dto.sortOrder ?? 0 } });
    await this.record(scope, actor, 'restaurant.outlet_created', 'RestaurantOutlet', row.id, { name: row.name });
    return toOutletView(row);
  }

  async updateOutlet(scope: PropertyScope, id: string, dto: SaveOutletDto, actor: AuditActor): Promise<RestaurantOutletView> {
    await this.findOutlet(scope, id);
    const row = await this.prisma.restaurantOutlet.update({ where: { id }, data: { name: dto.name, description: dto.description ?? null, ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}), ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}) } });
    await this.record(scope, actor, 'restaurant.outlet_updated', 'RestaurantOutlet', row.id, { name: row.name, isActive: row.isActive });
    return toOutletView(row);
  }

  // Deletes an outlet with its menu; an outlet that has orders is kept (turn it off instead).
  async deleteOutlet(scope: PropertyScope, id: string, actor: AuditActor): Promise<void> {
    const outlet = await this.findOutlet(scope, id);
    if (await this.prisma.foodOrder.count({ where: { ...scope, outletId: id } })) throw new ConflictException('This outlet has food orders, so it cannot be deleted. Turn it off instead.');
    await this.prisma.$transaction(async (tx) => {
      await tx.roomServiceQr.updateMany({ where: { ...scope, outletId: id }, data: { outletId: null } });
      await tx.restaurantOutlet.delete({ where: { id } });
      await this.audit.record({ ...actor, ...scope, action: 'restaurant.outlet_deleted', entityType: 'RestaurantOutlet', entityId: id, metadata: { name: outlet.name } }, tx);
    });
  }

  // ---- Categories ----

  async createCategory(scope: PropertyScope, dto: SaveCategoryDto, actor: AuditActor): Promise<FoodCategoryView> {
    await this.findOutlet(scope, dto.outletId);
    await this.assertImage(scope, dto.imageId);
    const row = await this.prisma.foodCategory.create({ data: { ...scope, outletId: dto.outletId, name: dto.name, description: dto.description ?? null, imageId: dto.imageId ?? null, isActive: dto.isActive ?? true, sortOrder: dto.sortOrder ?? 0 } });
    await this.record(scope, actor, 'restaurant.category_created', 'FoodCategory', row.id, { name: row.name });
    return toCategoryView(row);
  }

  async updateCategory(scope: PropertyScope, id: string, dto: SaveCategoryDto, actor: AuditActor): Promise<FoodCategoryView> {
    await this.findCategory(scope, id);
    await this.findOutlet(scope, dto.outletId);
    await this.assertImage(scope, dto.imageId);
    const row = await this.prisma.foodCategory.update({
      where: { id },
      data: { outletId: dto.outletId, name: dto.name, description: dto.description ?? null, imageId: dto.imageId ?? null, ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}), ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}) },
    });
    await this.record(scope, actor, 'restaurant.category_updated', 'FoodCategory', row.id, { name: row.name, isActive: row.isActive });
    return toCategoryView(row);
  }

  // Deletes a category and its items (past orders keep their item names and prices).
  async deleteCategory(scope: PropertyScope, id: string, actor: AuditActor): Promise<void> {
    const category = await this.findCategory(scope, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.foodCategory.delete({ where: { id } });
      await this.audit.record({ ...actor, ...scope, action: 'restaurant.category_deleted', entityType: 'FoodCategory', entityId: id, metadata: { name: category.name } }, tx);
    });
  }

  // ---- Items ----

  async createItem(scope: PropertyScope, dto: SaveFoodItemDto, actor: AuditActor): Promise<FoodItemView> {
    await this.findCategory(scope, dto.categoryId);
    await this.assertImage(scope, dto.imageId);
    const row = await this.prisma.foodItem.create({ data: { ...scope, ...this.itemData(dto) }, select: ITEM_SELECT });
    await this.record(scope, actor, 'restaurant.item_created', 'FoodItem', row.id, { name: row.name, price: row.price.toFixed(2) });
    return toItemView(row);
  }

  async updateItem(scope: PropertyScope, id: string, dto: SaveFoodItemDto, actor: AuditActor): Promise<FoodItemView> {
    await this.findItem(scope, id);
    await this.findCategory(scope, dto.categoryId);
    await this.assertImage(scope, dto.imageId);
    const row = await this.prisma.foodItem.update({ where: { id }, data: this.itemData(dto), select: ITEM_SELECT });
    await this.record(scope, actor, 'restaurant.item_updated', 'FoodItem', row.id, { name: row.name, price: row.price.toFixed(2), isAvailable: row.isAvailable });
    return toItemView(row);
  }

  // Marks an item available or temporarily unavailable, without deleting it.
  async setAvailability(scope: PropertyScope, id: string, isAvailable: boolean, actor: AuditActor): Promise<FoodItemView> {
    await this.findItem(scope, id);
    const row = await this.prisma.foodItem.update({ where: { id }, data: { isAvailable }, select: ITEM_SELECT });
    await this.record(scope, actor, 'restaurant.item_availability', 'FoodItem', row.id, { name: row.name, isAvailable });
    return toItemView(row);
  }

  async deleteItem(scope: PropertyScope, id: string, actor: AuditActor): Promise<void> {
    const item = await this.findItem(scope, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.foodItem.delete({ where: { id } });
      await this.audit.record({ ...actor, ...scope, action: 'restaurant.item_deleted', entityType: 'FoodItem', entityId: id, metadata: { name: item.name } }, tx);
    });
  }

  // ---- Pictures ----

  // Stores an uploaded menu picture (JPG or PNG, saved as WebP).
  async uploadImage(scope: PropertyScope, file: UploadedFileInput | undefined): Promise<FoodImageUpload> {
    verifyUploadedFile(file, { allowed: ['image/jpeg', 'image/png'], maxBytes: WEBSITE_IMAGE_MAX_BYTES, unsupported: 'Only JPG and PNG images can be uploaded.' });
    const content = await toWebp(file!.buffer, DISPLAY_WEBP);
    const imageId = randomUUID();
    const storageKey = `food-images/${scope.businessId}/${imageId}`;
    await this.storage.put(storageKey, content);
    try {
      await this.prisma.foodImage.create({ data: { id: imageId, ...scope, storageKey, contentType: 'image/webp', sizeBytes: content.length } });
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => this.logger.warn('Could not remove a stored menu picture after a failed save.'));
      throw error;
    }
    return { imageId, url: staffImageUrl(imageId) };
  }

  // A picture of the location's menu (staff).
  async image(scope: PropertyScope, imageId: string): Promise<PrivateFile> {
    return this.readImage(await this.prisma.foodImage.findFirst({ where: { id: imageId, ...scope } }));
  }

  async readImage(row: { id: string; storageKey: string; contentType: string } | null): Promise<PrivateFile> {
    if (!row) throw new NotFoundException('Image not found.');
    const content = await this.storage.read(row.storageKey);
    if (!content) throw new NotFoundException('This image is no longer available.');
    return { fileName: `menu-${row.id}.webp`, contentType: row.contentType, content };
  }

  // ---- QR code ----

  // The location's QR code, made on first use.
  async qrView(scope: PropertyScope): Promise<RoomServiceQrView> {
    const qr = await this.ensureQr(scope);
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id: scope.locationId }, select: { name: true, business: { select: { name: true } } } });
    const path = roomServicePath(qr.token);
    return { name: qr.name, typeLabel: ROOM_SERVICE_QR_TYPE_LABEL, url: `${this.webOrigin.replace(/\/$/, '')}${path}`, path, outletId: qr.outletId, isActive: qr.isActive, hotelName: propertyLabel(location.business.name, location.name), businessName: location.business.name, locationName: location.name };
  }

  async saveQr(scope: PropertyScope, dto: SaveRoomServiceQrDto, actor: AuditActor): Promise<RoomServiceQrView> {
    const qr = await this.ensureQr(scope);
    if (dto.outletId) await this.findOutlet(scope, dto.outletId);
    await this.prisma.roomServiceQr.update({
      where: { id: qr.id },
      data: { ...(dto.name !== undefined ? { name: dto.name } : {}), ...(dto.outletId !== undefined ? { outletId: dto.outletId } : {}), ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}) },
    });
    await this.record(scope, actor, 'restaurant.qr_updated', 'RoomServiceQr', qr.id, { name: dto.name, outletId: dto.outletId, isActive: dto.isActive });
    return this.qrView(scope);
  }

  private async ensureQr(scope: PropertyScope) {
    const found = await this.prisma.roomServiceQr.findUnique({ where: { locationId: scope.locationId } });
    if (found) return found;
    return this.prisma.roomServiceQr.upsert({ where: { locationId: scope.locationId }, create: { ...scope, token: newQrToken(), name: ROOM_SERVICE_QR_DEFAULT_NAME }, update: {} });
  }

  // ---- Helpers ----

  private itemData(dto: SaveFoodItemDto) {
    const price = new Prisma.Decimal(dto.price);
    if (price.gt(FOOD_ITEM_MAX_PRICE)) throw new BadRequestException([`The price can be at most ${FOOD_ITEM_MAX_PRICE.toLocaleString('en-IN')}.`]);
    return {
      categoryId: dto.categoryId,
      name: dto.name,
      description: dto.description ?? null,
      imageId: dto.imageId ?? null,
      price,
      taxRatePercent: new Prisma.Decimal(dto.taxRatePercent || '0'),
      foodType: dto.foodType,
      prepMinutes: dto.prepMinutes ?? null,
      isAvailable: dto.isAvailable ?? true,
      isActive: dto.isActive ?? true,
      allowInstructions: dto.allowInstructions ?? true,
      sortOrder: dto.sortOrder ?? 0,
    };
  }

  private async findOutlet(scope: PropertyScope, id: string) {
    const row = await this.prisma.restaurantOutlet.findFirst({ where: { id, ...scope } });
    if (!row) throw new NotFoundException('Restaurant outlet not found.');
    return row;
  }

  private async findCategory(scope: PropertyScope, id: string) {
    const row = await this.prisma.foodCategory.findFirst({ where: { id, ...scope } });
    if (!row) throw new NotFoundException('Food category not found.');
    return row;
  }

  private async findItem(scope: PropertyScope, id: string) {
    const row = await this.prisma.foodItem.findFirst({ where: { id, ...scope } });
    if (!row) throw new NotFoundException('Food item not found.');
    return row;
  }

  private async assertImage(scope: PropertyScope, imageId: string | null | undefined): Promise<void> {
    if (!imageId) return;
    if (!(await this.prisma.foodImage.count({ where: { id: imageId, ...scope } }))) throw new BadRequestException(['The picture is not available any more. Upload it again.']);
  }

  private record(scope: PropertyScope, actor: AuditActor, action: string, entityType: string, entityId: string, metadata: Record<string, unknown>) {
    return this.audit.record({ ...actor, ...scope, action, entityType, entityId, metadata: metadata as Prisma.InputJsonValue });
  }
}
