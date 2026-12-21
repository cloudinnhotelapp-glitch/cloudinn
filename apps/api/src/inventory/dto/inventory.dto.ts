// Request bodies and queries of the inventory endpoints (owner request 2026-11-20). Names are trimmed; counts are whole
// numbers that can never be negative.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, NotEquals, ValidateIf } from 'class-validator';
import { INVENTORY_ITEM_TYPES, INVENTORY_MAX_PER_ADULT, INVENTORY_MAX_QUANTITY, INVENTORY_MAX_STOCK, type InventoryItemType } from '@hms/shared';

// Trims text values.
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Trims text and turns an empty value into null.
const trimOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

const NAME_MESSAGE = 'Enter the item name.';
const STOCK_MESSAGE = `Enter a whole number from 0 to ${INVENTORY_MAX_STOCK.toLocaleString('en-IN')}.`;
const PER_ADULT_MESSAGE = `Used per adult: enter a whole number from 0 to ${INVENTORY_MAX_PER_ADULT}.`;
const TYPE_MESSAGE = 'Choose Consumable or Reusable.';

// Search and type filter of the inventory list.
export class InventoryListQueryDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: INVENTORY_ITEM_TYPES })
  @IsOptional()
  @IsIn(INVENTORY_ITEM_TYPES)
  itemType?: InventoryItemType;
}

// A new inventory item.
export class CreateInventoryItemDto {
  @ApiProperty({ maxLength: 100 })
  @Transform(trim)
  @IsString({ message: NAME_MESSAGE })
  @MinLength(1, { message: NAME_MESSAGE })
  @MaxLength(100, { message: 'The item name can have at most 100 characters.' })
  name!: string;

  @ApiProperty({ minimum: 0, maximum: INVENTORY_MAX_STOCK })
  @IsInt({ message: `Stock count: ${STOCK_MESSAGE}` })
  @Min(0, { message: `Stock count: ${STOCK_MESSAGE}` })
  @Max(INVENTORY_MAX_STOCK, { message: `Stock count: ${STOCK_MESSAGE}` })
  stockCount!: number;

  @ApiProperty({ enum: INVENTORY_ITEM_TYPES })
  @IsIn(INVENTORY_ITEM_TYPES, { message: TYPE_MESSAGE })
  itemType!: InventoryItemType;

  @ApiPropertyOptional({ minimum: 0, nullable: true, description: 'At or below this count the item shows as Low Stock' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `Minimum stock: ${STOCK_MESSAGE}` })
  @Min(0, { message: `Minimum stock: ${STOCK_MESSAGE}` })
  @Max(INVENTORY_MAX_STOCK, { message: `Minimum stock: ${STOCK_MESSAGE}` })
  minimumStock?: number | null;

  @ApiPropertyOptional({ minimum: 0, maximum: INVENTORY_MAX_PER_ADULT, nullable: true, description: 'Consumables: how many checkout takes out of stock per adult; empty = 1, 0 = recorded by hand only' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: PER_ADULT_MESSAGE })
  @Min(0, { message: PER_ADULT_MESSAGE })
  @Max(INVENTORY_MAX_PER_ADULT, { message: PER_ADULT_MESSAGE })
  quantityPerAdult?: number | null;
}

// Changes to an item; a changed stock count is recorded in the stock history.
export class UpdateInventoryItemDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: NAME_MESSAGE })
  @MinLength(1, { message: NAME_MESSAGE })
  @MaxLength(100, { message: 'The item name can have at most 100 characters.' })
  name?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: INVENTORY_MAX_STOCK })
  @IsOptional()
  @IsInt({ message: `Stock count: ${STOCK_MESSAGE}` })
  @Min(0, { message: `Stock count: ${STOCK_MESSAGE}` })
  @Max(INVENTORY_MAX_STOCK, { message: `Stock count: ${STOCK_MESSAGE}` })
  stockCount?: number;

  @ApiPropertyOptional({ enum: INVENTORY_ITEM_TYPES })
  @IsOptional()
  @IsIn(INVENTORY_ITEM_TYPES, { message: TYPE_MESSAGE })
  itemType?: InventoryItemType;

  @ApiPropertyOptional({ minimum: 0, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `Minimum stock: ${STOCK_MESSAGE}` })
  @Min(0, { message: `Minimum stock: ${STOCK_MESSAGE}` })
  @Max(INVENTORY_MAX_STOCK, { message: `Minimum stock: ${STOCK_MESSAGE}` })
  minimumStock?: number | null;

  @ApiPropertyOptional({ minimum: 0, maximum: INVENTORY_MAX_PER_ADULT, nullable: true, description: 'Consumables: how many checkout takes out of stock per adult; empty = 1, 0 = recorded by hand only' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: PER_ADULT_MESSAGE })
  @Min(0, { message: PER_ADULT_MESSAGE })
  @Max(INVENTORY_MAX_PER_ADULT, { message: PER_ADULT_MESSAGE })
  quantityPerAdult?: number | null;

  @ApiPropertyOptional({ maxLength: 500, description: 'Why the stock count changed (kept in the stock history)' })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  reason?: string | null;
}

// A manual stock adjustment: either a change (+ received, - removed) or the counted stock, with a reason.
export class AdjustStockDto {
  @ApiPropertyOptional({ description: 'Amount to add (positive) or remove (negative)' })
  @ValidateIf((dto: AdjustStockDto) => dto.newStock === undefined)
  @IsInt({ message: 'Enter the amount to add or remove as a whole number.' })
  @NotEquals(0, { message: 'Enter an amount other than 0.' })
  @Min(-INVENTORY_MAX_STOCK)
  @Max(INVENTORY_MAX_STOCK)
  change?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: INVENTORY_MAX_STOCK, description: 'The counted stock' })
  @ValidateIf((dto: AdjustStockDto) => dto.change === undefined)
  @IsInt({ message: `New stock count: ${STOCK_MESSAGE}` })
  @Min(0, { message: `New stock count: ${STOCK_MESSAGE}` })
  @Max(INVENTORY_MAX_STOCK, { message: `New stock count: ${STOCK_MESSAGE}` })
  newStock?: number;

  @ApiProperty({ minLength: 3, maxLength: 500 })
  @Transform(trim)
  @IsString({ message: 'Enter a reason for the adjustment.' })
  @MinLength(3, { message: 'Enter a reason for the adjustment of at least 3 characters.' })
  @MaxLength(500)
  reason!: string;
}

// The quantity of a consumable item a guest actually used.
export class RecordConsumptionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Choose an item.' })
  itemId!: string;

  @ApiProperty({ minimum: 1, maximum: INVENTORY_MAX_QUANTITY })
  @IsInt({ message: 'Enter the quantity used as a whole number.' })
  @Min(1, { message: 'Enter a quantity of at least 1.' })
  @Max(INVENTORY_MAX_QUANTITY, { message: `Enter a quantity of at most ${INVENTORY_MAX_QUANTITY}.` })
  quantity!: number;
}
