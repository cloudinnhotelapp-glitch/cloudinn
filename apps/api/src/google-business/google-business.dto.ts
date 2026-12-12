// Request bodies of the Google Business Profile endpoints (owner request 2026-12-11), validated before anything is sent
// to Google. Limits follow Google's documented limits (reply 4096 bytes, description 750 characters, post 1500).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import {
  GOOGLE_DESCRIPTION_MAX,
  GOOGLE_MEDIA_DESCRIPTION_MAX,
  GOOGLE_NOTIFICATION_TYPES,
  GOOGLE_PHOTO_CATEGORIES,
  GOOGLE_POST_ACTIONS,
  GOOGLE_POST_SUMMARY_MAX,
  GOOGLE_POST_TITLE_MAX,
  GOOGLE_POST_TYPES,
  GOOGLE_REVIEW_FILTERS,
  GOOGLE_TITLE_MAX,
  GOOGLE_WEEK_DAYS,
  type GoogleNotificationType,
  type GooglePhotoCategory,
  type GooglePostAction,
  type GooglePostType,
  type GoogleReviewFilter,
  type GoogleWeekDay,
} from '@hms/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const blankToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const HTTPS = /^https:\/\/[^\s]+$/;

export class CompleteOAuthDto {
  @ApiProperty()
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  ref!: string;
}

export class MapLocationDto {
  @ApiProperty()
  @IsUUID()
  cloudInnLocationId!: string;

  @ApiProperty({ example: 'accounts/123' })
  @Matches(/^accounts\/[A-Za-z0-9_-]{1,100}$/, { message: 'Choose a Google account.' })
  googleAccountName!: string;

  @ApiProperty({ example: 'locations/456' })
  @Matches(/^locations\/[A-Za-z0-9_-]{1,100}$/, { message: 'Choose a Google location.' })
  googleLocationName!: string;
}

export class AddressDto {
  @IsString() @Matches(/^[A-Z]{2}$/, { message: 'Enter the two-letter country code (for example IN).' }) regionCode!: string;
  @Transform(trim) @IsString() @MaxLength(20) postalCode!: string;
  @Transform(trim) @IsString() @MaxLength(80) administrativeArea!: string;
  @Transform(trim) @IsString() @MinLength(1, { message: 'Enter the city.' }) @MaxLength(80) locality!: string;
  @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) @MaxLength(80, { each: true }) addressLines!: string[];
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ maxLength: GOOGLE_TITLE_MAX })
  @IsOptional() @Transform(trim) @IsString() @MinLength(2, { message: 'Enter the business name.' }) @MaxLength(GOOGLE_TITLE_MAX)
  title?: string;

  @ApiPropertyOptional({ maxLength: GOOGLE_DESCRIPTION_MAX })
  @IsOptional() @Transform(blankToNull) @IsString() @MaxLength(GOOGLE_DESCRIPTION_MAX, { message: `Google allows at most ${GOOGLE_DESCRIPTION_MAX} characters.` })
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional() @Transform(blankToNull) @IsString() @Matches(/^\+?[0-9 ()-]{6,30}$/, { message: 'Enter a valid phone number.' })
  primaryPhone?: string | null;

  @ApiPropertyOptional()
  @IsOptional() @Transform(blankToNull) @IsString() @Matches(/^https?:\/\/[^\s]+$/, { message: 'Enter the website address starting with http:// or https://.' }) @MaxLength(500)
  websiteUri?: string | null;

  @ApiPropertyOptional({ type: AddressDto })
  @IsOptional() @ValidateNested() @Type(() => AddressDto)
  address?: AddressDto;

  @ApiPropertyOptional()
  @IsOptional() @Transform(blankToNull) @IsString() @Matches(DATE)
  openingDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional() @IsBoolean()
  validateOnly?: boolean;
}

export class TimeRangeDto {
  @Matches(TIME, { message: 'Enter times as HH:MM.' }) open!: string;
  @Matches(TIME, { message: 'Enter times as HH:MM.' }) close!: string;
}

export class DayHoursDto {
  @IsIn(GOOGLE_WEEK_DAYS) day!: GoogleWeekDay;
  @IsBoolean() closed!: boolean;
  @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => TimeRangeDto) periods!: TimeRangeDto[];
}

export class SpecialDayDto {
  @Matches(DATE) date!: string;
  @IsBoolean() closed!: boolean;
  @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => TimeRangeDto) periods!: TimeRangeDto[];
}

export class SaveHoursDto {
  @ApiPropertyOptional({ type: [DayHoursDto], nullable: true })
  @IsOptional() @IsArray() @ArrayMaxSize(7) @ValidateNested({ each: true }) @Type(() => DayHoursDto)
  regular!: DayHoursDto[] | null;

  @ApiProperty({ type: [SpecialDayDto] })
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => SpecialDayDto)
  special!: SpecialDayDto[];

  @ApiProperty({ enum: ['OPEN', 'CLOSED_TEMPORARILY'] })
  @IsIn(['OPEN', 'CLOSED_TEMPORARILY'])
  openStatus!: 'OPEN' | 'CLOSED_TEMPORARILY';
}

export class SaveLodgingDto {
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Enter the check-in time as HH:MM.' }) checkinTime!: string | null;
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Enter the check-out time as HH:MM.' }) checkoutTime!: string | null;
}

export class ReplyDto {
  @ApiProperty()
  @Transform(trim) @IsString() @MinLength(1, { message: 'Write the reply.' }) @MaxLength(4096)
  comment!: string;
}

export class UploadMediaDto {
  @ApiProperty({ enum: GOOGLE_PHOTO_CATEGORIES })
  @IsIn(GOOGLE_PHOTO_CATEGORIES, { message: 'Choose a category.' })
  category!: GooglePhotoCategory;

  @ApiPropertyOptional()
  @IsOptional() @Transform(blankToNull) @IsString() @MaxLength(GOOGLE_MEDIA_DESCRIPTION_MAX)
  description?: string | null;
}

export class SavePostDto {
  @ApiProperty({ enum: GOOGLE_POST_TYPES }) @IsIn(GOOGLE_POST_TYPES) topicType!: GooglePostType;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(1, { message: 'Write the post.' }) @MaxLength(GOOGLE_POST_SUMMARY_MAX) summary!: string;
  @IsOptional() @Transform(blankToNull) @IsString() @MaxLength(GOOGLE_POST_TITLE_MAX) title?: string | null;
  @IsOptional() @Transform(blankToNull) @Matches(DATE) startDate?: string | null;
  @IsOptional() @Transform(blankToNull) @Matches(DATE) endDate?: string | null;
  @IsOptional() @Transform(blankToNull) @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime?: string | null;
  @IsOptional() @Transform(blankToNull) @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime?: string | null;
  @IsOptional() @IsIn(GOOGLE_POST_ACTIONS) actionType?: GooglePostAction | null;
  @IsOptional() @Transform(blankToNull) @Matches(HTTPS, { message: 'The button link must start with https://.' }) @MaxLength(2000) actionUrl?: string | null;
  @IsOptional() @Transform(blankToNull) @Matches(HTTPS, { message: 'The image address must start with https://.' }) @MaxLength(2000) imageUrl?: string | null;
  @IsOptional() @Transform(blankToNull) @IsString() @MaxLength(58) couponCode?: string | null;
  @IsOptional() @Transform(blankToNull) @Matches(HTTPS, { message: 'The redeem link must start with https://.' }) @MaxLength(2000) redeemOnlineUrl?: string | null;
  @IsOptional() @Transform(blankToNull) @IsString() @MaxLength(5000) termsConditions?: string | null;
}

export class NotificationPreferencesDto {
  @ApiProperty({ enum: GOOGLE_NOTIFICATION_TYPES, isArray: true })
  @IsArray() @ArrayMaxSize(GOOGLE_NOTIFICATION_TYPES.length) @IsIn(GOOGLE_NOTIFICATION_TYPES, { each: true })
  types!: GoogleNotificationType[];
}

const toInt = ({ value }: { value: unknown }) => (typeof value === 'string' && value !== '' ? Number(value) : value);

export class AvailableLocationsQueryDto {
  @ApiProperty() @IsString() @Matches(/^accounts\/[A-Za-z0-9_-]{1,100}$/, { message: 'Choose a Google account.' }) account!: string;
}

export class ReviewListQueryDto {
  @IsOptional() @IsIn(GOOGLE_REVIEW_FILTERS) filter?: GoogleReviewFilter;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Transform(toInt) @IsInt() @Min(1) @Max(10000) page?: number;
  @IsOptional() @Transform(toInt) @IsInt() @Min(5) @Max(100) pageSize?: number;
}

export class PerformanceQueryDto {
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}

export class NotificationListQueryDto {
  @IsOptional() @Transform(toInt) @IsInt() @Min(1) @Max(10000) page?: number;
  @IsOptional() @Transform(toInt) @IsInt() @Min(5) @Max(100) pageSize?: number;
  @IsOptional() @Transform(({ value }) => value === true || value === 'true' || value === '1') @IsBoolean() unread?: boolean;
}
