// Request bodies for the Reseller Management System (owner request 2026-12-11): subscription pricing and billing (GST)
// settings, approving referrals into businesses, Add Location requests, location payments and renewals, and packages.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import {
  INVOICE_TAX_MODES,
  RESELLER_MAX_LOCATIONS,
  RESELLER_PACKAGE_STATUSES,
  RESELLER_PRICING_PERIODS,
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PERSON_MAX,
  type InvoiceTaxMode,
  type ResellerPackageStatus,
  type ResellerPricingPeriod,
  type SubscriptionCurrency,
  type SubscriptionPaymentMethod,
} from '@hms/shared';
import { trim, trimOrNull } from '../businesses/dto/business.dto.js';
import { moneyInput } from '../common/http/validation.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

// ───────────── Subscription pricing ─────────────

export class CreateSubscriptionPriceDto {
  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency!: SubscriptionCurrency;

  @ApiProperty({ enum: RESELLER_PRICING_PERIODS, description: 'Duration of one subscription period' })
  @IsIn(RESELLER_PRICING_PERIODS, { message: 'Choose the duration.' })
  plan!: ResellerPricingPeriod;

  @ApiProperty({ example: '6000.00' })
  @Transform(moneyInput)
  @Matches(MONEY, { message: 'The price per location must be a number with at most two decimals.' })
  pricePerLocation!: string;

  @ApiProperty({ example: '5000.00' })
  @Transform(moneyInput)
  @Matches(MONEY, { message: 'The renewal price must be a number with at most two decimals.' })
  renewalPricePerLocation!: string;

  @ApiProperty({ example: '2026-12-11' })
  @Matches(DATE_PATTERN, { message: 'The effective date must be a date (YYYY-MM-DD).' })
  @IsISO8601({ strict: true })
  effectiveFrom!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class SaveSubscriptionBillingDto {
  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency!: SubscriptionCurrency;

  @ApiProperty({ enum: RESELLER_PRICING_PERIODS })
  @IsIn(RESELLER_PRICING_PERIODS)
  defaultPlan!: ResellerPricingPeriod;

  @ApiProperty({ enum: INVOICE_TAX_MODES })
  @IsIn(INVOICE_TAX_MODES)
  taxMode!: InvoiceTaxMode;

  @ApiProperty({ example: '18' })
  @Transform(moneyInput)
  @Matches(PERCENT, { message: 'The GST percentage must be a number with at most two decimals.' })
  taxPercent!: string;
}

// ───────────── Approving referrals ─────────────

export class ApproveReferralDto {
  @ApiPropertyOptional({ maxLength: 2000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalRemarks?: string | null;

  @ApiPropertyOptional({ example: 'Asia/Kolkata', description: 'Time zone of the new locations (default Asia/Kolkata)' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/, { message: 'Choose a valid time zone such as Asia/Kolkata.' })
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ example: 'INR', description: 'Currency the new locations bill guests in (default INR)' })
  @Transform(upper)
  @IsOptional()
  @Matches(/^[A-Z]{3}$/, { message: 'The currency must be a 3-letter code such as INR.' })
  currencyCode?: string;
}

// ───────────── Add Location requests ─────────────

export class NewLocationDto {
  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter each location name.' })
  @MaxLength(120)
  name!: string;
}

export class SubmitLocationRequestDto {
  @ApiProperty({ type: [NewLocationDto] })
  @IsArray({ message: 'Add the new locations.' })
  @ArrayMinSize(1, { message: 'Add at least one location.' })
  @ArrayMaxSize(RESELLER_MAX_LOCATIONS, { message: `Add at most ${RESELLER_MAX_LOCATIONS} locations.` })
  @ValidateNested({ each: true })
  @Type(() => NewLocationDto)
  locations!: NewLocationDto[];

  @ApiProperty({ enum: RESELLER_PRICING_PERIODS })
  @IsIn(RESELLER_PRICING_PERIODS, { message: 'Choose the duration.' })
  plan!: ResellerPricingPeriod;

  /** The total shown (incl. GST); refused if the price changed since. */
  @ApiProperty({ example: '14160.00' })
  @Transform(moneyInput)
  @Matches(MONEY, { message: 'The quoted total is not valid.' })
  quotedTotal!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string | null;
}

export class RejectLocationRequestDto {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the reason.' })
  @MaxLength(500)
  reason!: string;
}

// ───────────── Location payments and renewals ─────────────

export class RecordLocationPaymentDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Choose at least one location to pay for.' })
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  subscriptionIds!: string[];

  @ApiProperty({ example: '2026-12-11' })
  @Matches(DATE_PATTERN, { message: 'The payment date must be a date (YYYY-MM-DD).' })
  @IsISO8601({ strict: true })
  paymentDate!: string;

  @ApiProperty({ enum: SUBSCRIPTION_PAYMENT_METHODS })
  @IsIn(SUBSCRIPTION_PAYMENT_METHODS)
  method!: SubscriptionPaymentMethod;

  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string | null;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ example: 'Tini', description: 'Who received the payment' })
  @Transform(trim)
  @IsString({ message: 'Enter who received the payment.' })
  @MinLength(2, { message: 'Enter who received the payment (at least 2 characters).' })
  @MaxLength(SUBSCRIPTION_PERSON_MAX)
  receivedBy!: string;
}

export class CreateLocationSubscriptionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  locationId!: string;

  @ApiProperty({ enum: RESELLER_PRICING_PERIODS })
  @IsIn(RESELLER_PRICING_PERIODS, { message: 'Choose the duration.' })
  plan!: ResellerPricingPeriod;
}

// ───────────── Packages ─────────────

export class SaveResellerPackageDto {
  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the package name.' })
  @MaxLength(120)
  name!: string;

  @ApiProperty({ minimum: 1, maximum: 10000, description: 'Location units (5, 10, 20, 50 or a custom number)' })
  @Type(() => Number)
  @IsInt({ message: 'Units must be a whole number.' })
  @Min(1, { message: 'A package needs at least 1 unit.' })
  @Max(10000, { message: 'A package can have at most 10000 units.' })
  units!: number;

  @ApiProperty({ example: '50000.00' })
  @Transform(moneyInput)
  @Matches(MONEY, { message: 'The price must be a number with at most two decimals.' })
  price!: string;

  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency!: SubscriptionCurrency;

  @ApiProperty({ enum: RESELLER_PRICING_PERIODS, description: 'How long each location subscription from one unit lasts' })
  @IsIn(RESELLER_PRICING_PERIODS, { message: 'Choose the duration.' })
  plan!: ResellerPricingPeriod;

  @ApiProperty({ minimum: 1, maximum: 3650, description: 'Days after purchase during which units can be used' })
  @Type(() => Number)
  @IsInt({ message: 'Validity must be a whole number of days.' })
  @Min(1, { message: 'Validity must be at least 1 day.' })
  @Max(3650, { message: 'Validity can be at most 3650 days.' })
  validityDays!: number;

  @ApiProperty({ description: 'Locations activated from a unit earn the reseller commission' })
  @IsBoolean()
  commissionEnabled!: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiProperty({ enum: RESELLER_PACKAGE_STATUSES })
  @IsIn(RESELLER_PACKAGE_STATUSES)
  status!: ResellerPackageStatus;
}

export class AssignResellerPackageDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Choose a package.' })
  packageId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Choose a reseller.' })
  resellerId!: string;

  @ApiProperty({ example: '2026-12-11' })
  @Matches(DATE_PATTERN, { message: 'The purchase date must be a date (YYYY-MM-DD).' })
  @IsISO8601({ strict: true })
  purchaseDate!: string;

  @ApiProperty({ enum: SUBSCRIPTION_PAYMENT_METHODS })
  @IsIn(SUBSCRIPTION_PAYMENT_METHODS)
  paymentMethod!: SubscriptionPaymentMethod;

  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string | null;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class CancelPackagePurchaseDto {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the reason.' })
  @MaxLength(500)
  reason!: string;
}

export class AllocatePackageUnitDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Choose a package.' })
  purchaseId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Choose a location.' })
  locationId!: string;
}
