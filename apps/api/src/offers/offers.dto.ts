// Request bodies and filters for guest offers (owner request 2026-12-07). Validated before reaching the service.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { OFFER_DESCRIPTION_MAX, OFFER_RECIPIENT_FILTERS, OFFER_TITLE_MAX, type OfferRecipientFilter } from '@hms/shared';
import { trim, trimOrNull } from '../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../common/http/pagination.js';

// Form fields sent with an offer image (multipart field "image").
export class CreateOfferDto {
  @ApiProperty({ minLength: 2, maxLength: OFFER_TITLE_MAX })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter a title of at least 2 characters.' })
  @MaxLength(OFFER_TITLE_MAX)
  title!: string;

  @ApiPropertyOptional({ maxLength: OFFER_DESCRIPTION_MAX })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(OFFER_DESCRIPTION_MAX)
  description?: string | null;
}

// Filters of an offer's tracking list.
export class OfferRecipientsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: OFFER_RECIPIENT_FILTERS, default: 'ALL' })
  @IsOptional()
  @IsIn(OFFER_RECIPIENT_FILTERS)
  filter?: OfferRecipientFilter;

  @ApiPropertyOptional({ description: 'Guest name or phone number' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}
