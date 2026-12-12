// Request bodies and query parameters for Super Admin subscription management, validated before reaching the service.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDefined, IsIn, IsInt, IsISO8601, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import {
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_EXPIRY_WINDOWS,
  SUBSCRIPTION_FILTERS,
  SUBSCRIPTION_MAX_YEARS,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PERSON_MAX,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_STATUSES,
  type SubscriptionCurrency,
  type SubscriptionExpiryWindow,
  type SubscriptionFilter,
  type SubscriptionPaymentMethod,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from '@hms/shared';
import { trim, trimOrNull } from '../../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../../common/http/pagination.js';

// A calendar date, YYYY-MM-DD.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Payment received from the business.
export class SubscriptionPaymentDto {
  @ApiProperty({ example: '1500.00', description: 'Greater than zero, at most two decimals' })
  @Transform(trim)
  @IsString()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'amount must be a number with at most two decimals' })
  amount!: string;

  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES)
  currency!: SubscriptionCurrency;

  @ApiProperty({ example: '2026-12-04' })
  @Matches(DATE_PATTERN, { message: 'paymentDate must be a date (YYYY-MM-DD)' })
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

  @ApiProperty({ example: 'Tini', description: 'Who received the payment (typed in, 2–60 characters)' })
  @Transform(trim)
  @IsString({ message: 'Enter who received the payment.' })
  @MinLength(2, { message: 'Enter who received the payment (at least 2 characters).' })
  @MaxLength(SUBSCRIPTION_PERSON_MAX, { message: `Who received the payment can be at most ${SUBSCRIPTION_PERSON_MAX} characters.` })
  receivedBy!: string;
}

// The subscription period the payment is for.
export class SubscriptionPeriodDto {
  @ApiProperty({ enum: SUBSCRIPTION_PLANS })
  @IsIn(SUBSCRIPTION_PLANS)
  plan!: SubscriptionPlan;

  @ApiPropertyOptional({ minimum: 1, maximum: SUBSCRIPTION_MAX_YEARS, description: 'Whole years of a Yearly subscription (1 when left out); only for the Yearly plan' })
  @IsOptional()
  @IsInt({ message: 'The number of years must be a whole number.' })
  @Min(1, { message: 'The number of years must be at least 1.' })
  @Max(SUBSCRIPTION_MAX_YEARS, { message: `The number of years can be at most ${SUBSCRIPTION_MAX_YEARS}.` })
  termYears?: number | null;

  @ApiProperty({ example: '2026-12-04' })
  @Matches(DATE_PATTERN, { message: 'startDate must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  startDate!: string;

  @ApiProperty({ example: '2027-01-03' })
  @Matches(DATE_PATTERN, { message: 'endDate must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  endDate!: string;

  @ApiProperty({ enum: SUBSCRIPTION_STATUSES })
  @IsIn(SUBSCRIPTION_STATUSES)
  status!: SubscriptionStatus;

  @ApiProperty({ example: 'Ziyad', description: 'Who added the subscription (typed in, 2–60 characters)' })
  @Transform(trim)
  @IsString({ message: 'Enter who is adding this subscription.' })
  @MinLength(2, { message: 'Enter who is adding this subscription (at least 2 characters).' })
  @MaxLength(SUBSCRIPTION_PERSON_MAX, { message: `Who added the subscription can be at most ${SUBSCRIPTION_PERSON_MAX} characters.` })
  addedBy!: string;
}

// The Add Subscription form: payment and subscription, saved together.
export class CreateSubscriptionDto {
  @ApiProperty({ type: SubscriptionPaymentDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => SubscriptionPaymentDto)
  payment!: SubscriptionPaymentDto;

  @ApiProperty({ type: SubscriptionPeriodDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => SubscriptionPeriodDto)
  subscription!: SubscriptionPeriodDto;
}

// Edit Subscription (owner request 2026-12-06 "add edit option"): the plan and the dates of a recorded subscription. Its
// payments are not changed here; its status follows from the new dates (see SubscriptionsService.update).
export class UpdateSubscriptionDto {
  @ApiProperty({ enum: SUBSCRIPTION_PLANS })
  @IsIn(SUBSCRIPTION_PLANS)
  plan!: SubscriptionPlan;

  @ApiPropertyOptional({ minimum: 1, maximum: SUBSCRIPTION_MAX_YEARS, description: 'Whole years of a Yearly subscription (1 when left out); only for the Yearly plan' })
  @IsOptional()
  @IsInt({ message: 'The number of years must be a whole number.' })
  @Min(1, { message: 'The number of years must be at least 1.' })
  @Max(SUBSCRIPTION_MAX_YEARS, { message: `The number of years can be at most ${SUBSCRIPTION_MAX_YEARS}.` })
  termYears?: number | null;

  @ApiProperty({ example: '2026-12-04' })
  @Matches(DATE_PATTERN, { message: 'startDate must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  startDate!: string;

  @ApiProperty({ example: '2027-01-03' })
  @Matches(DATE_PATTERN, { message: 'endDate must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  endDate!: string;
}

// Optional reason when suspending a subscription.
export class SuspendSubscriptionDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason?: string | null;
}

// Filters for the subscription list.
export class ListSubscriptionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Business name, or the business ID (or its beginning)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;

  @ApiPropertyOptional({ enum: SUBSCRIPTION_FILTERS, default: 'ALL' })
  @IsOptional()
  @IsIn(SUBSCRIPTION_FILTERS)
  filter?: SubscriptionFilter;

  @ApiPropertyOptional({ enum: SUBSCRIPTION_EXPIRY_WINDOWS, default: 30, description: 'Days ahead the Upcoming Expiry filter looks' })
  @IsOptional()
  @Type(() => Number)
  @IsIn(SUBSCRIPTION_EXPIRY_WINDOWS)
  within?: SubscriptionExpiryWindow;
}
