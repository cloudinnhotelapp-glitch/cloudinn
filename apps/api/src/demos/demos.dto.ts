// Request bodies of the 1-Day Demo (owner request 2026-12-11), validated before reaching the service.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { DEMO_REQUEST_SOURCES, type DemoRequestSource } from '@hms/shared';
import { trim, trimOrNull } from '../businesses/dto/business.dto.js';

const lowerOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value);

// The Request demo form of the home and reseller pages.
export class RequestDemoDto {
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
  @MaxLength(140)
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

  @ApiProperty({ enum: DEMO_REQUEST_SOURCES })
  @IsIn(DEMO_REQUEST_SOURCES)
  source!: DemoRequestSource;

  // Hidden field that people never fill in (a bot trap).
  @ApiPropertyOptional({ description: 'Leave empty' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string | null;
}

// Sign-in on the demo page with the shared demo login.
export class DemoLoginDto {
  @ApiProperty({ example: 'demo' })
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  username!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  password!: string;
}
