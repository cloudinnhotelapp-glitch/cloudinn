// Request bodies and filters for partner expenses (owner request 2026-12-09), validated before reaching the service.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsISO8601, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import {
  PARTNER_EXPENSE_DESCRIPTION_MAX,
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PERSON_MAX,
  type SubscriptionCurrency,
  type SubscriptionPaymentMethod,
} from '@hms/shared';
import { trim, trimOrNull } from '../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../common/http/pagination.js';

// A calendar date, YYYY-MM-DD.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// A new expense, or every value of an edited one.
export class PartnerExpenseDto {
  @ApiProperty({ example: '2026-12-09' })
  @Matches(DATE_PATTERN, { message: 'Enter the expense date.' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid expense date.' })
  expenseDate!: string;

  @ApiProperty({ example: 'Server for December' })
  @Transform(trim)
  @IsString({ message: 'Enter what the expense was for.' })
  @Matches(/\S/, { message: 'Enter what the expense was for.' })
  @MaxLength(PARTNER_EXPENSE_DESCRIPTION_MAX, { message: `The description can be at most ${PARTNER_EXPENSE_DESCRIPTION_MAX} characters.` })
  description!: string;

  @ApiProperty({ example: '1500.00', description: 'Greater than zero, at most two decimals' })
  @Transform(trim)
  @IsString({ message: 'Enter the amount.' })
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'Enter the amount as a number with at most two decimals.' })
  amount!: string;

  @ApiProperty({ enum: SUBSCRIPTION_CURRENCIES })
  @IsIn(SUBSCRIPTION_CURRENCIES, { message: 'Choose a currency.' })
  currency!: SubscriptionCurrency;

  @ApiProperty({ example: 'Tini', description: 'The partner who paid it (typed in, 2–60 characters)' })
  @Transform(trim)
  @IsString({ message: 'Enter who paid it.' })
  @MinLength(2, { message: 'Enter who paid it (at least 2 characters).' })
  @MaxLength(SUBSCRIPTION_PERSON_MAX, { message: `Who paid it can be at most ${SUBSCRIPTION_PERSON_MAX} characters.` })
  paidBy!: string;

  @ApiProperty({ enum: SUBSCRIPTION_PAYMENT_METHODS })
  @IsIn(SUBSCRIPTION_PAYMENT_METHODS, { message: 'Choose how it was paid.' })
  method!: SubscriptionPaymentMethod;

  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'The reference can be at most 120 characters.' })
  referenceNumber?: string | null;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'The notes can be at most 1000 characters.' })
  notes?: string | null;
}

// The period of the partner summary (both dates included; either may be left out).
export class PartnerPeriodQueryDto {
  @ApiPropertyOptional({ example: '2026-04-01' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'from must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ example: '2027-03-31' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'to must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  to?: string;
}

// Filters of the expense list.
export class PartnerExpenseListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-04-01' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'from must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ example: '2027-03-31' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'to must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({ description: 'Only expenses this partner paid (name, ignoring capitals and extra spaces)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(SUBSCRIPTION_PERSON_MAX)
  partner?: string | null;

  @ApiPropertyOptional({ description: 'Description, reference, or notes' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}
