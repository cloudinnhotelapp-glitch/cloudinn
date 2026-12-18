// Request bodies and filters for Reseller Management (owner request 2026-12-07), validated before reaching the services.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import {
  CONSOLE_NOTIFICATION_TOPICS,
  RESELLER_APPLICATION_STATUSES,
  RESELLER_COMMISSION_BASES,
  RESELLER_COMMISSION_STATUSES,
  RESELLER_COMMISSION_TYPES,
  RESELLER_COUPON_STATUSES,
  RESELLER_MAX_LOCATION_ROOMS,
  RESELLER_MAX_LOCATIONS,
  RESELLER_PAYOUT_METHODS,
  RESELLER_PRICING_PERIODS,
  RESELLER_BULK_PACKAGE_UNITS,
  type ResellerBulkPackageUnits,
  RESELLER_STATUSES,
  RESELLER_TYPES,
  type ResellerType,
  RESELLER_TRANSACTION_TYPES,
  RESELLER_WITHDRAWAL_STATUSES,
  SUBSCRIPTION_CURRENCIES,
  type ResellerApplicationStatus,
  type ResellerCommissionBasis,
  type ResellerCommissionStatus,
  type ResellerCommissionType,
  type ResellerCouponStatus,
  type ResellerPayoutMethod,
  type ResellerPricingPeriod,
  type ResellerStatus,
  type ResellerTransactionType,
  type ResellerWithdrawalStatus,
  type SubscriptionCurrency,
  type ConsoleNotificationTopic,
} from '@hms/shared';
import { trim, trimOrNull } from '../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../common/http/pagination.js';
import { moneyInput } from '../common/http/validation.js';
import { PASSWORD_MAX_LENGTH } from '../auth/password/password-policy.js';

// A money value that may be left empty (sent as null).
const moneyInputOrNull = ({ value }: { value: unknown }) => {
  const v = moneyInput({ value });
  return v === '' ? null : v;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const SIGNED_MONEY = /^-?\d{1,10}(\.\d{1,2})?$/;
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const signedMoney = ({ value }: { value: unknown }) => (typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim().replace(/,/g, '') : value);

// ───────────── Coupons ─────────────

export class SaveCouponDto {
  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter a coupon name of at least 2 characters.' })
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'CLOUDMYHOTEL100', description: '3–40 letters, digits, "-" or "_"; stored in capitals' })
  @Transform(upper)
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]{2,39}$/, { message: 'The coupon code must be 3–40 letters or digits (and - or _), starting with a letter or digit.' })
  code!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiProperty({ enum: RESELLER_COMMISSION_TYPES })
  @IsIn(RESELLER_COMMISSION_TYPES)
  commissionType!: ResellerCommissionType;

  @ApiProperty({ example: '10', description: 'An amount (fixed) or a percentage' })
  @Transform(moneyInput)
  @Matches(MONEY, { message: 'The commission value must be a number with at most two decimals.' })
  commissionValue!: string;

  @ApiPropertyOptional({ enum: SUBSCRIPTION_CURRENCIES, description: 'Currency of a fixed commission' })
  @IsOptional()
  @IsIn(SUBSCRIPTION_CURRENCIES)
  fixedCurrency?: SubscriptionCurrency | null;

  @ApiProperty({ enum: RESELLER_COMMISSION_BASES })
  @IsIn(RESELLER_COMMISSION_BASES)
  commissionBasis!: ResellerCommissionBasis;

  // Owner request 2026-12-10: renewals earn their own value (10% by default); empty means the same as commissionValue.
  @ApiPropertyOptional({ example: '10', nullable: true, description: 'Value earned on renewal payments (every-payment coupons only); null = the same as commissionValue' })
  @Transform(moneyInputOrNull)
  @IsOptional()
  @Matches(MONEY, { message: 'The renewal commission must be a number with at most two decimals.' })
  renewalCommissionValue?: string | null;

  @ApiProperty({ example: '2026-12-07' })
  @Matches(DATE_PATTERN, { message: 'The start date must be a date (YYYY-MM-DD).' })
  @IsISO8601({ strict: true })
  startDate!: string;

  @ApiPropertyOptional({ example: '2027-03-31' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'The expiry date must be a date (YYYY-MM-DD).' })
  @IsISO8601({ strict: true })
  expiryDate?: string | null;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Maximum usage must be a whole number.' })
  @Min(1, { message: 'Maximum usage must be at least 1.' })
  @Max(1_000_000)
  maxUsage?: number | null;

  @ApiProperty({ enum: RESELLER_COUPON_STATUSES })
  @IsIn(RESELLER_COUPON_STATUSES)
  status!: ResellerCouponStatus;

  // The reseller the coupon belongs to (owner request 2026-12-11); fixed once the coupon has referrals.
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('all', { message: 'Choose a reseller.' })
  resellerId?: string | null;
}

export class CouponListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: RESELLER_COUPON_STATUSES })
  @IsOptional()
  @IsIn(RESELLER_COUPON_STATUSES)
  status?: ResellerCouponStatus;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}

// ───────────── Applications ─────────────

// A business referral, from the public form or the reseller app.
// One location of the referred business with its room count (owner request 2026-12-07).
export class ResellerLocationDto {
  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter each location name.' })
  @MaxLength(120)
  name!: string;

  // Optional since pricing is per location (owner request 2026-12-11); kept for information.
  @ApiPropertyOptional({ minimum: 1, maximum: RESELLER_MAX_LOCATION_ROOMS })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Enter the number of rooms as a whole number.' })
  @Min(1, { message: 'Each location needs at least 1 room.' })
  @Max(RESELLER_MAX_LOCATION_ROOMS, { message: `A location can have at most ${RESELLER_MAX_LOCATION_ROOMS} rooms.` })
  rooms?: number;
}

export class SubmitApplicationDto {
  @ApiProperty()
  @Transform(upper)
  @IsString()
  @MinLength(3, { message: 'Enter the coupon code.' })
  @MaxLength(40)
  couponCode!: string;

  @ApiProperty({ maxLength: 160 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the business or hotel name.' })
  @MaxLength(160)
  businessName!: string;

  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the owner or contact person.' })
  @MaxLength(120)
  contactName!: string;

  @ApiProperty()
  @Transform(lower)
  @IsEmail({}, { message: 'Enter a valid business email.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @Matches(/^\+?[0-9][0-9\s().-]{5,38}$/, { message: 'Enter a valid business phone number.' })
  phone!: string;

  // Country and city are no longer asked on the form (owner request 2026-12-07); kept optional so older clients still work.
  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string | null;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(5, { message: 'Enter the business address.' })
  @MaxLength(500)
  address!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string | null;

  @ApiProperty({ type: [ResellerLocationDto] })
  @IsArray({ message: 'Add the business locations with their room counts.' })
  @ArrayMinSize(1, { message: 'Add at least one location with its room count.' })
  @ArrayMaxSize(RESELLER_MAX_LOCATIONS, { message: `Add at most ${RESELLER_MAX_LOCATIONS} locations.` })
  @ValidateNested({ each: true })
  @Type(() => ResellerLocationDto)
  locations!: ResellerLocationDto[];

  // The duration chosen on the form (owner request 2026-12-11); the billing settings' default when not sent.
  @ApiPropertyOptional({ enum: RESELLER_PRICING_PERIODS })
  @IsOptional()
  @IsIn(RESELLER_PRICING_PERIODS, { message: 'Choose the duration.' })
  plan?: ResellerPricingPeriod;

  /** The total shown on the form (incl. GST); the referral is refused if the price changed since. */
  @ApiProperty({ example: '12000.00' })
  @Transform(moneyInput)
  @Matches(MONEY, { message: 'The quoted amount is not valid.' })
  quotedAmount!: string;
}

// The package price of referred businesses (owner request 2026-12-07).
export class SaveResellerPricingDto {
  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency!: SubscriptionCurrency;

  @ApiProperty({ enum: RESELLER_PRICING_PERIODS })
  @IsIn(RESELLER_PRICING_PERIODS, { message: 'Choose the billing period.' })
  billingPeriod!: ResellerPricingPeriod;

  @ApiProperty({ example: 12, description: 'Rooms included in the package price' })
  @Type(() => Number)
  @IsInt({ message: 'Enter the package rooms as a whole number.' })
  @Min(1, { message: 'The package must include at least 1 room.' })
  @Max(RESELLER_MAX_LOCATION_ROOMS)
  packageRooms!: number;

  @ApiProperty({ example: '12000' })
  @Transform(moneyInput)
  @Matches(MONEY, { message: 'The package price must be a number with at most two decimals.' })
  packagePrice!: string;

  @ApiProperty({ example: '900', description: 'Price of each room above the package rooms' })
  @Transform(moneyInput)
  @Matches(MONEY, { message: 'The price per extra room must be a number with at most two decimals.' })
  extraRoomPrice!: string;

  // Owner request 2026-12-10: bulk packages shown on the reseller landing page; a package left out or null has no price.
  @ApiPropertyOptional({ type: () => [BulkPackagePriceDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(RESELLER_BULK_PACKAGE_UNITS.length)
  @ValidateNested({ each: true })
  @Type(() => BulkPackagePriceDto)
  bulkPackages?: BulkPackagePriceDto[];

  @ApiPropertyOptional({ example: '+91 98470 12345', nullable: true, description: 'Phone for the Call and WhatsApp buttons of the reseller landing page' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9][0-9\s()-]{5,24}$/, { message: 'Enter a valid contact phone number.' })
  contactPhone?: string | null;
}

export class BulkPackagePriceDto {
  @ApiProperty({ enum: RESELLER_BULK_PACKAGE_UNITS })
  @IsIn(RESELLER_BULK_PACKAGE_UNITS as unknown as number[], { message: 'Bulk packages are of 5, 10, 20, or 50 units.' })
  units!: ResellerBulkPackageUnits;

  @ApiPropertyOptional({ example: '50000', nullable: true })
  @Transform(moneyInputOrNull)
  @IsOptional()
  @Matches(MONEY, { message: 'A bulk package price must be a number with at most two decimals.' })
  price?: string | null;
}

export class ApplicationListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: RESELLER_APPLICATION_STATUSES })
  @IsOptional()
  @IsIn(RESELLER_APPLICATION_STATUSES)
  status?: ResellerApplicationStatus;

  @ApiPropertyOptional({ description: 'Business, contact, email, phone, or coupon code' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}

export class ReviewApplicationDto {
  @ApiPropertyOptional({ description: 'Internal remarks (never shown to the reseller)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalRemarks?: string | null;
}

export class RejectApplicationDto extends ReviewApplicationDto {
  @ApiProperty({ description: 'Shown to the reseller' })
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Enter the reason for rejecting (at least 3 characters).' })
  @MaxLength(500)
  reason!: string;
}

export class LinkBusinessDto {
  @ApiProperty({ description: 'The CloudMyHotel business this referral became' })
  @IsUUID()
  businessId!: string;

  @ApiPropertyOptional({ description: 'The reseller earning the commission, when the application has none yet' })
  @IsOptional()
  @IsUUID()
  resellerId?: string;
}

// ───────────── Accounts ─────────────

export class CreateResellerAccountDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the reseller name.' })
  @MaxLength(120)
  name!: string;

  @ApiProperty()
  @Transform(lower)
  @IsEmail({}, { message: 'Enter a valid email.' })
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9][0-9\s().-]{5,38}$/, { message: 'Enter a valid phone number.' })
  phone?: string | null;

  @ApiProperty({ description: '3–60 lowercase letters, digits, ".", "_" or "-"' })
  @Transform(lower)
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9._-]{2,59}$/, { message: 'The username must be 3–60 letters or digits (and . _ or -), starting with a letter or digit.' })
  username!: string;

  @ApiProperty({ enum: RESELLER_STATUSES })
  @IsIn(RESELLER_STATUSES)
  status!: ResellerStatus;

  @ApiPropertyOptional({ enum: RESELLER_TYPES, description: 'SINGLE: one business; BULK: many businesses (default BULK)' })
  @IsOptional()
  @IsIn(RESELLER_TYPES, { message: 'Choose Single business or Bulk.' })
  type?: ResellerType;

  // The password chosen by the Super Admin (owner request 2026-12-07: no temporary password, no forced change); the
  // password policy is checked in the service.
  @ApiProperty({ format: 'password' })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}

// A new password set by the Super Admin.
export class SetResellerPasswordDto {
  @ApiProperty({ format: 'password' })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}

export class UpdateResellerAccountDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the reseller name.' })
  @MaxLength(120)
  name!: string;

  @ApiProperty()
  @Transform(lower)
  @IsEmail({}, { message: 'Enter a valid email.' })
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9][0-9\s().-]{5,38}$/, { message: 'Enter a valid phone number.' })
  phone?: string | null;

  @ApiProperty({ enum: RESELLER_STATUSES })
  @IsIn(RESELLER_STATUSES)
  status!: ResellerStatus;

  @ApiPropertyOptional({ enum: RESELLER_TYPES, description: 'SINGLE: one business; BULK: many businesses (default BULK)' })
  @IsOptional()
  @IsIn(RESELLER_TYPES, { message: 'Choose Single business or Bulk.' })
  type?: ResellerType;
}

export class AccountListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: RESELLER_STATUSES })
  @IsOptional()
  @IsIn(RESELLER_STATUSES)
  status?: ResellerStatus;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}

// What a reseller may change in their own profile.
export class UpdateOwnProfileDto {
  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9][0-9\s().-]{5,38}$/, { message: 'Enter a valid phone number.' })
  phone?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional({ description: 'Bank or UPI details for payouts' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  payoutDetails?: string | null;
}

// ───────────── Money ─────────────

export class CommissionListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: RESELLER_COMMISSION_STATUSES })
  @IsOptional()
  @IsIn(RESELLER_COMMISSION_STATUSES)
  status?: ResellerCommissionStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  resellerId?: string;

  @ApiPropertyOptional({ enum: SUBSCRIPTION_CURRENCIES })
  @IsOptional()
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency?: SubscriptionCurrency;

  @ApiPropertyOptional({ description: 'Business or reseller name' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}

export class TransactionListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: RESELLER_TRANSACTION_TYPES })
  @IsOptional()
  @IsIn(RESELLER_TRANSACTION_TYPES)
  type?: ResellerTransactionType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  resellerId?: string;

  @ApiPropertyOptional({ enum: SUBSCRIPTION_CURRENCIES })
  @IsOptional()
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency?: SubscriptionCurrency;

  @ApiPropertyOptional({ description: 'Transaction number, business, or reseller name' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}

export class WithdrawalListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: RESELLER_WITHDRAWAL_STATUSES })
  @IsOptional()
  @IsIn(RESELLER_WITHDRAWAL_STATUSES)
  status?: ResellerWithdrawalStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  resellerId?: string;

  @ApiPropertyOptional({ description: 'Reseller name' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}

export class RequestWithdrawalDto {
  @ApiProperty({ example: '1500.00' })
  @Transform(moneyInput)
  @Matches(MONEY, { message: 'The amount must be a number with at most two decimals.' })
  amount!: string;

  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency!: SubscriptionCurrency;

  @ApiProperty({ enum: RESELLER_PAYOUT_METHODS })
  @IsIn(RESELLER_PAYOUT_METHODS)
  method!: ResellerPayoutMethod;

  @ApiProperty({ description: 'Bank account or UPI details' })
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Enter the payment details (bank account or UPI ID).' })
  @MaxLength(1000)
  paymentDetails!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string | null;
}

// Payout details when the Super Admin marks a commission paid (owner request 2026-12-11).
export class MarkCommissionPaidDto {
  @ApiProperty({ enum: RESELLER_PAYOUT_METHODS })
  @IsIn(RESELLER_PAYOUT_METHODS, { message: 'Choose how it was paid.' })
  method!: ResellerPayoutMethod;

  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the payment reference.' })
  @MaxLength(120)
  reference!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class RejectWithdrawalDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Enter the reason for rejecting (at least 3 characters).' })
  @MaxLength(500)
  reason!: string;
}

export class PayWithdrawalDto {
  @ApiProperty({ description: 'Bank or UPI transaction reference' })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the payment reference.' })
  @MaxLength(120)
  paymentReference!: string;
}

export class ManualAdjustmentDto {
  @ApiProperty()
  @IsUUID()
  resellerId!: string;

  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency!: SubscriptionCurrency;

  @ApiProperty({ example: '-250.00', description: 'Added to (or, when negative, taken from) the available balance' })
  @Transform(signedMoney)
  @Matches(SIGNED_MONEY, { message: 'The amount must be a number with at most two decimals (negative to deduct).' })
  amount!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Enter the reason (at least 3 characters).' })
  @MaxLength(500)
  reason!: string;
}

export class RefundPaymentDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Enter the reason for the refund (at least 3 characters).' })
  @MaxLength(500)
  reason!: string;
}

// The topic of the console notifications (owner request 2026-12-09: a header button per topic); none means all.
export class ConsoleNotificationQueryDto {
  @ApiPropertyOptional({ enum: CONSOLE_NOTIFICATION_TOPICS })
  @IsOptional()
  @IsIn(CONSOLE_NOTIFICATION_TOPICS)
  topic?: ConsoleNotificationTopic;
}
