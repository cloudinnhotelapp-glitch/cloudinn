// Requests of the hotel website's booking form (owner request 2026-12-21 "book from website"). Sent by visitors without a
// sign-in, so every field is checked here and unknown fields are refused by the global validation pipe.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEmail, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { WEBSITE_BOOKING_MAX_ROOMS } from '@hms/shared';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimOrUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : (value ?? undefined));

// The dates to list free rooms for; without them, tonight at the hotel.
export class WebsiteAvailabilityDto {
  @ApiPropertyOptional() @IsOptional() @Matches(ISO_DATE, { message: 'Choose the check-in date.' }) checkInDate?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(ISO_DATE, { message: 'Choose the check-out date.' }) checkOutDate?: string;
}

// The stay asked about: room type, dates, and number of rooms.
export class WebsiteBookingQuoteDto {
  @ApiProperty() @IsUUID('all', { message: 'Choose a room.' }) roomTypeId!: string;
  @ApiProperty() @Matches(ISO_DATE, { message: 'Choose the check-in date.' }) checkInDate!: string;
  @ApiProperty() @Matches(ISO_DATE, { message: 'Choose the check-out date.' }) checkOutDate!: string;
  @ApiProperty({ minimum: 1, maximum: WEBSITE_BOOKING_MAX_ROOMS })
  @Type(() => Number)
  @IsInt({ message: 'Choose the number of rooms.' })
  @Min(1, { message: 'Choose the number of rooms.' })
  @Max(WEBSITE_BOOKING_MAX_ROOMS, { message: `You can book up to ${WEBSITE_BOOKING_MAX_ROOMS} rooms here. Contact the hotel for more.` })
  rooms!: number;
}

// A booking: the stay, who comes, and how to reach them.
export class WebsiteBookingDto extends WebsiteBookingQuoteDto {
  @ApiProperty({ description: 'Made up by the form once per booking; it becomes the reservation id, so a repeated submit books once' })
  @IsUUID('all', { message: 'Reload the page and try again.' })
  requestId!: string;

  @ApiProperty() @IsInt() @Min(1, { message: 'Enter at least 1 adult.' }) @Max(40) adults!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(40) children!: number;

  @ApiProperty() @Transform(trim) @IsString() @MinLength(2, { message: 'Enter your full name.' }) @MaxLength(160) fullName!: string;
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @Matches(/^\+?[0-9 ()-]{6,24}$/, { message: 'Enter your mobile number with the country code.' })
  phone!: string;
  @ApiPropertyOptional() @Transform(trimOrUndefined) @IsOptional() @IsEmail({}, { message: 'Enter a valid email address, or leave it empty.' }) @MaxLength(254) email?: string;
  @ApiPropertyOptional() @Transform(trimOrUndefined) @IsOptional() @IsString() @MaxLength(500) message?: string;
}
