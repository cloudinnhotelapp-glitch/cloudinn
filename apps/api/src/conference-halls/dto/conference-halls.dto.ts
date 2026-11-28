// Request bodies and queries of the conference hall endpoints (owner request 2026-11-27). Text is trimmed; amounts are
// strings with up to 2 decimals; times are "HH:mm" (hotel time); dates are YYYY-MM-DD.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { HALL_BOOKING_STATUSES, HALL_MAX_CAPACITY, HALL_RATE_TYPES, type HallBookingStatus, type HallRateType } from '@hms/shared';
import { MONEY_PATTERN, moneyInput } from '../../common/http/validation.js';

// Trims text values.
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Trims text and turns an empty value into null.
const trimOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const HALL_NAME_MESSAGE = 'Enter the hall name (2 to 80 characters).';
const CAPACITY_MESSAGE = `Seats must be a whole number from 1 to ${HALL_MAX_CAPACITY.toLocaleString('en-IN')}.`;
const money = (label: string) => `${label}: enter an amount of 0 or more with up to 2 decimals, for example 2500.00.`;

// A new conference hall.
export class CreateConferenceHallDto {
  @ApiProperty({ minLength: 2, maxLength: 80 })
  @Transform(trim)
  @IsString({ message: HALL_NAME_MESSAGE })
  @MinLength(2, { message: HALL_NAME_MESSAGE })
  @MaxLength(80, { message: HALL_NAME_MESSAGE })
  name!: string;

  @ApiProperty({ minimum: 1, maximum: HALL_MAX_CAPACITY })
  @IsInt({ message: CAPACITY_MESSAGE })
  @Min(1, { message: CAPACITY_MESSAGE })
  @Max(HALL_MAX_CAPACITY, { message: CAPACITY_MESSAGE })
  capacity!: number;

  @ApiProperty({ example: '1500.00' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: money('Hourly rate') })
  hourlyRate!: string;

  @ApiProperty({ example: '5000.00' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: money('Half-day rate') })
  halfDayRate!: string;

  @ApiProperty({ example: '9000.00' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: money('Full-day rate') })
  fullDayRate!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500, { message: 'Notes can have at most 500 characters.' })
  notes?: string | null;
}

// Changes to a conference hall (any of the fields).
export class UpdateConferenceHallDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 80 })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: HALL_NAME_MESSAGE })
  @MinLength(2, { message: HALL_NAME_MESSAGE })
  @MaxLength(80, { message: HALL_NAME_MESSAGE })
  name?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: HALL_MAX_CAPACITY })
  @IsOptional()
  @IsInt({ message: CAPACITY_MESSAGE })
  @Min(1, { message: CAPACITY_MESSAGE })
  @Max(HALL_MAX_CAPACITY, { message: CAPACITY_MESSAGE })
  capacity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: money('Hourly rate') })
  hourlyRate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: money('Half-day rate') })
  halfDayRate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: money('Full-day rate') })
  fullDayRate?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500, { message: 'Notes can have at most 500 characters.' })
  notes?: string | null;
}

// Filters of the bookings list.
export class HallBookingListQueryDto {
  @ApiPropertyOptional({ description: 'First hotel date (YYYY-MM-DD)' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'From: enter a date as YYYY-MM-DD.' })
  from?: string;

  @ApiPropertyOptional({ description: 'Last hotel date (YYYY-MM-DD)' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'To: enter a date as YYYY-MM-DD.' })
  to?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Choose a hall.' })
  hallId?: string;

  @ApiPropertyOptional({ enum: HALL_BOOKING_STATUSES })
  @IsOptional()
  @IsIn(HALL_BOOKING_STATUSES)
  status?: HallBookingStatus;

  @ApiPropertyOptional({ maxLength: 100, description: 'Guest, company, phone, or booking number' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
}

// The fields of a booking that can be set when booking and when editing.
class HallBookingFieldsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Choose a hall.' })
  hallId!: string;

  @ApiProperty({ example: '2026-12-05' })
  @Matches(DATE_PATTERN, { message: 'Enter the date as YYYY-MM-DD.' })
  date!: string;

  @ApiProperty({ example: '09:00' })
  @Matches(TIME_PATTERN, { message: 'Enter the start time as HH:mm, for example 09:00.' })
  startTime!: string;

  @ApiProperty({ example: '13:00' })
  @Matches(TIME_PATTERN, { message: 'Enter the end time as HH:mm, for example 13:00.' })
  endTime!: string;

  @ApiProperty({ enum: HALL_RATE_TYPES })
  @IsIn(HALL_RATE_TYPES, { message: 'Choose Hourly, Half day, or Full day.' })
  rateType!: HallRateType;

  @ApiProperty({ minLength: 2, maxLength: 120 })
  @Transform(trim)
  @IsString({ message: 'Enter the guest name.' })
  @MinLength(2, { message: 'Enter the guest name (at least 2 characters).' })
  @MaxLength(120, { message: 'The guest name can have at most 120 characters.' })
  guestName!: string;

  @ApiPropertyOptional({ maxLength: 160, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(160, { message: 'The company name can have at most 160 characters.' })
  companyName?: string | null;

  @ApiProperty({ example: '+91 98450 12345' })
  @Transform(trim)
  @IsString({ message: 'Enter the phone number.' })
  @Matches(/^\+?[0-9][0-9 ()-]{5,24}$/, { message: 'Enter a valid phone number (digits, spaces, and dashes).' })
  phone!: string;

  @ApiProperty({ minimum: 1, maximum: HALL_MAX_CAPACITY })
  @IsInt({ message: 'Enter the number of attendees as a whole number.' })
  @Min(1, { message: 'Enter at least 1 attendee.' })
  @Max(HALL_MAX_CAPACITY, { message: `Enter at most ${HALL_MAX_CAPACITY} attendees.` })
  attendees!: number;

  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(200, { message: 'The purpose can have at most 200 characters.' })
  purpose?: string | null;

  @ApiProperty({ example: '5000.00', description: 'Hall charge before tax' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: money('Amount') })
  amount!: string;

  @ApiPropertyOptional({ example: '1000.00', description: 'Advance paid' })
  @IsOptional()
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: money('Advance paid') })
  paidAmount?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500, { message: 'Notes can have at most 500 characters.' })
  notes?: string | null;
}

// A new booking.
export class CreateHallBookingDto extends HallBookingFieldsDto {}

// Changes to a confirmed booking (all fields are sent again).
export class UpdateHallBookingDto extends HallBookingFieldsDto {}

// Marks a booking completed, with what has been paid in all.
export class CompleteHallBookingDto {
  @ApiProperty({ example: '5900.00', description: 'Amount paid in all' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: money('Amount paid') })
  paidAmount!: string;
}

// Cancels a booking with a reason.
export class CancelHallBookingDto {
  @ApiProperty({ minLength: 3, maxLength: 500 })
  @Transform(trim)
  @IsString({ message: 'Enter a reason for cancelling.' })
  @MinLength(3, { message: 'Enter a reason for cancelling of at least 3 characters.' })
  @MaxLength(500)
  reason!: string;
}
