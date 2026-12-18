// Request bodies and filters for check-in (Phase 6.5), validated before reaching the service. Only identifiers, dates,
// guest counts, extra beds, an agreed rate (with permission), travel details, and the payments actually received come
// from the client: room details, rates, taxes, availability, and payment status are always decided on the server.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { DISCOUNT_TYPES, GUEST_TYPES, STAY_TIMING_POLICIES, HOURLY_MAX_HOURS, HOURLY_MIN_HOURS, PAYMENT_METHODS, RESERVATION_LIMITS, type DiscountType, type GuestType, type PaymentMethod, type StayTimingPolicy } from '@hms/shared';
import { DATE_PATTERN, TIME_PATTERN } from '../../availability/dto/availability.dto.js';
import { trimOrNull } from '../../businesses/dto/business.dto.js';
import { MONEY_MESSAGE, MONEY_PATTERN, moneyInput } from '../../common/http/validation.js';
import { CreateGuestDto } from '../../guests/dto/guest.dto.js';
import { ReservationRoomInputDto } from '../../reservations/dto/reservation.dto.js';

// Most payment entries one check-in may record (for example part cash, part card).
export const MAX_CHECK_IN_PAYMENTS = 5;

// One payment actually received at check-in (recorded only; nothing is processed or verified).
export class CheckInPaymentDto {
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
}

// Details shared by both kinds of check-in: expected departure time, requests, travel details for the GRC, and payments.
class CheckInCommonDto {
  @ApiPropertyOptional({ example: '11:00', description: 'Expected departure time (hotel time)' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(TIME_PATTERN, { message: 'checkOutTime must be a time (HH:mm)' })
  checkOutTime?: string | null;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Special requests (replaces the reservation notes when sent)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  specialRequests?: string | null;

  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  arrivingFrom?: string | null;

  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  goingTo?: string | null;

  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  purposeOfVisit?: string | null;

  @ApiPropertyOptional({ type: [CheckInPaymentDto], description: 'Payments received now; leave empty and set noPaymentReceived when nothing was received' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CHECK_IN_PAYMENTS)
  @ValidateNested({ each: true })
  @Type(() => CheckInPaymentDto)
  payments?: CheckInPaymentDto[];

  @ApiPropertyOptional({ description: 'Confirms that no payment was received at check-in' })
  @IsOptional()
  @IsBoolean()
  noPaymentReceived?: boolean;

  @ApiPropertyOptional({ minLength: 5, maxLength: 500, description: 'Admins and Managers only: why the guest is checked in without the ID upload the property requires (audited)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(5, { message: 'Enter a reason of at least 5 characters for checking in without the required ID document.' })
  @MaxLength(500)
  idDocumentOverrideReason?: string | null;

  @ApiPropertyOptional({ enum: STAY_TIMING_POLICIES, description: 'Common check-out (fixed times) or 24 hours from arrival; default: the location setting (not used for hourly stays)' })
  @IsOptional()
  @IsIn(STAY_TIMING_POLICIES, { message: 'Choose common check-out or 24 hours.' })
  stayTiming?: StayTimingPolicy;

  @ApiPropertyOptional({ description: 'Complimentary (free) rooms: room and extra-bed rates 0; needs billing.rateOverride and a reason (audited)' })
  @IsOptional()
  @IsBoolean()
  complimentary?: boolean;

  @ApiPropertyOptional({ minLength: 3, maxLength: 200 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(3, { message: 'Enter a reason for the complimentary stay (at least 3 characters).' })
  @MaxLength(200)
  complimentaryReason?: string | null;

  @ApiPropertyOptional({ enum: GUEST_TYPES, description: 'Who the guest came through; default Direct on a walk-in, unchanged on a reservation' })
  @IsOptional()
  @IsIn(GUEST_TYPES, { message: 'Choose Direct, Travel agency, Agent, or Company guest.' })
  guestType?: GuestType;

  @ApiPropertyOptional({ maxLength: 120, description: 'The agency, agent, or company name (not kept for Direct)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  guestTypeName?: string | null;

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
}

// Guests and extra beds for one booked room of the reservation.
export class CheckInRoomDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  reservationRoomId!: string;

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

  @ApiPropertyOptional({ minimum: 0, maximum: 10, description: 'Default: as booked' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  extraBeds?: number;

  @ApiPropertyOptional({ example: '2800.00', description: 'Given rate per night when it differs from the agreed one (needs billing.rateOverride and a reason)' })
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

// Check-in of a confirmed reservation. `rooms` is needed only when the reservation has more than one room.
export class ReservationCheckInDto extends CheckInCommonDto {
  @ApiPropertyOptional({ type: [CheckInRoomDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(RESERVATION_LIMITS.maxRooms)
  @ValidateNested({ each: true })
  @Type(() => CheckInRoomDto)
  rooms?: CheckInRoomDto[];
}

// One room of a group walk-in check-in: the room, extra beds, an optional agreed rate, and the guests staying in it.
export class GroupWalkInRoomDto extends ReservationRoomInputDto {
  @ApiProperty({ minimum: 1, maximum: RESERVATION_LIMITS.maxAdults })
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Each room of a group needs at least 1 adult.' })
  @Max(RESERVATION_LIMITS.maxAdults)
  adults!: number;

  @ApiPropertyOptional({ minimum: 0, maximum: RESERVATION_LIMITS.maxChildren, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(RESERVATION_LIMITS.maxChildren)
  children?: number;
}

// A group check-in discount (owner request 2026-11-29): a percentage of the room charges or a fixed amount for the whole
// group, with a reason. The server checks the permission and the limits and works out each room's part.
export class GroupDiscountDto {
  @ApiProperty({ enum: DISCOUNT_TYPES })
  @IsIn(DISCOUNT_TYPES, { message: 'Choose a percentage or a fixed-amount discount.' })
  type!: DiscountType;

  @ApiProperty({ example: '10', description: 'The percentage (above 0, at most 100) or the fixed amount for the whole group' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: `The discount ${MONEY_MESSAGE}` })
  value!: string;

  @ApiProperty({ minLength: 3, maxLength: 200 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3, { message: 'Enter a reason for the discount (at least 3 characters).' })
  @MaxLength(200)
  reason!: string;
}

// Walk-in check-in from today (hotel date) until the check-out date, for an existing or a new guest: either one room
// ("room" with "adults"/"children"), or a group (owner request 2026-11-19 "walk-in check-ins include single room check-in
// and group check-in"): "rooms" with two or more rooms, each with its own guests, under one group leader (the guest).
// An hourly walk-in (owner request 2026-12-10): from now, for 3 to 12 hours; the check-out date sent is not used.
export class WalkInHourlyDto {
  @ApiProperty({ minimum: HOURLY_MIN_HOURS, maximum: HOURLY_MAX_HOURS })
  @Type(() => Number)
  @IsInt()
  @Min(HOURLY_MIN_HOURS, { message: `An hourly stay is at least ${HOURLY_MIN_HOURS} hours.` })
  @Max(HOURLY_MAX_HOURS, { message: `An hourly stay is at most ${HOURLY_MAX_HOURS} hours.` })
  hours!: number;
}

export class WalkInCheckInDto extends CheckInCommonDto {
  @ApiPropertyOptional({ type: WalkInHourlyDto, description: 'Hourly stay from now (one room, no extra beds or discount)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => WalkInHourlyDto)
  hourly?: WalkInHourlyDto;

  @ApiPropertyOptional({ format: 'uuid', description: 'Existing guest (or send "guest" to create one)' })
  @IsOptional()
  @IsUUID()
  guestId?: string;

  @ApiPropertyOptional({ type: CreateGuestDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateGuestDto)
  guest?: CreateGuestDto;

  @ApiProperty({ example: '2026-12-03' })
  @Matches(DATE_PATTERN, { message: 'checkOutDate must be a date (YYYY-MM-DD)' })
  checkOutDate!: string;

  @ApiPropertyOptional({ minimum: 1, maximum: RESERVATION_LIMITS.maxAdults, description: 'Single room: the adults (a group gives them per room)' })
  @ValidateIf((dto: WalkInCheckInDto) => dto.rooms === undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RESERVATION_LIMITS.maxAdults)
  adults?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: RESERVATION_LIMITS.maxChildren, default: 0, description: 'Single room: the children' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(RESERVATION_LIMITS.maxChildren)
  children?: number;

  @ApiPropertyOptional({ type: ReservationRoomInputDto, description: 'Single room: the room (from the availability search), extra beds, and an optional agreed rate' })
  @IsOptional()
  @ValidateNested()
  @Type(() => ReservationRoomInputDto)
  room?: ReservationRoomInputDto;

  @ApiPropertyOptional({ type: [GroupWalkInRoomDto], description: 'Group: two or more rooms, each with its guests (instead of "room")' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2, { message: 'A group check-in needs at least two rooms.' })
  @ArrayMaxSize(RESERVATION_LIMITS.maxRooms)
  @ValidateNested({ each: true })
  @Type(() => GroupWalkInRoomDto)
  rooms?: GroupWalkInRoomDto[];

  @ApiPropertyOptional({ type: GroupDiscountDto, description: 'Group only: a percentage or fixed-amount discount on the room charges (needs billing.discount)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => GroupDiscountDto)
  discount?: GroupDiscountDto;
}

// Search for reservations to check in.
export class ArrivalsQueryDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Reservation number, guest name, or guest phone' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

// Which reservation's registration cards to print.
export class RegistrationCardsQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  reservationId!: string;
}
