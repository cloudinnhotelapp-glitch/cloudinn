// Request bodies of the hotel website builder (owner request 2026-11-29). Every field is checked here; unknown fields are
// refused by the global validation pipe. Text is trimmed; empty optional text is "".
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUrl, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { WEBSITE_ACCENT_KEYS, WEBSITE_AMENITY_KEYS, WEBSITE_FILE_KINDS, WEBSITE_GALLERY_MAX, WEBSITE_SLUG_PATTERN, type WebsiteAccent, type WebsiteAmenityKey, type WebsiteFileKind, WEBSITE_BANNER_MAX, WEBSITE_COLOR_PATTERN, WEBSITE_TABS, type WebsiteTab, WEBSITE_ROOM_PHOTOS_MAX } from '@hms/shared';

// Trims text; anything that is not text is left for the validators to refuse.
const trimText = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Trims text and turns null or undefined into "".
const textOrEmpty = ({ value }: { value: unknown }) => (value === null || value === undefined ? '' : typeof value === 'string' ? value.trim() : value);

const HTTPS = { protocols: ['https'], require_protocol: true };
const HTTPS_MESSAGE = 'must be a full https link, or empty';

// Which sections the public website shows.
export class WebsiteSectionsDto {
  @ApiProperty() @IsBoolean() about!: boolean;
  @ApiProperty() @IsBoolean() rooms!: boolean;
  @ApiProperty() @IsBoolean() amenities!: boolean;
  @ApiProperty() @IsBoolean() gallery!: boolean;
  @ApiProperty() @IsBoolean() location!: boolean;
  @ApiProperty() @IsBoolean() contact!: boolean;
}

// Social links: each a full https link, or empty.
export class WebsiteSocialDto {
  @ApiProperty() @Transform(textOrEmpty) @IsString() @MaxLength(500) @ValidateIf((_, v) => v !== '') @IsUrl(HTTPS, { message: `Facebook ${HTTPS_MESSAGE}` }) facebook!: string;
  @ApiProperty() @Transform(textOrEmpty) @IsString() @MaxLength(500) @ValidateIf((_, v) => v !== '') @IsUrl(HTTPS, { message: `Instagram ${HTTPS_MESSAGE}` }) instagram!: string;
  @ApiProperty() @Transform(textOrEmpty) @IsString() @MaxLength(500) @ValidateIf((_, v) => v !== '') @IsUrl(HTTPS, { message: `YouTube ${HTTPS_MESSAGE}` }) youtube!: string;
  @ApiProperty() @Transform(textOrEmpty) @IsString() @MaxLength(500) @ValidateIf((_, v) => v !== '') @IsUrl(HTTPS, { message: `X (Twitter) ${HTTPS_MESSAGE}` }) x!: string;
  @ApiProperty() @Transform(textOrEmpty) @IsString() @MaxLength(500) @ValidateIf((_, v) => v !== '') @IsUrl(HTTPS, { message: `Tripadvisor ${HTTPS_MESSAGE}` }) tripadvisor!: string;
  @ApiProperty() @Transform(textOrEmpty) @IsString() @MaxLength(500) @ValidateIf((_, v) => v !== '') @IsUrl(HTTPS, { message: `Google review ${HTTPS_MESSAGE}` }) googleReview!: string;
}

// A photo for one room type.
export class WebsiteRoomPhotoDto {
  @ApiProperty() @IsUUID('all', { message: 'roomTypeId must be a room type' }) roomTypeId!: string;
  @ApiProperty() @IsUUID('all', { message: 'fileId must be an uploaded image' }) fileId!: string;
}

// Colours picked for the website: each "#rrggbb", or left out for the default (owner request 2026-12-01).
const COLOR_MESSAGE = 'must be a colour like #2f5bea';
export class WebsiteColorsDto {
  @ApiPropertyOptional({ example: '#2f5bea' }) @IsOptional() @Matches(WEBSITE_COLOR_PATTERN, { message: `Theme colour ${COLOR_MESSAGE}` }) theme?: string;
  @ApiPropertyOptional({ example: '#ffffff' }) @IsOptional() @Matches(WEBSITE_COLOR_PATTERN, { message: `Icon colour ${COLOR_MESSAGE}` }) icon?: string;
  @ApiPropertyOptional({ example: '#2f5bea' }) @IsOptional() @Matches(WEBSITE_COLOR_PATTERN, { message: `Icon background colour ${COLOR_MESSAGE}` }) iconBackground?: string;
  @ApiPropertyOptional({ example: '#4caf50' }) @IsOptional() @Matches(WEBSITE_COLOR_PATTERN, { message: `Title colour ${COLOR_MESSAGE}` }) title?: string;
  @ApiPropertyOptional({ example: '#333333' }) @IsOptional() @Matches(WEBSITE_COLOR_PATTERN, { message: `Text colour ${COLOR_MESSAGE}` }) text?: string;
}

// A room type's photos and website-only details (owner request 2026-12-01).
export class WebsiteRoomDetailsDto {
  @ApiProperty() @IsUUID('all', { message: 'roomTypeId must be a room type' }) roomTypeId!: string;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(WEBSITE_ROOM_PHOTOS_MAX, { message: `A room can have at most ${WEBSITE_ROOM_PHOTOS_MAX} photos.` })
  @IsUUID('all', { each: true, message: 'Each room photo must be an uploaded image.' })
  fileIds!: string[];
  @ApiProperty({ maxLength: 80 }) @Transform(textOrEmpty) @IsString() @MaxLength(80, { message: 'A room name on the website can have at most 80 characters.' }) name!: string;
  @ApiProperty({ maxLength: 500 }) @Transform(textOrEmpty) @IsString() @MaxLength(500, { message: 'A room description can have at most 500 characters.' }) description!: string;
  @ApiProperty({ example: '3500.00', description: '"" for the standard rate' })
  @Transform(textOrEmpty)
  @IsString()
  @ValidateIf((_, value) => value !== '')
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'Room rate on the website: enter an amount like 3500 or 3500.00, or leave it empty.' })
  rate!: string;
  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 50 })
  @IsOptional()
  @IsInt({ message: 'Guests on the website: enter a whole number from 1 to 50, or leave it empty.' })
  @Min(1, { message: 'Guests on the website: enter a whole number from 1 to 50, or leave it empty.' })
  @Max(50, { message: 'Guests on the website: enter a whole number from 1 to 50, or leave it empty.' })
  capacity?: number | null;
  @ApiPropertyOptional({ example: '4000.00', description: 'Earlier price, shown crossed out while it is higher than the rate; "" for none' })
  @IsOptional()
  @Transform(textOrEmpty)
  @IsString()
  @ValidateIf((_, value) => value !== '' && value !== undefined)
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'Old price on the website: enter an amount like 4000 or 4000.00, or leave it empty.' })
  oldRate?: string;
}

// The whole website content (PUT /website).
export class WebsiteContentDto {
  @ApiProperty({ maxLength: 160 })
  @Transform(trimText)
  @IsString()
  @MinLength(2, { message: 'Enter the hotel name (at least 2 characters).' })
  @MaxLength(160)
  hotelName!: string;

  @ApiProperty({ maxLength: 160 }) @Transform(textOrEmpty) @IsString() @MaxLength(160) tagline!: string;
  @ApiProperty({ maxLength: 2000 }) @Transform(textOrEmpty) @IsString() @MaxLength(2000) description!: string;
  @ApiProperty({ maxLength: 40 })
  @Transform(textOrEmpty)
  @IsString()
  @MaxLength(40)
  @Matches(/^$|^\+?[\d\s()-]{6,40}$/, { message: 'Enter the phone number with digits only (a leading + is allowed), or leave it empty.' })
  phone!: string;
  @ApiProperty({ maxLength: 254 }) @Transform(textOrEmpty) @IsString() @MaxLength(254) @ValidateIf((_, v) => v !== '') @IsEmail({}, { message: 'Enter a valid email address, or leave it empty.' }) email!: string;
  @ApiProperty({ maxLength: 40 })
  @Transform(textOrEmpty)
  @IsString()
  @MaxLength(40)
  @Matches(/^$|^\+?[\d\s()-]{6,40}$/, { message: 'Enter the WhatsApp number with the country code and digits only, or leave it empty.' })
  whatsapp!: string;
  @ApiProperty({ maxLength: 500 }) @Transform(textOrEmpty) @IsString() @MaxLength(500) address!: string;
  @ApiProperty({ maxLength: 80 }) @Transform(textOrEmpty) @IsString() @MaxLength(80) city!: string;
  @ApiProperty({ maxLength: 80 }) @Transform(textOrEmpty) @IsString() @MaxLength(80) country!: string;
  @ApiProperty({ maxLength: 500 })
  @Transform(textOrEmpty)
  @IsString()
  @MaxLength(500)
  @ValidateIf((_, v) => v !== '')
  @IsUrl(HTTPS, { message: `Google Maps link ${HTTPS_MESSAGE}` })
  mapsUrl!: string;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsUUID('all', { message: 'logoFileId must be an uploaded image' }) logoFileId!: string | null;
  @ApiProperty({ enum: WEBSITE_ACCENT_KEYS }) @IsIn(WEBSITE_ACCENT_KEYS) accent!: WebsiteAccent;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsUUID('all', { message: 'heroFileId must be an uploaded image' }) heroFileId!: string | null;
  @ApiProperty({ maxLength: 40 }) @Transform(textOrEmpty) @IsString() @MaxLength(40) ctaLabel!: string;
  @ApiPropertyOptional({ description: 'Show "Book from Website" on the rooms (owner request 2026-12-21)' }) @IsOptional() @IsBoolean() onlineBooking?: boolean;
  @ApiProperty({ type: WebsiteSectionsDto }) @ValidateNested() @Type(() => WebsiteSectionsDto) sections!: WebsiteSectionsDto;

  @ApiProperty({ maxLength: 120 }) @Transform(textOrEmpty) @IsString() @MaxLength(120) aboutTitle!: string;
  @ApiProperty({ maxLength: 4000 }) @Transform(textOrEmpty) @IsString() @MaxLength(4000) aboutText!: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsUUID('all', { message: 'aboutFileId must be an uploaded image' }) aboutFileId!: string | null;

  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(100) @IsUUID('all', { each: true }) roomTypeIds!: string[];
  @ApiProperty({ type: [WebsiteRoomPhotoDto] }) @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => WebsiteRoomPhotoDto) roomPhotos!: WebsiteRoomPhotoDto[];

  @ApiPropertyOptional({ description: 'Show the room numbers on each room (owner request 2026-12-21)' }) @IsOptional() @IsBoolean() showRoomNumbers?: boolean;
  @ApiPropertyOptional({ type: [WebsiteRoomDetailsDto], description: 'Room photos and website-only room details (owner request 2026-12-01)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => WebsiteRoomDetailsDto)
  roomDetails?: WebsiteRoomDetailsDto[];

  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(50) @IsIn(WEBSITE_AMENITY_KEYS, { each: true }) amenities!: WebsiteAmenityKey[];
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(60, { each: true, message: 'Each extra amenity can have at most 60 characters.' }) customAmenities!: string[];

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(WEBSITE_GALLERY_MAX, { message: `The gallery can have at most ${WEBSITE_GALLERY_MAX} photos.` })
  @IsUUID('all', { each: true })
  galleryFileIds!: string[];

  @ApiPropertyOptional({ type: [String], description: 'Homepage banners in order (owner request 2026-12-01)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(WEBSITE_BANNER_MAX, { message: `The homepage can have at most ${WEBSITE_BANNER_MAX} banners.` })
  @IsUUID('all', { each: true })
  bannerFileIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Banners kept but not shown (Active unticked)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(WEBSITE_BANNER_MAX)
  @IsUUID('all', { each: true })
  hiddenBannerFileIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Gallery photos kept but not shown (Active unticked)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(WEBSITE_GALLERY_MAX)
  @IsUUID('all', { each: true })
  hiddenGalleryFileIds?: string[];

  @ApiPropertyOptional({ type: WebsiteColorsDto, description: 'Website colours (owner request 2026-12-01)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => WebsiteColorsDto)
  colors?: WebsiteColorsDto;

  @ApiPropertyOptional({ enum: WEBSITE_TABS, isArray: true, description: 'Order of the website tabs (owner request 2026-12-01)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(WEBSITE_TABS.length)
  @IsIn(WEBSITE_TABS, { each: true, message: 'Choose the section order from the list.' })
  tabOrder?: WebsiteTab[];

  @ApiProperty({ type: WebsiteSocialDto }) @ValidateNested() @Type(() => WebsiteSocialDto) social!: WebsiteSocialDto;

  @ApiProperty({ maxLength: 70 }) @Transform(textOrEmpty) @IsString() @MaxLength(70, { message: 'The SEO title can have at most 70 characters.' }) seoTitle!: string;
  @ApiProperty({ maxLength: 160 }) @Transform(textOrEmpty) @IsString() @MaxLength(160, { message: 'The SEO description can have at most 160 characters.' }) seoDescription!: string;
}

// Body of PUT /website: the content, and optionally a new website address.
export class SaveWebsiteDto {
  @ApiProperty({ type: WebsiteContentDto }) @ValidateNested() @Type(() => WebsiteContentDto) content!: WebsiteContentDto;

  @ApiPropertyOptional({ description: 'Website address part (lower-case letters, digits and hyphens).' })
  @IsOptional()
  @Transform(trimText)
  @IsString()
  @Matches(WEBSITE_SLUG_PATTERN, { message: 'The website address can have 3 to 50 lower-case letters, digits and hyphens, and cannot start or end with a hyphen.' })
  slug?: string;
}

// Form field sent with an uploaded image.
export class UploadWebsiteFileDto {
  @ApiProperty({ enum: WEBSITE_FILE_KINDS }) @IsIn(WEBSITE_FILE_KINDS) kind!: WebsiteFileKind;
}
