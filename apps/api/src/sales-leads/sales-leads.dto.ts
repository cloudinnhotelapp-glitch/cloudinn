// Request bodies and filters for sales leads (owner request 2026-12-08), validated before reaching the service.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { SALES_LEAD_SOURCES, SALES_LEAD_STATUSES, SUBSCRIPTION_PLANS, type SalesLeadSource, type SalesLeadStatus, type SubscriptionPlan } from '@hms/shared';
import { trim, trimOrNull } from '../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../common/http/pagination.js';

const lowerOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value);

// The landing page's Contact us form.
export class SubmitSalesLeadDto {
  @ApiProperty({ example: 'Anita Menon' })
  @Transform(trim)
  @IsString()
  @Matches(/\S/, { message: 'Enter your name.' })
  @MaxLength(120)
  contactName!: string;

  @ApiProperty({ example: 'Green Valley Residency' })
  @Transform(trim)
  @IsString()
  @Matches(/\S/, { message: 'Enter your hotel or resort name.' })
  @MaxLength(160)
  businessName!: string;

  @ApiProperty({ example: '+91 98470 12345' })
  @Transform(trim)
  @IsString()
  @Matches(/^\+?[0-9][0-9\s().-]{5,38}$/, { message: 'Enter a valid phone number.' })
  phone!: string;

  @ApiPropertyOptional({ example: 'owner@example.com' })
  @Transform(lowerOrNull)
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional({ example: 'Munnar' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 10000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Rooms must be a whole number.' })
  @Min(1, { message: 'Rooms must be at least 1.' })
  @Max(10000, { message: 'Rooms must be at most 10000.' })
  rooms?: number | null;

  @ApiPropertyOptional({ enum: SUBSCRIPTION_PLANS })
  @IsOptional()
  @IsIn(SUBSCRIPTION_PLANS)
  interestedPlan?: SubscriptionPlan | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  message?: string | null;

  // The referral code of the link the visitor came from (/home?ref=CODE); kept when it is valid, ignored otherwise.
  @ApiPropertyOptional({ maxLength: 20 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  referralCode?: string | null;

  // Hidden field that people never fill in (a bot trap).
  @ApiPropertyOptional({ description: 'Leave empty' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string | null;
}

// Filters of the Super Admin's lead list.
export class SalesLeadListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SALES_LEAD_STATUSES })
  @IsOptional()
  @IsIn(SALES_LEAD_STATUSES)
  status?: SalesLeadStatus;

  @ApiPropertyOptional({ enum: SALES_LEAD_SOURCES, description: 'Contact us or a 1-Day Demo request' })
  @IsOptional()
  @IsIn(SALES_LEAD_SOURCES)
  source?: SalesLeadSource;

  @ApiPropertyOptional({ description: 'Name, hotel, phone, email, or city' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}

// The Super Admin's follow-up of a lead.
export class UpdateSalesLeadDto {
  @ApiPropertyOptional({ enum: SALES_LEAD_STATUSES })
  @IsOptional()
  @IsIn(SALES_LEAD_STATUSES)
  status?: SalesLeadStatus;

  @ApiPropertyOptional({ description: 'Internal notes (never shown to the visitor)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalRemarks?: string | null;
}
