// Request bodies of the All-in-One QR builder (owner request 2026-12-10). Every field is checked here; unknown fields are
// refused by the global validation pipe. Text is trimmed; empty optional text is "".
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsOptional, IsString, IsUrl, IsUUID, Matches, MaxLength, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { ALL_IN_ONE_CUSTOM_LINKS_MAX, UPI_ID_PATTERN, WEBSITE_COLOR_PATTERN, WEBSITE_SLUG_PATTERN } from '@hms/shared';

const trimText = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const textOrEmpty = ({ value }: { value: unknown }) => (value === null || value === undefined ? '' : typeof value === 'string' ? value.trim() : value);
const HTTPS = { protocols: ['https'], require_protocol: true };
const https = (label: string) => `${label} must be a full https link, or empty.`;
const PHONE = /^\+?[\d\s()-]{6,24}$/;

// A link field: a full https address (or http too when allowed), or "".
function Link(label: string, allowHttp = false) {
  return function (target: object, key: string) {
    ApiProperty({ maxLength: 500 })(target, key);
    Transform(textOrEmpty)(target, key);
    IsString()(target, key);
    MaxLength(500)(target, key);
    ValidateIf((_: unknown, value: unknown) => value !== '')(target, key);
    IsUrl(allowHttp ? { protocols: ['http', 'https'], require_protocol: true, require_tld: false } : HTTPS, { message: allowHttp ? `${label} must be a full link starting with https:// or http://, or empty.` : https(label) })(target, key);
  };
}

export class AllInOneSocialDto {
  @Link('Instagram') instagram!: string;
  @Link('Facebook') facebook!: string;
  @Link('YouTube') youtube!: string;
  @Link('X (Twitter)') x!: string;
  @Link('Tripadvisor') tripadvisor!: string;
}

export class AllInOneCustomLinkDto {
  @ApiProperty({ maxLength: 40 })
  @Transform(trimText)
  @IsString()
  @MinLength(1, { message: 'Give each extra link a name.' })
  @MaxLength(40, { message: 'A link name can have at most 40 characters.' })
  label!: string;

  @ApiProperty({ maxLength: 500 })
  @Transform(trimText)
  @IsString()
  @MaxLength(500)
  @IsUrl(HTTPS, { message: 'Each extra link must be a full https link.' })
  url!: string;
}

export class AllInOneContentDto {
  @ApiProperty({ maxLength: 160 })
  @Transform(trimText)
  @IsString()
  @MinLength(2, { message: 'Enter the hotel name (at least 2 characters).' })
  @MaxLength(160)
  hotelName!: string;

  @ApiProperty({ maxLength: 160 }) @Transform(textOrEmpty) @IsString() @MaxLength(160) tagline!: string;
  @ApiProperty({ maxLength: 500 }) @Transform(textOrEmpty) @IsString() @MaxLength(500) address!: string;
  @ApiProperty({ maxLength: 80 }) @Transform(textOrEmpty) @IsString() @MaxLength(80) city!: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsUUID('all', { message: 'logoFileId must be an uploaded image' }) logoFileId!: string | null;
  @ApiProperty({ example: '#2d7d62' }) @Matches(WEBSITE_COLOR_PATTERN, { message: 'Page colour must be a colour like #2d7d62.' }) themeColor!: string;

  @ApiProperty({ maxLength: 24 }) @Transform(textOrEmpty) @IsString() @ValidateIf((_, v) => v !== '') @Matches(PHONE, { message: 'Enter a valid phone number, or leave it empty.' }) phone!: string;
  @ApiProperty({ maxLength: 24 }) @Transform(textOrEmpty) @IsString() @ValidateIf((_, v) => v !== '') @Matches(PHONE, { message: 'Enter a valid WhatsApp number, or leave it empty.' }) whatsapp!: string;
  @ApiProperty({ maxLength: 254 }) @Transform(textOrEmpty) @IsString() @MaxLength(254) @ValidateIf((_, v) => v !== '') @IsEmail({}, { message: 'Enter a valid email address, or leave it empty.' }) email!: string;
  @Link('Google Maps link') mapsUrl!: string;
  @Link('Google review link') googleReview!: string;
  // The hotel's own website may still be http (and CloudMyHotel's own address is http on a developer's computer).
  @Link('Website link', true) websiteUrl!: string;

  @ApiProperty({ type: AllInOneSocialDto }) @ValidateNested() @Type(() => AllInOneSocialDto) social!: AllInOneSocialDto;

  @ApiProperty({ type: [AllInOneCustomLinkDto] })
  @IsArray()
  @ArrayMaxSize(ALL_IN_ONE_CUSTOM_LINKS_MAX, { message: `You can add at most ${ALL_IN_ONE_CUSTOM_LINKS_MAX} extra links.` })
  @ValidateNested({ each: true })
  @Type(() => AllInOneCustomLinkDto)
  customLinks!: AllInOneCustomLinkDto[];

  @ApiProperty({ maxLength: 255, example: 'grandpalace@okaxis' })
  @Transform(textOrEmpty)
  @IsString()
  @MaxLength(255)
  @ValidateIf((_, v) => v !== '')
  @Matches(UPI_ID_PATTERN, { message: 'Enter the UPI ID as name@bank (for example grandpalace@okaxis), or leave it empty.' })
  upiId!: string;

  @ApiProperty() @IsBoolean() saveContact!: boolean;
}

// Body of PUT /all-in-one: the content, and optionally a new address.
export class SaveAllInOneDto {
  @ApiProperty({ type: AllInOneContentDto }) @ValidateNested() @Type(() => AllInOneContentDto) content!: AllInOneContentDto;

  @ApiPropertyOptional({ description: 'Address part (lower-case letters, digits and hyphens); the page is <address>/go.' })
  @IsOptional()
  @Transform(trimText)
  @IsString()
  @Matches(WEBSITE_SLUG_PATTERN, { message: 'The address can have 3 to 50 lower-case letters, digits and hyphens, and cannot start or end with a hyphen.' })
  slug?: string;
}
