// Request bodies and queries of the Business Referral & Cashback Program (owner request 2026-12-12), validated before they
// reach the service.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import {
  BUSINESS_REFERRAL_STATUSES,
  REFERRAL_ADJUSTMENT_TYPES,
  REFERRAL_OFFER_TYPES,
  REFERRAL_REWARD_TYPES,
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_PLANS,
  type BusinessReferralStatus,
  type ReferralAdjustmentType,
  type ReferralOfferType,
  type ReferralRewardType,
  type SubscriptionCurrency,
  type SubscriptionPlan,
} from '@hms/shared';
import { PaginationQueryDto } from '../common/http/pagination.js';

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const moneyText = ({ value }: { value: unknown }) => (typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : value);
// Whole-number fields: an empty value means none; numbers are kept as numbers.
const intOrNull = ({ value }: { value: unknown }) => (value === '' || value === undefined ? null : value);
const emptyToNull = ({ value }: { value: unknown }) => (value === '' || value === undefined ? null : typeof value === 'number' ? String(value) : value);

export class UpdateReferralProgramDto {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;

  @ApiProperty({ enum: REFERRAL_REWARD_TYPES })
  @IsIn(REFERRAL_REWARD_TYPES, { message: 'Choose a fixed or percentage cashback.' })
  cashbackType!: ReferralRewardType;

  @ApiProperty({ example: '500.00' })
  @Transform(moneyText)
  @Matches(MONEY, { message: 'Cashback: enter an amount or percentage with at most two decimals.' })
  cashbackValue!: string;

  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  cashbackCurrency!: SubscriptionCurrency;

  @ApiPropertyOptional({ nullable: true, description: 'The most a percentage cashback can be' })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Matches(MONEY, { message: 'Cashback limit: enter an amount with at most two decimals, or leave it empty.' })
  cashbackMaxAmount?: string | null;

  @ApiProperty({ enum: REFERRAL_OFFER_TYPES })
  @IsIn(REFERRAL_OFFER_TYPES, { message: 'Choose the joining offer.' })
  offerType!: ReferralOfferType;

  @ApiProperty({ example: '10', description: 'Amount, percentage, or free days' })
  @Transform(moneyText)
  @Matches(MONEY, { message: 'Joining offer: enter a number with at most two decimals.' })
  offerValue!: string;

  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  offerCurrency!: SubscriptionCurrency;

  @ApiProperty({ minimum: 1, maximum: 120 })
  @Type(() => Number)
  @IsInt({ message: 'Minimum subscription: enter whole months.' })
  @Min(1, { message: 'Minimum subscription: enter 1 to 120 months.' })
  @Max(120, { message: 'Minimum subscription: enter 1 to 120 months.' })
  minTermMonths!: number;

  @ApiProperty({ enum: SUBSCRIPTION_PLANS, isArray: true, description: 'Empty: every plan' })
  @IsArray()
  @ArrayMaxSize(SUBSCRIPTION_PLANS.length)
  @IsIn(SUBSCRIPTION_PLANS, { each: true })
  eligiblePlans!: SubscriptionPlan[];

  @ApiPropertyOptional({ nullable: true })
  @Transform(emptyToNull)
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Matches(MONEY, { message: 'Minimum payment: enter an amount with at most two decimals, or leave it empty.' })
  minPaymentAmount?: string | null;

  @ApiProperty()
  @IsBoolean()
  requireApproval!: boolean;

  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 3650 })
  @Transform(intOrNull)
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt({ message: 'Cashback expiry: enter whole days.' })
  @Min(1, { message: 'Cashback expiry: enter 1 to 3650 days, or leave it empty.' })
  @Max(3650, { message: 'Cashback expiry: enter 1 to 3650 days, or leave it empty.' })
  cashbackExpiryDays?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 100000 })
  @Transform(intOrNull)
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt({ message: 'Referral limit: enter a whole number.' })
  @Min(1, { message: 'Referral limit: enter 1 or more, or leave it empty.' })
  @Max(100000)
  maxReferralsPerBusiness?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 3650 })
  @Transform(intOrNull)
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt({ message: 'Referral deadline: enter whole days.' })
  @Min(1, { message: 'Referral deadline: enter 1 to 3650 days, or leave it empty.' })
  @Max(3650, { message: 'Referral deadline: enter 1 to 3650 days, or leave it empty.' })
  referralValidityDays?: number | null;
}

export class ReferralListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BUSINESS_REFERRAL_STATUSES })
  @IsOptional()
  @IsIn(BUSINESS_REFERRAL_STATUSES)
  status?: BusinessReferralStatus;

  @ApiPropertyOptional({ enum: ['WAITING'], description: 'Only referrals whose cashback waits for approval' })
  @IsOptional()
  @IsIn(['WAITING'])
  cashback?: 'WAITING';

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class ReferralWalletListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  businessId?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class AdjustReferralWalletDto {
  @ApiProperty({ enum: REFERRAL_ADJUSTMENT_TYPES })
  @IsIn(REFERRAL_ADJUSTMENT_TYPES, { message: 'Choose add, deduct, or used for a subscription.' })
  type!: ReferralAdjustmentType;

  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency!: SubscriptionCurrency;

  @ApiProperty({ example: '250.00' })
  @Transform(moneyText)
  @Matches(MONEY, { message: 'Amount: enter an amount with at most two decimals.' })
  @Matches(/[1-9]/, { message: 'Amount: enter an amount above zero.' })
  amount!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Enter the reason (at least 3 characters).' })
  @MaxLength(500)
  reason!: string;
}

export class ReferralReasonDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Enter the reason (at least 3 characters).' })
  @MaxLength(500)
  reason!: string;
}

export class AttachReferralDto {
  @ApiProperty({ example: 'K7M2Q9RT' })
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  code!: string;
}
