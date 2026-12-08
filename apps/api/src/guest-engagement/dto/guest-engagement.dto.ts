// Request bodies for Guest Engagement (owner request 2026-12-06): spin wheel offers and settings, the rewards list, and
// reward codes. Validated before reaching the services; the services check the rules
// that need the database.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import {
  SPIN_OFFER_KINDS,
  SPIN_OFFER_SCOPES,
  SPIN_REWARD_LIMITS,
  SPIN_WHEEL_MAX_SEGMENTS,
  SPIN_WHEEL_MAX_SPINS,
  type SpinOfferKind,
  type SpinOfferScope,
  type SpinRewardLimit,
} from '@hms/shared';
import { trim, trimOrNull } from '../../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../../common/http/pagination.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
// A blank optional field counts as not given.
const blankToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : typeof value === 'string' ? value.trim() : value);

// The Add/Edit Offer form.
export class SpinWheelOfferDto {
  @ApiProperty({ maxLength: 80, example: '10% Discount' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @ApiProperty({ enum: SPIN_OFFER_KINDS })
  @IsIn(SPIN_OFFER_KINDS)
  kind!: SpinOfferKind;

  @ApiPropertyOptional({ description: 'Percent (1–100) or amount; required for discounts', example: '10' })
  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, { message: 'value must be a number with at most two decimals' })
  value?: string | null;

  @ApiPropertyOptional({ description: 'Largest discount of a percentage offer' })
  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, { message: 'maxDiscountAmount must be a number with at most two decimals' })
  maxDiscountAmount?: string | null;

  @ApiPropertyOptional({ description: 'Smallest bill (before tax) the reward may be used on' })
  @Transform(blankToNull)
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, { message: 'minBillAmount must be a number with at most two decimals' })
  minBillAmount?: string | null;

  @ApiProperty({ enum: SPIN_OFFER_SCOPES })
  @IsIn(SPIN_OFFER_SCOPES)
  appliesTo!: SpinOfferScope;

  @ApiPropertyOptional({ type: [String], description: 'Room types the reward may be used for (empty: all)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  roomTypeIds?: string[];

  @ApiProperty()
  @IsBoolean()
  combinable!: boolean;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @Transform(blankToNull)
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'validFrom must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  validFrom?: string | null;

  @ApiPropertyOptional({ example: '2027-03-31' })
  @Transform(blankToNull)
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'validUntil must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  validUntil?: string | null;

  @ApiProperty({ minimum: 1, maximum: 365, description: 'Days a won reward can be used' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  rewardValidDays!: number;

  @ApiPropertyOptional({ minimum: 1, description: 'Most rewards this offer may issue (empty: no limit)' })
  @Transform(({ value }: { value: unknown }) => (value === '' || value === null || value === undefined ? null : Number(value)))
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  maxWinners?: number | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  terms?: string | null;

  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;
}

// One segment of the wheel.
export class SpinWheelSegmentDto {
  @ApiProperty({ maxLength: 40, example: '10% OFF' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  label!: string;

  @ApiProperty({ example: '#059669' })
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'color must be a colour like #059669' })
  color!: string;

  @ApiProperty()
  @IsUUID()
  offerId!: string;

  @ApiProperty({ example: '12.5', description: 'Chance of this segment, 0–100 (all segments total 100)' })
  @Transform(trim)
  @IsString()
  @Matches(/^\d{1,3}(\.\d{1,2})?$/, { message: 'probabilityPercent must be a number with at most two decimals' })
  probabilityPercent!: string;
}

// The wheel settings and its segments.
export class SpinWheelSettingsDto {
  @ApiProperty({ minimum: 1, maximum: SPIN_WHEEL_MAX_SPINS })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SPIN_WHEEL_MAX_SPINS)
  spinsPerFeedback!: number;

  @ApiProperty({ enum: SPIN_REWARD_LIMITS })
  @IsIn(SPIN_REWARD_LIMITS)
  rewardLimit!: SpinRewardLimit;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  thankYouMessage?: string | null;

  @ApiProperty({ type: [SpinWheelSegmentDto] })
  @IsArray()
  @ArrayMaxSize(SPIN_WHEEL_MAX_SEGMENTS)
  @ValidateNested({ each: true })
  @Type(() => SpinWheelSegmentDto)
  segments!: SpinWheelSegmentDto[];
}

// Filters of the report.
export class SpinWheelReportQueryDto {
  @ApiProperty({ example: '2026-12-01' })
  @Matches(DATE_PATTERN, { message: 'from must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  from!: string;

  @ApiProperty({ example: '2026-12-31' })
  @Matches(DATE_PATTERN, { message: 'to must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  to!: string;
}

// Search of the Spin Wheel page's Rewards tab.
export class SpinWheelRewardsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Reward code, guest name, phone, room, or bill number' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}

// A reward code typed at checkout.
export class RewardCodeDto {
  @ApiProperty({ example: 'CI-7KQ4M9XP' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @MinLength(4)
  @MaxLength(20)
  code!: string;
}
