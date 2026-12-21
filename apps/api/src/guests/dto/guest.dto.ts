// Request bodies and filters for guests, validated and cleaned up before reaching the service. Text is trimmed, empty
// optional fields become null, emails are lower-cased, and ID numbers are upper-cased so duplicates are found reliably.
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, ValidateNested, IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength, Validate, ValidateIf, ValidatorConstraint, type ValidationArguments, type ValidatorConstraintInterface } from 'class-validator';
import { GSTIN_PATTERN, GUEST_DOCUMENT_TYPES, GUEST_OTHER_IDS_MAX, type GuestDocumentType } from '@hms/shared';
import { trimOrNull } from '../../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../../common/http/pagination.js';

// Trims, collapses inner spaces, and turns an empty value into null.
const cleanText = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const cleaned = value.trim().replace(/\s+/g, ' ');
  return cleaned === '' ? null : cleaned;
};

// Like cleanText, then lower-cases (emails).
const cleanLower = (input: { value: unknown }) => {
  const value = cleanText(input);
  return typeof value === 'string' ? value.toLowerCase() : value;
};

// Like cleanText, then upper-cases (ID numbers and postal codes).
const cleanUpper = (input: { value: unknown }) => {
  const value = cleanText(input);
  return typeof value === 'string' ? value.toUpperCase() : value;
};

// Phone numbers: digits with an optional leading "+", spaces, dashes, dots, and brackets (6 to 40 characters).
export const PHONE_PATTERN = /^\+?[0-9][0-9 ().-]{4,38}[0-9]$/;

// ID numbers: letters and digits with optional spaces, dashes, or slashes (3 to 60 characters).
export const ID_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9 /-]{1,58}[A-Z0-9]$/;

// Accepts a real calendar date "YYYY-MM-DD" between 1900-01-01 and today.
@ValidatorConstraint({ name: 'pastDate', async: false })
class PastDateConstraint implements ValidatorConstraintInterface {
  // True for a valid date that is not in the future.
  validate(value: unknown): boolean {
    if (value === null || value === undefined) return true;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
    return value >= '1900-01-01' && value <= new Date().toISOString().slice(0, 10);
  }

  // Message for an invalid date of birth.
  defaultMessage(): string {
    return 'dateOfBirth must be a real date (YYYY-MM-DD) that is not in the future';
  }
}

// Aadhaar (owner request 2026-11-19 "include adhar"): the number is 12 digits, kept without spaces or dashes so the
// same card typed as "1234 5678 9012" or "123456789012" is found as one document.
export const AADHAAR_MESSAGE = 'An Aadhaar number has 12 digits.';
const isAadhaarType = (type: unknown) => typeof type === 'string' && type.trim() === 'AADHAAR';
export const aadhaarDigits = (value: string) => value.replace(/[\s-]/g, '');

// Checks the ID number is 12 digits when the ID type is Aadhaar (other types keep the general ID-number rule).
@ValidatorConstraint({ name: 'aadhaarNumber', async: false })
class AadhaarNumberConstraint implements ValidatorConstraintInterface {
  // True unless the type is Aadhaar and the number is not 12 digits.
  validate(value: unknown, args?: ValidationArguments): boolean {
    if (!isAadhaarType((args?.object as Record<string, unknown> | undefined)?.idDocumentType)) return true;
    return typeof value === 'string' && /^\d{12}$/.test(value);
  }

  // The Aadhaar message.
  defaultMessage(): string {
    return AADHAAR_MESSAGE;
  }
}

// The guest's mobile number message (required for new guests and kept when editing; owner request 2026-11-19).
const MOBILE_REQUIRED = 'Enter the guest’s mobile number.';
const PHONE_MESSAGE = 'phone must contain digits, with an optional leading +, spaces, dashes, dots, or brackets';

// A required mobile number with one clear message: "Enter the guest's mobile number." when it is missing or empty,
// the format message otherwise (the pattern also caps it at 40 characters).
@ValidatorConstraint({ name: 'mobileNumber', async: false })
class MobileNumberConstraint implements ValidatorConstraintInterface {
  // True for a phone number in the accepted format.
  validate(value: unknown): boolean {
    return typeof value === 'string' && PHONE_PATTERN.test(value);
  }

  // The missing-number message, or the format message.
  defaultMessage(args?: ValidationArguments): string {
    const value = args?.value;
    return value === undefined || value === null || (typeof value === 'string' && value.trim() === '') ? MOBILE_REQUIRED : PHONE_MESSAGE;
  }
}

// Guest fields other than the phone. Notes need the restricted-notes permission (checked in the service).
// One more ID of the guest besides the main one (owner request 2026-12-18).
export class GuestOtherIdDto {
  @ApiProperty({ enum: GUEST_DOCUMENT_TYPES })
  @IsIn(GUEST_DOCUMENT_TYPES, { message: 'Choose the type of each extra ID.' })
  type!: GuestDocumentType;

  @ApiProperty({ maxLength: 60, description: 'An Aadhaar number is 12 digits (stored without spaces)' })
  @Transform((input: { value: unknown; obj: Record<string, unknown> }) => {
    const value = cleanUpper(input);
    return typeof value === 'string' && isAadhaarType(input.obj.type) ? aadhaarDigits(value) : value;
  })
  @IsString({ message: 'Enter the number of each extra ID.' })
  @Matches(ID_NUMBER_PATTERN, { message: 'Each extra ID number must be 3-60 letters or digits (spaces, dashes, and slashes allowed inside).' })
  number!: string;
}

class GuestFieldsDto {
  @ApiProperty({ maxLength: 160 })
  @Transform(cleanText)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName!: string;

  @ApiPropertyOptional({ maxLength: 254 })
  @Transform(cleanLower)
  @IsOptional()
  @IsEmail({}, { message: 'email must be a valid email address' })
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional({ maxLength: 300 })
  @Transform(cleanText)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  addressLine?: string | null;

  @ApiPropertyOptional({ maxLength: 100 })
  @Transform(cleanText)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ApiPropertyOptional({ maxLength: 100 })
  @Transform(cleanText)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string | null;

  @ApiPropertyOptional({ maxLength: 100 })
  @Transform(cleanText)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string | null;

  @ApiPropertyOptional({ maxLength: 20 })
  @Transform(cleanUpper)
  @IsOptional()
  @Matches(/^[A-Z0-9][A-Z0-9 -]{1,18}[A-Z0-9]$/, { message: 'postalCode must be 3-20 letters, digits, spaces, or dashes' })
  postalCode?: string | null;

  @ApiPropertyOptional({ maxLength: 100 })
  @Transform(cleanText)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  nationality?: string | null;

  @ApiPropertyOptional({ example: '1990-04-21', description: 'Date only (YYYY-MM-DD), not in the future' })
  @Transform(trimOrNull)
  @IsOptional()
  @Validate(PastDateConstraint)
  dateOfBirth?: string | null;

  @ApiPropertyOptional({ enum: GUEST_DOCUMENT_TYPES, description: 'Required together with idDocumentNumber' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsIn(GUEST_DOCUMENT_TYPES)
  idDocumentType?: GuestDocumentType | null;

  @ApiPropertyOptional({ maxLength: 60, description: 'Required together with idDocumentType; an Aadhaar number is 12 digits (stored without spaces)' })
  @Transform((input: { value: unknown; obj: Record<string, unknown> }) => {
    const value = cleanUpper(input);
    return typeof value === 'string' && isAadhaarType(input.obj.idDocumentType) ? aadhaarDigits(value) : value;
  })
  @IsOptional()
  @Matches(ID_NUMBER_PATTERN, { message: 'idDocumentNumber must be 3-60 letters or digits (spaces, dashes, and slashes allowed inside)' })
  @Validate(AadhaarNumberConstraint)
  idDocumentNumber?: string | null;

  @ApiPropertyOptional({ maxLength: 15, example: '29ABCDE1234F1Z5', description: "The guest's GST number (GSTIN), printed on the GRC; spaces removed, upper-cased" })
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s/g, '').toUpperCase() || null : value))
  @IsOptional()
  @IsString()
  @Matches(GSTIN_PATTERN, { message: 'Enter a valid GST No: 15 characters, for example 29ABCDE1234F1Z5.' })
  gstin?: string | null;

  @ApiPropertyOptional({ maxLength: 160, description: "The guest's company, printed on the GRC and the bill" })
  @Transform(cleanText)
  @IsOptional()
  @IsString()
  @MaxLength(160)
  companyName?: string | null;

  @ApiPropertyOptional({ maxLength: 300 })
  @Transform(cleanText)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  companyAddress?: string | null;

  @ApiPropertyOptional({ type: [GuestOtherIdDto], description: `More IDs besides the main one (at most ${GUEST_OTHER_IDS_MAX}); send an empty list to remove them` })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(GUEST_OTHER_IDS_MAX, { message: `A guest can have at most ${GUEST_OTHER_IDS_MAX} extra IDs.` })
  @ValidateNested({ each: true })
  @Type(() => GuestOtherIdDto)
  otherIds?: GuestOtherIdDto[] | null;

  @ApiPropertyOptional({ maxLength: 2000, description: 'Restricted notes (Admin and Manager only)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ApiPropertyOptional({ description: 'The guest agreed to receive offers (advertisements) on WhatsApp; recorded with the time it was given.' })
  @IsOptional()
  @IsBoolean({ message: 'whatsappOffersConsent must be true or false' })
  whatsappOffersConsent?: boolean;
}

// Fields for creating a guest: the full name and the mobile number are required (owner request 2026-11-19).
export class CreateGuestDto extends GuestFieldsDto {
  @ApiProperty({ maxLength: 40, example: '+91 98765 43210', description: 'Mobile number (required)' })
  @Transform(cleanText)
  @Validate(MobileNumberConstraint)
  phone!: string;
}

// A guest read from an imported file (old records): the same rules, but the phone may be missing, since history often
// has none.
export class ImportedGuestDto extends GuestFieldsDto {
  @ApiPropertyOptional({ maxLength: 40 })
  @Transform(cleanText)
  @IsOptional()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  @MaxLength(40)
  phone?: string | null;
}

// Fields for editing a guest: any subset; null clears an optional field. The full name and the mobile number cannot
// be cleared (leave the phone out to keep it unchanged).
export class UpdateGuestDto extends PartialType(GuestFieldsDto) {
  @ApiPropertyOptional({ maxLength: 40, example: '+91 98765 43210' })
  @Transform(cleanText)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Validate(MobileNumberConstraint)
  phone?: string;
}

// Sort orders for the guest list.
export const GUEST_SORTS = ['newest', 'name'] as const;

// Filters for the guest list.
export class ListGuestsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Matches name, email, phone, or ID number' })
  @Transform(cleanText)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: GUEST_DOCUMENT_TYPES })
  @Transform(trimOrNull)
  @IsOptional()
  @IsIn(GUEST_DOCUMENT_TYPES)
  idDocumentType?: GuestDocumentType;

  @ApiPropertyOptional({ enum: GUEST_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(GUEST_SORTS)
  sort?: (typeof GUEST_SORTS)[number];
}
