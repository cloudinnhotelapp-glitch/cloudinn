// Request bodies of the Food & Services endpoints (owner request 2026-11-20). Which fields a charge needs depends on its
// type and is checked by the service: a restaurant bill needs the restaurant name and amount; a food order or service
// needs a description (the service name) and amount. Amounts are strings with up to 2 decimals (never floats).
import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { SERVICE_CHARGE_MAX_QUANTITY, STAY_SERVICE_CHARGE_TYPES, type StayServiceChargeType } from '@hms/shared';
import { DATE_PATTERN } from '../../availability/dto/availability.dto.js';
import { MONEY_PATTERN, moneyInput } from '../../common/http/validation.js';

// Trims text and folds runs of spaces; an empty value becomes null.
const cleanText = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') || null : value);
// Treats an empty amount as not given.
const optionalMoney = ({ value }: { value: unknown }) => {
  const money = moneyInput({ value });
  return money === '' ? null : money;
};

const AMOUNT_MESSAGE = 'Enter the amount as a number above 0 with up to 2 decimals, for example 180.00.';

// A new Food & Services charge.
export class CreateStayServiceChargeDto {
  @ApiProperty({ enum: STAY_SERVICE_CHARGE_TYPES })
  @IsIn(STAY_SERVICE_CHARGE_TYPES, { message: 'Choose Restaurant bill, Food order, or Service.' })
  type!: StayServiceChargeType;

  @ApiPropertyOptional({ maxLength: 120, description: 'Restaurant bills: the restaurant' })
  @IsOptional()
  @Transform(cleanText)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120, { message: 'The restaurant name can have at most 120 characters.' })
  restaurantName?: string | null;

  @ApiPropertyOptional({ maxLength: 40, description: "Restaurant bills: the restaurant's own bill number" })
  @IsOptional()
  @Transform(cleanText)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40, { message: 'The bill number can have at most 40 characters.' })
  billNumber?: string | null;

  @ApiPropertyOptional({ example: '2026-11-20', description: 'Restaurant bills: the date on the bill' })
  @IsOptional()
  @Transform(cleanText)
  @ValidateIf((_, value) => value !== null)
  @Matches(DATE_PATTERN, { message: 'Enter the bill date as a date.' })
  billDate?: string | null;

  @ApiPropertyOptional({ maxLength: 200, description: 'What was served or the service name' })
  @IsOptional()
  @Transform(cleanText)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MinLength(2, { message: 'The description needs at least 2 characters.' })
  @MaxLength(200, { message: 'The description can have at most 200 characters.' })
  description?: string | null;

  @ApiPropertyOptional({ minimum: 1, maximum: SERVICE_CHARGE_MAX_QUANTITY, default: 1, description: 'Food orders and services: how many' })
  @IsOptional()
  @IsInt({ message: 'Enter the quantity as a whole number.' })
  @Min(1, { message: 'Enter a quantity of at least 1.' })
  @Max(SERVICE_CHARGE_MAX_QUANTITY, { message: `Enter a quantity of at most ${SERVICE_CHARGE_MAX_QUANTITY}.` })
  quantity?: number;

  @ApiProperty({ example: '180.00', description: 'Restaurant bills: the amount before tax. Food orders and services: the price of one' })
  @Transform(moneyInput)
  @IsString({ message: AMOUNT_MESSAGE })
  @Matches(MONEY_PATTERN, { message: AMOUNT_MESSAGE })
  amount!: string;

  @ApiPropertyOptional({ example: '9.00', description: "Restaurant bills: the restaurant's tax" })
  @IsOptional()
  @Transform(optionalMoney)
  @ValidateIf((_, value) => value !== null)
  @Matches(MONEY_PATTERN, { message: 'Enter the tax as a number with up to 2 decimals, or leave it empty.' })
  tax?: string | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(cleanText)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500, { message: 'Notes can have at most 500 characters.' })
  notes?: string | null;
}

// Changes to an unpaid charge (its type stays).
export class UpdateStayServiceChargeDto extends PartialType(OmitType(CreateStayServiceChargeDto, ['type'] as const)) {}

// Voiding a charge, with the reason kept.
export class VoidStayServiceChargeDto {
  @ApiProperty({ minLength: 3, maxLength: 500 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Enter a reason for voiding the charge.' })
  @MinLength(3, { message: 'Enter a reason for voiding the charge of at least 3 characters.' })
  @MaxLength(500)
  reason!: string;
}
