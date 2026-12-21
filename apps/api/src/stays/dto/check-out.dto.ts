// Request bodies and filters for checkout (Phase 6.6), validated before reaching the service. Only additional charges
// (description and amount), the payments actually received, and a reason for leaving a balance come from the client:
// nights, rates, tax, totals, earlier payments, and balances are always worked out on the server.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { trimOrNull } from '../../businesses/dto/business.dto.js';
import { MONEY_MESSAGE, MONEY_PATTERN, moneyInput } from '../../common/http/validation.js';
import { MAX_EXTRA_HOURS } from '@hms/shared';
import { MAX_ADDITIONAL_CHARGES } from '../../billing/billing-rules.js';
import { CheckInPaymentDto, MAX_CHECK_IN_PAYMENTS } from './check-in.dto.js';

// A YYYY-MM-DD date in the check-out list's filter (from the year 2000).
const FILTER_DATE = /^2\d{3}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

// One additional charge added at checkout (taxable like room charges).
export class AdditionalChargeDto {
  @ApiProperty({ maxLength: 200, example: 'Laundry' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value))
  @IsString()
  @MinLength(2, { message: 'Describe each additional charge (at least 2 characters).' })
  @MaxLength(200)
  description!: string;

  @ApiProperty({ example: '350.00' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: `amount ${MONEY_MESSAGE}` })
  amount!: string;
}

// Extra hours past the check-out time (owner request 2026-11-30), with an optional discount on them.
export class ExtraHoursDto {
  @ApiProperty({ minimum: 1, maximum: MAX_EXTRA_HOURS, example: 2 })
  @Type(() => Number)
  @IsInt({ message: 'Extra hours must be a whole number.' })
  @Min(1, { message: 'Extra hours must be at least 1.' })
  @Max(MAX_EXTRA_HOURS, { message: `Extra hours can be at most ${MAX_EXTRA_HOURS}.` })
  hours!: number;

  @ApiProperty({ example: '300.00' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: `ratePerHour ${MONEY_MESSAGE}` })
  ratePerHour!: string;

  @ApiPropertyOptional({ example: '100.00', description: 'Discount on the extra-hour charge; never more than it' })
  @IsOptional()
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: `discount ${MONEY_MESSAGE}` })
  discount?: string | null;
}

// The spin wheel discount the guest won, entered at checkout (owner request 2026-12-14 "just enter what win offer on
// checkout page"): a percentage or an amount off the room charges, before tax.
export class SpinDiscountDto {
  @ApiProperty({ enum: ['PERCENT_DISCOUNT', 'AMOUNT_DISCOUNT'] })
  @IsIn(['PERCENT_DISCOUNT', 'AMOUNT_DISCOUNT'], { message: 'Choose a percentage or an amount for the spin wheel discount.' })
  kind!: 'PERCENT_DISCOUNT' | 'AMOUNT_DISCOUNT';

  @ApiProperty({ example: '10.00', description: 'The percentage (up to 100) or the amount' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: `Spin wheel discount ${MONEY_MESSAGE}` })
  value!: string;
}

// Checking one stay out.
export class CheckOutDto {
  @ApiPropertyOptional({ type: [AdditionalChargeDto], description: 'Extra charges for this room (needs billing.manage)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ADDITIONAL_CHARGES)
  @ValidateNested({ each: true })
  @Type(() => AdditionalChargeDto)
  additionalCharges?: AdditionalChargeDto[];

  @ApiPropertyOptional({ type: ExtraHoursDto, description: 'Extra hours past the check-out time, with an optional discount (needs billing.manage)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => ExtraHoursDto)
  extraHours?: ExtraHoursDto;

  @ApiPropertyOptional({ type: [CheckInPaymentDto], description: 'Payments received now (needs payments.record); never more than the balance' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CHECK_IN_PAYMENTS)
  @ValidateNested({ each: true })
  @Type(() => CheckInPaymentDto)
  payments?: CheckInPaymentDto[];

  @ApiPropertyOptional({ minLength: 5, maxLength: 500, description: 'Admins and Managers only: why the guest leaves with an unpaid balance (audited)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(5, { message: 'Enter a reason of at least 5 characters for leaving a balance unpaid.' })
  @MaxLength(500)
  outstandingReason?: string | null;

  @ApiPropertyOptional({ description: 'Removed 2026-12-10: true is refused (every room is billed with GST); false or absent bills with GST' })
  @IsOptional()
  @IsBoolean()
  withoutGst?: boolean;

  @ApiPropertyOptional({ minLength: 3, maxLength: 200, description: 'Why the stay is billed without GST (audited)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(3, { message: 'Enter a reason for billing without GST (at least 3 characters).' })
  @MaxLength(200)
  withoutGstReason?: string | null;

  @ApiPropertyOptional({ description: 'The guest agreed to a WhatsApp message with the review link and feedback offer: creates the feedback invitation (owner request 2026-12-06)' })
  @IsOptional()
  @IsBoolean()
  feedbackInvite?: boolean;

  @ApiPropertyOptional({ example: 'CI-7KQ4M9XP', description: 'A spin wheel reward to use on this bill; the server checks it and works out the discount (owner request 2026-12-06)' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() || null : value))
  @IsOptional()
  @IsString()
  @MaxLength(20)
  rewardCode?: string | null;

  @ApiPropertyOptional({ type: SpinDiscountDto, description: 'The spin wheel discount the guest won, entered by staff (not with rewardCode); needs billing.manage' })
  @IsOptional()
  @ValidateNested()
  @Type(() => SpinDiscountDto)
  spinDiscount?: SpinDiscountDto | null;
}

// Search for stays to check out.
export class InHouseQueryDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Guest name, reservation number, room number, or GRC number' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

// The checked-out list (owner request 2026-11-29): search and page.
export class CheckedOutQueryDto extends InHouseQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01', description: 'Checked out on or after this date (hotel time)' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(FILTER_DATE, { message: 'Choose a valid From date.' })
  from?: string | null;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Checked out on or before this date (hotel time)' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(FILTER_DATE, { message: 'Choose a valid To date.' })
  to?: string | null;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
