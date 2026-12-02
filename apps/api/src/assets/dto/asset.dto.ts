// Request bodies and queries of the hotel asset endpoints (owner request 2026-11-30). Text is trimmed and empty text
// becomes null; the price is a string with up to 2 decimals; dates are "YYYY-MM-DD".
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, registerDecorator, type ValidationArguments } from 'class-validator';
import {
  ASSET_CATEGORIES,
  ASSET_COVERAGE_STATES,
  ASSET_COVERAGE_TYPES,
  ASSET_DOCUMENT_KINDS,
  ASSET_STATUSES,
  type AssetCategory,
  type AssetCoverageState,
  type AssetCoverageType,
  type AssetDocumentKind,
  type AssetStatus,
} from '@hms/shared';
import { trimOrNull } from '../../businesses/dto/business.dto.js';
import { MONEY_PATTERN, moneyInput } from '../../common/http/validation.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 -]{5,19}$/;

// Required text with one clear message: missing (or too short), too long, or not in the expected form.
function RequiredText(rule: { min: number; max: number; missing: string; tooLong?: string; pattern?: RegExp; invalid?: string }) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'requiredText',
      target: object.constructor,
      propertyName,
      validator: {
        validate: (value: unknown) => typeof value === 'string' && value.length >= rule.min && value.length <= rule.max && (!rule.pattern || rule.pattern.test(value)),
        defaultMessage: (args?: ValidationArguments) => {
          const value = args?.value;
          if (typeof value !== 'string' || value.length < rule.min) return rule.missing;
          if (value.length > rule.max) return rule.tooLong ?? rule.invalid ?? rule.missing;
          return rule.invalid ?? rule.missing;
        },
      },
    });
}

// A new asset, or all the values of an edited one.
export class AssetDto {
  @ApiProperty({ minLength: 2, maxLength: 120, example: 'Split AC 1.5 ton' })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the item name (2 to 120 characters).' })
  @MaxLength(120, { message: 'Enter the item name (2 to 120 characters).' })
  name!: string;

  @ApiProperty({ enum: ASSET_CATEGORIES })
  @IsIn(ASSET_CATEGORIES, { message: 'Choose the kind of item.' })
  category!: AssetCategory;

  @ApiPropertyOptional({ maxLength: 80, nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Brand: at most 80 characters.' })
  brand?: string | null;

  @ApiPropertyOptional({ maxLength: 80, nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Model: at most 80 characters.' })
  model?: string | null;

  @ApiPropertyOptional({ maxLength: 80, nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Serial number: at most 80 characters.' })
  serialNumber?: string | null;

  @ApiPropertyOptional({ maxLength: 40, nullable: true, description: 'The hotel’s own label or tag number' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(40, { message: 'Asset tag: at most 40 characters.' })
  assetTag?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'The room the item is in' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsUUID('all', { message: 'Choose a room from the list.' })
  roomId?: string | null;

  @ApiPropertyOptional({ maxLength: 120, nullable: true, description: 'Where it is when not in a room (Lobby, Kitchen)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'Location in the hotel: at most 120 characters.' })
  placement?: string | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 10000, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Quantity: enter a whole number from 1 to 10000.' })
  @Min(1, { message: 'Quantity: enter a whole number from 1 to 10000.' })
  @Max(10000, { message: 'Quantity: enter a whole number from 1 to 10000.' })
  quantity?: number;

  @ApiPropertyOptional({ enum: ASSET_STATUSES, default: 'IN_USE' })
  @IsOptional()
  @IsIn(ASSET_STATUSES, { message: 'Choose the condition of the item.' })
  status?: AssetStatus;

  // Shop / vendor name, phone and address are required (owner request 2026-12-01 "make shop details mandatory").
  @ApiProperty({ maxLength: 120, description: 'Shop or vendor name' })
  @Transform(trimOrNull)
  @RequiredText({ min: 2, max: 120, missing: 'Enter the shop / vendor name.', tooLong: 'Shop / vendor name: at most 120 characters.' })
  vendorName!: string;

  @ApiProperty({ example: '+91 98450 11223' })
  @Transform(trimOrNull)
  @RequiredText({ min: 1, max: 40, missing: 'Enter the shop / vendor phone number.', pattern: PHONE_PATTERN, invalid: 'Shop / vendor phone: enter a valid phone number (digits, spaces, dashes, optional +).' })
  vendorPhone!: string;

  @ApiProperty({ maxLength: 300 })
  @Transform(trimOrNull)
  @RequiredText({ min: 2, max: 300, missing: 'Enter the shop / vendor address.', tooLong: 'Shop / vendor address: at most 300 characters.' })
  vendorAddress!: string;

  @ApiPropertyOptional({ maxLength: 60, nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'Invoice / bill number: at most 60 characters.' })
  invoiceNumber?: string | null;

  @ApiPropertyOptional({ example: '2026-11-30', nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Choose a valid purchase date.' })
  purchaseDate?: string | null;

  @ApiPropertyOptional({ example: '32500.00', nullable: true, description: 'Total price paid' })
  @Transform((params) => (params.value === '' || params.value === null ? null : moneyInput(params)))
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: 'Purchase price: enter an amount with up to 2 decimals, for example 32500.00.' })
  purchasePrice?: string | null;

  @ApiPropertyOptional({ enum: ASSET_COVERAGE_TYPES, nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @IsIn(ASSET_COVERAGE_TYPES, { message: 'Choose Warranty or Guarantee.' })
  coverageType?: AssetCoverageType | null;

  @ApiPropertyOptional({ example: '2027-11-29', nullable: true })
  @Transform(trimOrNull)
  @ValidateIf((o: AssetDto) => o.coverageEndsOn !== null && o.coverageEndsOn !== undefined)
  @Matches(DATE_PATTERN, { message: 'Choose a valid warranty / guarantee end date.' })
  coverageEndsOn?: string | null;

  @ApiPropertyOptional({ maxLength: 200, nullable: true, description: 'Service centre or technician to call' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Service contact: at most 200 characters.' })
  serviceContact?: string | null;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Notes: at most 1000 characters.' })
  notes?: string | null;
}

// List filters.
export class AssetListQueryDto {
  @ApiPropertyOptional({ description: 'Name, brand, model, serial number, tag, shop, invoice, or room number' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ASSET_CATEGORIES })
  @IsOptional()
  @IsIn(ASSET_CATEGORIES)
  category?: AssetCategory;

  @ApiPropertyOptional({ enum: ASSET_STATUSES })
  @IsOptional()
  @IsIn(ASSET_STATUSES)
  status?: AssetStatus;

  @ApiPropertyOptional({ enum: ASSET_COVERAGE_STATES })
  @IsOptional()
  @IsIn(ASSET_COVERAGE_STATES)
  coverage?: AssetCoverageState;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

// Text field sent with a document upload (the file arrives as the multipart field "file").
export class UploadAssetDocumentDto {
  @ApiProperty({ enum: ASSET_DOCUMENT_KINDS })
  @IsIn(ASSET_DOCUMENT_KINDS, { message: 'Choose what the document is.' })
  kind!: AssetDocumentKind;
}
