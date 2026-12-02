// Request bodies and queries of the enquiry endpoints (owner request 2026-11-30). Text is trimmed and empty text becomes
// null; dates are "YYYY-MM-DD"; the quoted amount is a string with up to 2 decimals.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { ENQUIRY_ROOM_LINES_MAX, ENQUIRY_SOURCES, type EnquirySource } from '@hms/shared';
import { trimOrNull } from '../../businesses/dto/business.dto.js';
import { MONEY_PATTERN, moneyInput } from '../../common/http/validation.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 -]{5,19}$/;
// Empty text or null means "not given"; numbers stay numbers.
const optionalNumber = ({ value }: { value: unknown }) => (value === '' || value === null || value === undefined ? null : Number(value));

// One room type of an enquiry: rooms and nightly rate (owner request 2026-12-01).
export class EnquiryRoomLineDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Choose a room type from the list.' })
  roomTypeId!: string;

  @ApiProperty({ minimum: 1, maximum: 500 })
  @Transform(optionalNumber)
  @IsInt({ message: 'Rooms: enter a whole number from 1 to 500.' })
  @Min(1, { message: 'Rooms: enter a whole number from 1 to 500.' })
  @Max(500, { message: 'Rooms: enter a whole number from 1 to 500.' })
  rooms!: number;

  @ApiProperty({ example: '3000.00', description: 'Nightly rate per room' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: 'Rate: enter an amount with up to 2 decimals, for example 3000.00.' })
  rate!: string;
}

// A new enquiry, or all the values of an edited one.
export class EnquiryDto {
  @ApiProperty({ minLength: 2, maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the customer’s name (2 to 120 characters).' })
  @MaxLength(120, { message: 'Enter the customer’s name (2 to 120 characters).' })
  customerName!: string;

  @ApiProperty({ example: '+91 98450 11223', description: 'WhatsApp number, with the country code' })
  @Transform(trim)
  @Matches(PHONE_PATTERN, { message: 'Enter the customer’s mobile number (digits, spaces, dashes, optional +).' })
  phone!: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional({ enum: ENQUIRY_SOURCES, default: 'PHONE' })
  @IsOptional()
  @IsIn(ENQUIRY_SOURCES, { message: 'Choose how the customer enquired.' })
  source?: EnquirySource;

  @ApiPropertyOptional({ nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Choose a valid check-in date.' })
  checkInDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Choose a valid check-out date.' })
  checkOutDate?: string | null;

  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 500 })
  @Transform(optionalNumber)
  @IsOptional()
  @IsInt({ message: 'Rooms: enter a whole number from 1 to 500.' })
  @Min(1, { message: 'Rooms: enter a whole number from 1 to 500.' })
  @Max(500, { message: 'Rooms: enter a whole number from 1 to 500.' })
  rooms?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 2000 })
  @Transform(optionalNumber)
  @IsOptional()
  @IsInt({ message: 'Adults: enter a whole number from 1 to 2000.' })
  @Min(1, { message: 'Adults: enter a whole number from 1 to 2000.' })
  @Max(2000, { message: 'Adults: enter a whole number from 1 to 2000.' })
  adults?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, maximum: 2000 })
  @Transform(optionalNumber)
  @IsOptional()
  @IsInt({ message: 'Children: enter a whole number from 0 to 2000.' })
  @Min(0, { message: 'Children: enter a whole number from 0 to 2000.' })
  @Max(2000, { message: 'Children: enter a whole number from 0 to 2000.' })
  children?: number | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @Transform(trimOrNull)
  @IsOptional()
  @IsUUID('all', { message: 'Choose a room type from the list.' })
  roomTypeId?: string | null;

  @ApiPropertyOptional({ type: () => [EnquiryRoomLineDto], nullable: true, description: 'Room types asked for, each with rooms and a nightly rate (owner request 2026-12-01); replaces roomTypeId and rooms' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ENQUIRY_ROOM_LINES_MAX, { message: `List at most ${ENQUIRY_ROOM_LINES_MAX} room types.` })
  @ValidateNested({ each: true })
  @Type(() => EnquiryRoomLineDto)
  roomLines?: EnquiryRoomLineDto[] | null;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true, description: 'What the customer asked for' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Requirement: at most 1000 characters.' })
  requirement?: string | null;

  @ApiPropertyOptional({ example: '4500.00', nullable: true })
  @Transform((params) => (params.value === '' || params.value === null ? null : moneyInput(params)))
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: 'Quoted amount: enter an amount with up to 2 decimals, for example 4500.00.' })
  quotedAmount?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Reminder date; left out: 3 days after the enquiry (new enquiries); null: no reminder' })
  @Transform(trimOrNull)
  @ValidateIf((o: EnquiryDto) => o.remindOn !== null && o.remindOn !== undefined)
  @Matches(DATE_PATTERN, { message: 'Choose a valid reminder date.' })
  remindOn?: string | null;
}

// List filters.
export class EnquiryListQueryDto {
  @ApiPropertyOptional({ enum: ['active', 'due', 'booked', 'closed', 'all'], default: 'active' })
  @IsOptional()
  @IsIn(['active', 'due', 'booked', 'closed', 'all'])
  view?: 'active' | 'due' | 'booked' | 'closed' | 'all';

  @ApiPropertyOptional({ description: 'Customer name, phone, email, or requirement' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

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

// A follow-up: sent on WhatsApp, optionally with the next reminder.
export class FollowUpDto {
  @ApiPropertyOptional({ nullable: true, description: 'Remind again on this date; null or left out: no further reminder' })
  @Transform(trimOrNull)
  @ValidateIf((o: FollowUpDto) => o.remindAgainOn !== null && o.remindAgainOn !== undefined)
  @Matches(DATE_PATTERN, { message: 'Choose a valid date for the next reminder.' })
  remindAgainOn?: string | null;
}

// A status change.
export class EnquiryStatusDto {
  @ApiProperty({ enum: ['OPEN', 'BOOKED', 'CLOSED'] })
  @IsIn(['OPEN', 'BOOKED', 'CLOSED'], { message: 'Choose Open, Booked, or Closed.' })
  status!: 'OPEN' | 'BOOKED' | 'CLOSED';
}
