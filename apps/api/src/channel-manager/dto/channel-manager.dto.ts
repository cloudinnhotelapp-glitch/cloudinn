// Request shapes of the Channel Manager (owner request 2026-12-18): webhook events from channels, website bookings,
// channel settings, and moving rooms between the online and direct pools.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BOOKING_CHANNEL_KINDS, CHANNEL_EVENT_TYPES, CHANNEL_LIMITS, ROOM_SALES_POOLS, type BookingChannelKind, type ChannelEventType, type RoomSalesPool } from '@hms/shared';
import { MONEY_PATTERN } from '../../common/http/validation.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// Booking and event ids of channels: letters, digits, and - _ . : / (no spaces).
const EXTERNAL_ID = /^[A-Za-z0-9_.:/-]{1,100}$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimOrUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

export class ChannelGuestDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the guest’s full name.' })
  @MaxLength(160)
  fullName!: string;

  @ApiPropertyOptional()
  @Transform(trimOrUndefined)
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid guest email.' })
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional()
  @Transform(trimOrUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9 ()-]{6,20}$/, { message: 'Enter a valid guest phone number.' })
  phone?: string;
}

// The booking part of a webhook event. Only externalId is needed to cancel; new and changed bookings need the dates.
export class ChannelBookingPayloadDto {
  @ApiProperty({ description: 'The channel’s own booking id' })
  @IsString()
  @Matches(EXTERNAL_ID, { message: 'The booking id must be 1 to 100 letters, digits, or - _ . : /' })
  externalId!: string;

  @ApiPropertyOptional({ description: 'The channel’s room type code, as mapped in the Channel Manager' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  roomTypeCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(ISO_DATE, { message: 'Check-in must be a date (YYYY-MM-DD).' })
  checkInDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(ISO_DATE, { message: 'Check-out must be a date (YYYY-MM-DD).' })
  checkOutDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(40)
  adults?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(40)
  children?: number;

  @ApiPropertyOptional({ description: 'Rooms booked (default 1)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(CHANNEL_LIMITS.roomsPerBooking)
  rooms?: number;

  @ApiPropertyOptional({ description: 'Agreed price per room and night; the room’s standard rate when left out' })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, { message: 'The nightly rate must be an amount like 2500 or 2500.50.' })
  nightlyRate?: string;

  @ApiPropertyOptional({ type: ChannelGuestDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ChannelGuestDto)
  guest?: ChannelGuestDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ChannelWebhookDto {
  @ApiProperty({ description: 'Unique per event; a repeated event is answered with its first result' })
  @IsString()
  @Matches(EXTERNAL_ID, { message: 'The event id must be 1 to 100 letters, digits, or - _ . : /' })
  eventId!: string;

  @ApiProperty({ enum: CHANNEL_EVENT_TYPES })
  @IsIn(CHANNEL_EVENT_TYPES, { message: 'The event type must be booking.created, booking.modified, or booking.cancelled.' })
  type!: ChannelEventType;

  @ApiProperty({ type: ChannelBookingPayloadDto })
  @ValidateNested()
  @Type(() => ChannelBookingPayloadDto)
  booking!: ChannelBookingPayloadDto;

  @ApiPropertyOptional({ description: 'Why the booking was cancelled' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

// A booking made on the hotel website.
export class PublicBookingDto {
  @ApiProperty()
  @IsUUID('all', { message: 'Choose a room type.' })
  roomTypeId!: string;

  @ApiProperty()
  @Matches(ISO_DATE, { message: 'Choose the check-in date.' })
  checkInDate!: string;

  @ApiProperty()
  @Matches(ISO_DATE, { message: 'Choose the check-out date.' })
  checkOutDate!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(40)
  adults!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(40)
  children?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(CHANNEL_LIMITS.roomsPerBooking)
  rooms?: number;

  @ApiProperty({ type: ChannelGuestDto })
  @ValidateNested()
  @Type(() => ChannelGuestDto)
  guest!: ChannelGuestDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class PublicAvailabilityQueryDto {
  @ApiProperty()
  @Matches(ISO_DATE, { message: 'Choose the check-in date.' })
  checkInDate!: string;

  @ApiProperty()
  @Matches(ISO_DATE, { message: 'Choose the check-out date.' })
  checkOutDate!: string;
}

export class RoomTypeMappingDto {
  @ApiProperty()
  @IsUUID('all', { message: 'Choose a room type for each mapping.' })
  roomTypeId!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Enter the channel’s code for each room type.' })
  @MaxLength(60)
  code!: string;
}

export class SaveChannelDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the channel name.' })
  @MaxLength(80)
  name!: string;

  @ApiProperty({ enum: BOOKING_CHANNEL_KINDS })
  @IsIn(BOOKING_CHANNEL_KINDS, { message: 'Choose the kind of channel.' })
  kind!: BookingChannelKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Where availability updates are sent; empty for none' })
  @Transform(trimOrUndefined)
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true, require_tld: false }, { message: 'Enter the full availability address, starting with https://' })
  @MaxLength(500)
  availabilityUrl?: string;

  @ApiPropertyOptional({ type: [RoomTypeMappingDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CHANNEL_LIMITS.mappingsMax)
  @ValidateNested({ each: true })
  @Type(() => RoomTypeMappingDto)
  roomTypeMappings?: RoomTypeMappingDto[];
}

export class MoveRoomsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Choose at least one room.' })
  @ArrayMaxSize(1000)
  @IsUUID('all', { each: true })
  roomIds!: string[];

  @ApiProperty({ enum: ROOM_SALES_POOLS })
  @IsIn(ROOM_SALES_POOLS, { message: 'Choose Online or Direct.' })
  pool!: RoomSalesPool;
}

export class OverviewQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(ISO_DATE, { message: 'Choose a valid date.' })
  date?: string;
}

export class AvailabilityRangeQueryDto {
  @ApiProperty()
  @Matches(ISO_DATE, { message: 'Choose the first night.' })
  from!: string;

  @ApiProperty()
  @Matches(ISO_DATE, { message: 'Choose the day after the last night.' })
  to!: string;
}
