// Request bodies and queries of the QR room service endpoints (owner request 2026-12-24). Text is trimmed; money is a
// decimal string with at most 2 decimals; quantities are whole numbers.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { FOOD_ORDER_MAX_LINES, FOOD_ORDER_MAX_QUANTITY, FOOD_ORDER_STATUSES, FOOD_PREP_MAX_MINUTES, FOOD_TYPES, type FoodOrderStatus, type FoodType } from '@hms/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);
const MONEY = /^\d{1,6}(\.\d{1,2})?$/;

// ---- Outlets ----

export class SaveOutletDto {
  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString({ message: 'Enter the outlet name.' })
  @MinLength(1, { message: 'Enter the outlet name.' })
  @MaxLength(120, { message: 'The outlet name can have at most 120 characters.' })
  name!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500, { message: 'The description can have at most 500 characters.' })
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt({ message: 'Display order: enter a whole number.' })
  @Min(0, { message: 'Display order: enter a whole number from 0 to 9999.' })
  @Max(9999, { message: 'Display order: enter a whole number from 0 to 9999.' })
  sortOrder?: number;
}

// ---- Categories ----

export class SaveCategoryDto extends SaveOutletDto {
  @ApiProperty()
  @IsUUID('all', { message: 'Choose the outlet.' })
  outletId!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID('all', { message: 'The picture is not available any more. Upload it again.' })
  imageId?: string | null;
}

// ---- Items ----

export class SaveFoodItemDto {
  @ApiProperty()
  @IsUUID('all', { message: 'Choose the category.' })
  categoryId!: string;

  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString({ message: 'Enter the item name.' })
  @MinLength(1, { message: 'Enter the item name.' })
  @MaxLength(120, { message: 'The item name can have at most 120 characters.' })
  name!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500, { message: 'The description can have at most 500 characters.' })
  description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID('all', { message: 'The picture is not available any more. Upload it again.' })
  imageId?: string | null;

  @ApiProperty({ example: '120.00' })
  @Transform(trim)
  @IsString({ message: 'Enter the price.' })
  @Matches(MONEY, { message: 'Enter the price, for example 120 or 120.50.' })
  price!: string;

  @ApiPropertyOptional({ example: '5', description: 'Tax in percent (0 = no tax)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^\d{1,2}(\.\d{1,2})?$|^100$/, { message: 'Tax: enter a percentage from 0 to 100.' })
  taxRatePercent?: string;

  @ApiProperty({ enum: FOOD_TYPES })
  @IsIn(FOOD_TYPES, { message: 'Choose Veg or Non-Veg.' })
  foodType!: FoodType;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt({ message: `Preparation time: enter minutes from 1 to ${FOOD_PREP_MAX_MINUTES}.` })
  @Min(1, { message: `Preparation time: enter minutes from 1 to ${FOOD_PREP_MAX_MINUTES}.` })
  @Max(FOOD_PREP_MAX_MINUTES, { message: `Preparation time: enter minutes from 1 to ${FOOD_PREP_MAX_MINUTES}.` })
  prepMinutes?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowInstructions?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt({ message: 'Display order: enter a whole number.' })
  @Min(0, { message: 'Display order: enter a whole number from 0 to 9999.' })
  @Max(9999, { message: 'Display order: enter a whole number from 0 to 9999.' })
  sortOrder?: number;
}

export class SetAvailabilityDto {
  @ApiProperty()
  @IsBoolean()
  isAvailable!: boolean;
}

// ---- QR code ----

export class SaveRoomServiceQrDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Enter the QR code name.' })
  @MaxLength(120, { message: 'The QR code name can have at most 120 characters.' })
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID('all', { message: 'Choose the restaurant outlet.' })
  outletId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ---- Staff order actions ----

export class FoodOrderActionDto {
  @ApiProperty({ enum: ['accept', 'reject', 'preparing', 'ready', 'delivered', 'cancel'] })
  @IsIn(['accept', 'reject', 'preparing', 'ready', 'delivered', 'cancel'], { message: 'Choose what to do with the order.' })
  action!: 'accept' | 'reject' | 'preparing' | 'ready' | 'delivered' | 'cancel';

  @ApiPropertyOptional({ maxLength: 300, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(300, { message: 'The reason can have at most 300 characters.' })
  reason?: string | null;
}

export class FoodOrdersQueryDto {
  @ApiPropertyOptional({ example: '2026-12-24' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Choose a date.' })
  date?: string;

  @ApiPropertyOptional({ enum: FOOD_ORDER_STATUSES })
  @IsOptional()
  @IsIn(FOOD_ORDER_STATUSES)
  status?: FoodOrderStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  room?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  outletId?: string;
}

// ---- Guest ----

export class VerifyRoomDto {
  @ApiProperty({ maxLength: 20 })
  @Transform(trim)
  @IsString({ message: 'Enter your room number.' })
  @MinLength(1, { message: 'Enter your room number.' })
  @MaxLength(20, { message: 'Enter your room number.' })
  roomNumber!: string;

  @ApiProperty({ description: 'Last 4 digits of the mobile number given at check-in, or the guest\'s last name when no mobile was given' })
  @Transform(trim)
  @IsString({ message: 'Enter the last 4 digits of your mobile number.' })
  @MinLength(2, { message: 'Enter the last 4 digits of your mobile number.' })
  @MaxLength(60, { message: 'Enter the last 4 digits of your mobile number.' })
  verification!: string;
}

export class OrderLineDto {
  @ApiProperty()
  @IsUUID('all', { message: 'An item of your order is no longer on the menu.' })
  itemId!: string;

  @ApiProperty({ minimum: 1, maximum: FOOD_ORDER_MAX_QUANTITY })
  @IsInt({ message: `Quantity: from 1 to ${FOOD_ORDER_MAX_QUANTITY}.` })
  @Min(1, { message: `Quantity: from 1 to ${FOOD_ORDER_MAX_QUANTITY}.` })
  @Max(FOOD_ORDER_MAX_QUANTITY, { message: `Quantity: from 1 to ${FOOD_ORDER_MAX_QUANTITY}.` })
  quantity!: number;

  @ApiPropertyOptional({ maxLength: 300, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(300, { message: 'Special instructions can have at most 300 characters.' })
  instructions?: string | null;
}

export class PlaceOrderDto {
  @ApiProperty({ type: [OrderLineDto] })
  @ValidateNested({ each: true })
  @Type(() => OrderLineDto)
  @ArrayMinSize(1, { message: 'Add at least one item to your order.' })
  @ArrayMaxSize(FOOD_ORDER_MAX_LINES, { message: `An order can have at most ${FOOD_ORDER_MAX_LINES} items.` })
  items!: OrderLineDto[];

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500, { message: 'The note can have at most 500 characters.' })
  notes?: string | null;
}
