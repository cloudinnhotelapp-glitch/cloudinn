// Request bodies and filters for reservations, validated before reaching the service. Rates, taxes, capacity, and
// availability are never taken from the client: only room IDs, extra beds, and (with permission) an agreed rate.
import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BOOKING_SOURCES, GROUP_LIMITS, GROUP_TYPES, type GroupType, HOURLY_MAX_HOURS, HOURLY_MIN_HOURS, PAYMENT_METHODS, RESERVATION_LIMITS, RESERVATION_STATUSES, type BookingSource, type PaymentMethod, type ReservationStatus } from '@hms/shared';
import { trimOrNull } from '../../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../../common/http/pagination.js';
import { MONEY_MESSAGE, MONEY_PATTERN, moneyInput } from '../../common/http/validation.js';
import { RoomAvailabilityQueryDto } from '../../availability/dto/availability.dto.js';
import { CreateGuestDto } from '../../guests/dto/guest.dto.js';

// "YYYY-MM-DD" dates and "HH:mm" times.
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
// A hotel-chosen reservation number: letters, digits, and - / _ . (stored in upper case).
const RESERVATION_NUMBER = /^[A-Z0-9][A-Z0-9/_.-]*$/;

// One room requested for the booking.
export class ReservationRoomInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomId!: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 10, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  extraBeds?: number;

  @ApiPropertyOptional({ example: '3200.00', description: 'Agreed nightly rate when it differs from the room’s standard rate (needs billing.rateOverride and a reason)' })
  @Transform(moneyInput)
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: `nightlyRate ${MONEY_MESSAGE}` })
  nightlyRate?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  rateOverrideReason?: string | null;
}

// An advance taken while booking (leave out when nothing was received).
export class AdvancePaymentDto {
  @ApiProperty({ example: '2000.00' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: `amount ${MONEY_MESSAGE}` })
  amount!: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  method!: PaymentMethod;

  @ApiPropertyOptional({ maxLength: 100, description: 'Card slip, UPI, or bank reference' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

// An hourly booking (owner request 2026-12-10): the start time on the check-in date and the hours (3 to 12). The
// check-out date is then the next day, and the expected times are the start and end of the hours.
export class HourlyBookingDto {
  @ApiProperty({ example: '14:00', description: 'Start time (hotel time) on the check-in date' })
  @Matches(TIME, { message: 'The start time must be a time (HH:mm).' })
  startTime!: string;

  @ApiProperty({ minimum: HOURLY_MIN_HOURS, maximum: HOURLY_MAX_HOURS })
  @Type(() => Number)
  @IsInt()
  @Min(HOURLY_MIN_HOURS, { message: `An hourly booking is at least ${HOURLY_MIN_HOURS} hours.` })
  @Max(HOURLY_MAX_HOURS, { message: `An hourly booking is at most ${HOURLY_MAX_HOURS} hours.` })
  hours!: number;
}

// Group details of a group reservation (owner request 2026-12-24: corporate bookings, tour groups, weddings, events, and
// family groups).
export class ReservationGroupDto {
  @ApiProperty({ maxLength: GROUP_LIMITS.nameMax, example: 'Sharma wedding' })
  @Transform(trimOrNull)
  @IsString({ message: 'Enter the group name.' })
  @MinLength(2, { message: 'The group name needs at least 2 characters.' })
  @MaxLength(GROUP_LIMITS.nameMax, { message: `The group name can be at most ${GROUP_LIMITS.nameMax} characters.` })
  name!: string;

  @ApiProperty({ enum: GROUP_TYPES })
  @IsIn(GROUP_TYPES, { message: 'Choose the group type.' })
  type!: GroupType;

  @ApiPropertyOptional({ maxLength: GROUP_LIMITS.companyMax, description: 'Company or organisation' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(GROUP_LIMITS.companyMax, { message: `The company name can be at most ${GROUP_LIMITS.companyMax} characters.` })
  company?: string | null;
}

// Fields shared by create and edit.
class ReservationFieldsDto {
  @ApiPropertyOptional({ type: HourlyBookingDto, nullable: true, description: 'Book by the hour instead of by the night' })
  @IsOptional()
  @ValidateNested()
  @Type(() => HourlyBookingDto)
  hourly?: HourlyBookingDto | null;

  @ApiProperty({ example: '2026-12-01' })
  @Matches(DATE, { message: 'checkInDate must be a date (YYYY-MM-DD)' })
  checkInDate!: string;

  @ApiProperty({ example: '2026-12-03' })
  @Matches(DATE, { message: 'checkOutDate must be a date (YYYY-MM-DD)' })
  checkOutDate!: string;

  @ApiPropertyOptional({ example: '14:00' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(TIME, { message: 'checkInTime must be a time (HH:mm)' })
  checkInTime?: string | null;

  @ApiPropertyOptional({ example: '11:00' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(TIME, { message: 'checkOutTime must be a time (HH:mm)' })
  checkOutTime?: string | null;

  @ApiProperty({ minimum: 1, maximum: RESERVATION_LIMITS.maxAdults })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RESERVATION_LIMITS.maxAdults)
  adults!: number;

  @ApiPropertyOptional({ minimum: 0, maximum: RESERVATION_LIMITS.maxChildren, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(RESERVATION_LIMITS.maxChildren)
  children?: number;

  @ApiProperty({ type: [ReservationRoomInputDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Choose at least one room.' })
  @ArrayMaxSize(RESERVATION_LIMITS.maxRooms)
  @ValidateNested({ each: true })
  @Type(() => ReservationRoomInputDto)
  rooms!: ReservationRoomInputDto[];

  @ApiPropertyOptional({ enum: BOOKING_SOURCES })
  @Transform(trimOrNull)
  @IsOptional()
  @IsIn(BOOKING_SOURCES)
  source?: BookingSource | null;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Special requests or notes' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

// New reservation: an existing guest (guestId) or a new one (guest), plus an optional advance payment.
export class CreateReservationDto extends ReservationFieldsDto {
  @ApiPropertyOptional({
    maxLength: 30,
    example: 'OTA-58213',
    description: 'Reservation number chosen by the hotel (for example an OTA or register number); leave out for the next automatic number',
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() || null : value))
  @IsOptional()
  @IsString()
  @MaxLength(30, { message: 'The reservation number can be at most 30 characters.' })
  @Matches(RESERVATION_NUMBER, { message: 'The reservation number can use letters, digits, and - / _ . only, starting with a letter or digit.' })
  reservationNumber?: string | null;

  @ApiPropertyOptional({ format: 'uuid', description: 'Existing guest (or send "guest" to create one)' })
  @IsOptional()
  @IsUUID()
  guestId?: string;

  @ApiPropertyOptional({ type: CreateGuestDto, description: 'New guest created together with the reservation' })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateGuestDto)
  guest?: CreateGuestDto;

  @ApiPropertyOptional({ type: AdvancePaymentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AdvancePaymentDto)
  advance?: AdvancePaymentDto;

  @ApiPropertyOptional({ type: ReservationGroupDto, description: 'Group details: makes this a group reservation (two or more rooms). Leave out for a single reservation (one room).' })
  @IsOptional()
  @ValidateNested()
  @Type(() => ReservationGroupDto)
  group?: ReservationGroupDto;
}

// Edit: the full set of stay details (dates, occupancy, rooms) plus an optional guest change.
export class UpdateReservationDto extends ReservationFieldsDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  guestId?: string;

  @ApiPropertyOptional({ type: ReservationGroupDto, description: 'New group details of a group reservation (ignored for a single reservation)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => ReservationGroupDto)
  group?: ReservationGroupDto;
}

// Cancellation with a required reason.
export class CancelReservationDto {
  @ApiProperty({ minLength: 5, maxLength: 500 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5, { message: 'Enter a cancellation reason of at least 5 characters.' })
  @MaxLength(500)
  reason!: string;
}

// Deleting a reservation, walk-in, or stay from the lists, (owner request 2026-11-20). The popup no longer asks for a
// reason (owner request 2026-12-21); one that is sent is still stored.
export class DeleteReservationDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string | null;
}

// Marking a no-show (the note is optional).
export class NoShowDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

// An advance payment recorded after booking.
export class RecordPaymentDto extends AdvancePaymentDto {}

// Which reservations the list shows: booked ones not yet checked in or out (Reservations page) or walk-in check-ins.
export const RESERVATION_KINDS = ['BOOKED', 'WALK_IN'] as const;

// Sort orders for the list.
export const RESERVATION_SORTS = ['newest', 'checkInAsc', 'checkInDesc', 'number'] as const;

// Filters for the reservation list.
export class ListReservationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Reservation number, guest name, or guest phone' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: RESERVATION_STATUSES })
  @Transform(trimOrNull)
  @IsOptional()
  @IsIn(RESERVATION_STATUSES)
  status?: ReservationStatus;

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Stays that are in-house on or after this date' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(DATE, { message: 'from must be a date (YYYY-MM-DD)' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Stays that start on or before this date' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(DATE, { message: 'to must be a date (YYYY-MM-DD)' })
  to?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  /** One guest's bookings, for the guest page's booking history (owner request 2026-12-22). */
  @ApiPropertyOptional({ format: 'uuid', description: "Only this guest's bookings" })
  @Transform(trimOrNull)
  @IsOptional()
  @IsUUID()
  guestId?: string;

  @ApiPropertyOptional({ enum: RESERVATION_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(RESERVATION_SORTS)
  sort?: (typeof RESERVATION_SORTS)[number];

  @ApiPropertyOptional({ enum: RESERVATION_KINDS, description: 'BOOKED: bookings that are not walk-ins and not checked in or out; WALK_IN: walk-in check-ins only; empty: all' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsIn(RESERVATION_KINDS)
  kind?: (typeof RESERVATION_KINDS)[number];
}

// Availability check for the reservation form: the central availability filters, always for the active location.
export class AvailabilityQueryDto extends OmitType(RoomAvailabilityQueryDto, ['locationId'] as const) {}

// Moving one booked room to another room (same dates). Rates come from the new room unless an agreed rate is allowed.
export class ReassignRoomDto {
  @ApiProperty({ format: 'uuid', description: 'The room to move to' })
  @IsUUID()
  roomId!: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 10, description: 'Extra beds in the new room (default: keep the current number)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  extraBeds?: number;

  @ApiPropertyOptional({ example: '3200.00', description: 'Agreed nightly rate when it differs from the new room’s standard rate (needs billing.rateOverride and a reason)' })
  @Transform(moneyInput)
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: `nightlyRate ${MONEY_MESSAGE}` })
  nightlyRate?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  rateOverrideReason?: string | null;
}

// Releasing an unused room of a partly checked-in reservation, with a required reason.
export class ReleaseRoomDto {
  @ApiProperty({ minLength: 5, maxLength: 500 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5, { message: 'Enter a reason of at least 5 characters.' })
  @MaxLength(500)
  reason!: string;
}
