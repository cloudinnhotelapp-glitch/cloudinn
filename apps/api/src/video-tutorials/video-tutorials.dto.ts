// Request shapes for Video Tutorials (owner request 2026-12-05).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUrl, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { TUTORIAL_LANGUAGES, TUTORIAL_MAX_DURATION_SECONDS, type TutorialLanguage } from '@hms/shared';
import { trimOrNull } from '../businesses/dto/business.dto.js';

// Filters of the business list.
export class ListTutorialsQueryDto {
  @ApiPropertyOptional({ description: 'Matches the title or description, in English or Malayalam' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: TUTORIAL_LANGUAGES, description: 'Only tutorials with a video in this language' })
  @IsOptional()
  @IsIn(TUTORIAL_LANGUAGES)
  language?: TutorialLanguage;
}

// Filters of the Super Admin list.
export class AdminListTutorialsQueryDto extends ListTutorialsQueryDto {
  @ApiPropertyOptional({ enum: ['published', 'unpublished'] })
  @IsOptional()
  @IsIn(['published', 'unpublished'])
  status?: 'published' | 'unpublished';
}

// A tutorial's details (title, descriptions, category, order).
export class SaveTutorialDto {
  @ApiProperty({ minLength: 3, maxLength: 160 })
  @Transform(trimOrNull)
  @IsString()
  @MinLength(3, { message: 'Enter a title of at least 3 characters.' })
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({ maxLength: 320 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(320)
  titleMl?: string | null;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({ maxLength: 2000 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  descriptionMl?: string | null;

  @ApiProperty()
  @IsUUID('all', { message: 'Choose a category.' })
  categoryId!: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 9999 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  displayOrder?: number;
}

// One language version: an uploaded file (multipart field "file") or an https link, with the duration.
export class SaveLanguageDto {
  @ApiPropertyOptional({ description: 'An https link to an MP4 or WebM file; ignored when a file is uploaded' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true, require_tld: true }, { message: 'Enter a full https:// link to the video file.' })
  @MaxLength(1000)
  videoUrl?: string | null;

  @ApiPropertyOptional({ minimum: 1, maximum: TUTORIAL_MAX_DURATION_SECONDS, description: 'Length of the video in seconds' })
  @Transform(({ value }) => (value === '' || value === null || value === undefined ? undefined : value))
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Enter the duration in whole seconds.' })
  @Min(1)
  @Max(TUTORIAL_MAX_DURATION_SECONDS)
  durationSeconds?: number;
}
