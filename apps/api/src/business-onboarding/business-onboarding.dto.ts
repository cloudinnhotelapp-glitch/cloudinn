// Request bodies for business onboarding (owner request 2026-12-18): the public registration form, and the Super Admin's
// review, setup, approval, and rejection. Messages are written for the hotel owner, who sees them under the fields.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidateNested,
} from 'class-validator';
import {
  BUSINESS_APPLICATION_STATUSES,
  GRC_LIMITS,
  GRC_NUMBERING_MODES,
  GRC_PREFIX_PATTERN,
  GSTIN_PATTERN,
  HH_MM_PATTERN,
  ONBOARDING_GST_RATES,
  ONBOARDING_LIMITS,
  ONBOARDING_MODULES,
  ONBOARDING_USER_ROLES,
  PAN_PATTERN,
  PROPERTY_TYPES,
  STAY_TIMING_POLICIES,
  SUBSCRIPTION_PLANS,
  type BusinessApplicationStatus,
  type GrcNumberingMode,
  type OnboardingUserRole,
  type StayTimingPolicy,
  type OnboardingModule,
  type PropertyType,
  type SubscriptionPlan,
} from '@hms/shared';
import { trim, trimOrNull } from '../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../common/http/pagination.js';
import { IsTimeZoneConstraint } from '../locations/dto/location.dto.js';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const lowerOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value);
// Tax numbers: spaces removed, capitals; empty means none.
const taxId = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/\s+/g, '').toUpperCase() || null : value);
// Money such as "2500" or "2500.50".
const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const PHONE = /^\+?[0-9][0-9\s().-]{5,38}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// One room type of the form.
export class OnboardingRoomTypeDto {
  @ApiProperty({ example: 'Deluxe' })
  @Transform(trim)
  @IsString()
  @Matches(/\S/, { message: 'Enter the room type name.' })
  @MaxLength(80)
  name!: string;

  @ApiProperty({ example: 10 })
  @Type(() => Number)
  @IsInt({ message: 'Rooms must be a whole number.' })
  @Min(1, { message: 'Each room type needs at least 1 room.' })
  @Max(ONBOARDING_LIMITS.roomsMax)
  rooms!: number;

  @ApiProperty({ example: '2500' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(MONEY, { message: 'Enter the price per night in rupees, for example 2500.' })
  rate!: string;

  // Optional since the form stopped asking (owner request 2026-12-18 "remove this field"); 2 when left out.
  @ApiPropertyOptional({ example: 2, description: 'Defaults to 2' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Guests per room must be a whole number.' })
  @Min(1, { message: 'Guests per room must be at least 1.' })
  @Max(20, { message: 'Guests per room must be at most 20.' })
  capacity?: number;
}

// One location (branch) with its rooms (owner request 2026-12-18).
export class OnboardingBranchDto {
  @ApiProperty({ example: 'Green Valley Munnar' })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter each location name.' })
  @MaxLength(160)
  name!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(5, { message: 'Enter each location address.' })
  @MaxLength(300)
  address!: string;

  @ApiProperty({ example: 24 })
  @Type(() => Number)
  @IsInt({ message: 'Rooms must be a whole number.' })
  @Min(1, { message: 'Each location needs at least 1 room.' })
  @Max(ONBOARDING_LIMITS.roomsMax)
  rooms!: number;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Floors must be a whole number.' })
  @Min(1, { message: 'Floors must be at least 1.' })
  @Max(ONBOARDING_LIMITS.floorsMax)
  floors?: number | null;

  @ApiPropertyOptional({ type: [OnboardingRoomTypeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ONBOARDING_LIMITS.roomTypesMax, { message: `Add at most ${ONBOARDING_LIMITS.roomTypesMax} room types per location.` })
  @ValidateNested({ each: true })
  @Type(() => OnboardingRoomTypeDto)
  roomTypes?: OnboardingRoomTypeDto[] | null;
}

// One person who will log in.
export class OnboardingUserDto {
  @ApiProperty({ example: 'Priya Nair' })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter each user’s name.' })
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'priya@example.com' })
  @Transform(lower)
  @IsEmail({}, { message: 'Enter a valid email for each user.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ enum: ONBOARDING_USER_ROLES })
  @IsIn(ONBOARDING_USER_ROLES, { message: 'Choose each user’s role.' })
  role!: OnboardingUserRole;
}

// The public registration form. The page asks only for the basic details (owner request 2026-12-18 "NO NEED STEPS JUST
// BASIC DETAILS ONLY"); the other fields stay optional for callers that send them, and the Super Admin sets the rest in
// the setup.
export class SubmitBusinessApplicationDto {
  // Business
  @ApiProperty({ example: 'Green Valley Residency' })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the business name.' })
  @MaxLength(160)
  businessName!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string | null;

  @ApiProperty({ enum: PROPERTY_TYPES })
  @IsIn(PROPERTY_TYPES, { message: 'Choose the type of property.' })
  propertyType!: PropertyType;

  @ApiPropertyOptional({ example: '32ABCDE1234F1Z5' })
  @Transform(taxId)
  @IsOptional()
  @Matches(GSTIN_PATTERN, { message: 'Enter a valid GSTIN: 15 characters, for example 32ABCDE1234F1Z5.' })
  gstin?: string | null;

  @ApiPropertyOptional({ example: 'ABCDE1234F' })
  @Transform(taxId)
  @IsOptional()
  @Matches(PAN_PATTERN, { message: 'Enter a valid PAN: 10 characters, for example ABCDE1234F.' })
  pan?: string | null;

  // Owner
  @ApiProperty({ example: 'Anita Menon' })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the owner’s full name.' })
  @MaxLength(120)
  ownerName!: string;

  @ApiPropertyOptional({ example: 'Managing Director' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  designation?: string | null;

  @ApiProperty({ example: 'owner@example.com' })
  @Transform(lower)
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: '+91 98470 12345' })
  @Transform(trim)
  @IsString()
  @Matches(PHONE, { message: 'Enter a valid mobile number.' })
  phone!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(PHONE, { message: 'Enter a valid WhatsApp number.' })
  whatsapp?: string | null;

  // Property (the first location)
  @ApiPropertyOptional({ example: 'Green Valley Residency, Munnar', description: 'Defaults to the business name' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Enter the property name.' })
  @MaxLength(160)
  propertyName?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(5, { message: 'Enter the property address.' })
  @MaxLength(300)
  addressLine?: string | null;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the city or town.' })
  @MaxLength(100)
  city!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Choose the state.' })
  @MaxLength(100)
  state!: string;

  @ApiPropertyOptional({ example: '685612' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(/^[A-Za-z0-9 -]{3,10}$/, { message: 'Enter a valid PIN code.' })
  postalCode?: string | null;

  @ApiPropertyOptional({ example: 'India', description: 'Defaults to India' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Enter the country.' })
  @MaxLength(100)
  country?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(PHONE, { message: 'Enter a valid front desk phone number.' })
  propertyPhone?: string | null;

  @ApiPropertyOptional()
  @Transform(lowerOrNull)
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid property email address.' })
  @MaxLength(254)
  propertyEmail?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(/^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i, { message: 'Enter a valid website address, for example www.myhotel.com.' })
  @MaxLength(300)
  websiteUrl?: string | null;

  // Rooms and operations
  @ApiPropertyOptional({ example: 1, description: 'Defaults to 1' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Number of properties must be a whole number.' })
  @Min(1, { message: 'Number of properties must be at least 1.' })
  @Max(ONBOARDING_LIMITS.locationsMax)
  locationsCount?: number | null;

  @ApiProperty({ example: 24 })
  @Type(() => Number)
  @IsInt({ message: 'Total rooms must be a whole number.' })
  @Min(1, { message: 'Total rooms must be at least 1.' })
  @Max(ONBOARDING_LIMITS.roomsMax)
  totalRooms!: number;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Floors must be a whole number.' })
  @Min(1, { message: 'Floors must be at least 1.' })
  @Max(ONBOARDING_LIMITS.floorsMax)
  floors?: number | null;

  @ApiPropertyOptional({ type: [OnboardingRoomTypeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ONBOARDING_LIMITS.roomTypesMax, { message: `Add at most ${ONBOARDING_LIMITS.roomTypesMax} room types.` })
  @ValidateNested({ each: true })
  @Type(() => OnboardingRoomTypeDto)
  roomTypes?: OnboardingRoomTypeDto[] | null;

  @ApiPropertyOptional({ example: '12:00' })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'Choose the check-in time.' })
  checkInTime?: string | null;

  @ApiPropertyOptional({ example: '11:00' })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'Choose the check-out time.' })
  checkOutTime?: string | null;

  // Any rate from 0 to 100 since the full form (owner request 2026-12-18 "tax rate(%)"); ONBOARDING_GST_RATES are the
  // usual choices.
  @ApiPropertyOptional({ example: '12', description: `0-100; usually one of ${ONBOARDING_GST_RATES.join(', ')}` })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  @Matches(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, { message: 'Enter the tax rate as a number from 0 to 100.' })
  gstRatePercent?: string | null;

  @ApiPropertyOptional({ example: '+91 4865 230000' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(PHONE, { message: 'Enter a valid business contact number.' })
  businessPhone?: string | null;

  @ApiPropertyOptional({ type: [OnboardingBranchDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ONBOARDING_LIMITS.branchesMax, { message: `Add at most ${ONBOARDING_LIMITS.branchesMax} locations.` })
  @ValidateNested({ each: true })
  @Type(() => OnboardingBranchDto)
  branches?: OnboardingBranchDto[] | null;

  @ApiPropertyOptional({ type: [OnboardingUserDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ONBOARDING_LIMITS.usersMax, { message: `Add at most ${ONBOARDING_LIMITS.usersMax} users.` })
  @ValidateNested({ each: true })
  @Type(() => OnboardingUserDto)
  businessUsers?: OnboardingUserDto[] | null;

  @ApiPropertyOptional({ enum: STAY_TIMING_POLICIES })
  @IsOptional()
  @IsIn(STAY_TIMING_POLICIES, { message: 'Choose the check-out type.' })
  stayTimingPolicy?: StayTimingPolicy | null;

  @ApiPropertyOptional({ enum: GRC_NUMBERING_MODES })
  @IsOptional()
  @IsIn(GRC_NUMBERING_MODES, { message: 'Choose the GRC number format.' })
  grcMode?: GrcNumberingMode | null;

  @ApiPropertyOptional({ example: 'GRC-' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() || null : value))
  @IsOptional()
  @Matches(GRC_PREFIX_PATTERN, { message: 'The GRC prefix can have capital letters, digits, and - / _ . (up to 20).' })
  grcPrefix?: string | null;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'The GRC starting number must be a whole number.' })
  @Min(GRC_LIMITS.minStart, { message: 'The GRC starting number must be at least 1.' })
  @Max(GRC_LIMITS.maxStart)
  grcStartNumber?: number | null;

  @ApiPropertyOptional({ example: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'GRC digits must be a whole number.' })
  @Min(GRC_LIMITS.minDigits, { message: `GRC digits must be ${GRC_LIMITS.minDigits} to ${GRC_LIMITS.maxDigits}.` })
  @Max(GRC_LIMITS.maxDigits, { message: `GRC digits must be ${GRC_LIMITS.minDigits} to ${GRC_LIMITS.maxDigits}.` })
  grcDigits?: number | null;

  @ApiPropertyOptional({ example: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Staff must be a whole number.' })
  @Min(0)
  @Max(ONBOARDING_LIMITS.staffMax)
  staffCount?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  hasRestaurant?: boolean | null;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Conference halls must be a whole number.' })
  @Min(0)
  @Max(ONBOARDING_LIMITS.hallsMax)
  conferenceHalls?: number | null;

  // Plan and go-live
  @ApiPropertyOptional({ enum: SUBSCRIPTION_PLANS })
  @IsOptional()
  @IsIn(SUBSCRIPTION_PLANS)
  interestedPlan?: SubscriptionPlan | null;

  @ApiPropertyOptional({ enum: ONBOARDING_MODULES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ONBOARDING_MODULES.length)
  @IsIn(ONBOARDING_MODULES, { each: true })
  modules?: OnboardingModule[] | null;

  @ApiPropertyOptional({ example: '2027-01-15' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(DATE, { message: 'Choose a valid go-live date.' })
  goLiveDate?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  currentSoftware?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  referralCode?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ApiProperty()
  @Equals(true, { message: 'Accept the terms to send the registration.' })
  acceptTerms!: boolean;

  // Hidden field that people never fill in (a bot trap).
  @ApiPropertyOptional({ description: 'Leave empty' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string | null;
}

// One room type the Super Admin will create.
export class SetupRoomTypeDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @Matches(/\S/, { message: 'Enter each room type name.' })
  @MaxLength(80)
  name!: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  capacity!: number;

  @ApiProperty()
  @Matches(MONEY, { message: 'Each room type needs a price per night, for example 2500.' })
  rate!: string;

  @ApiProperty()
  @Matches(MONEY, { message: 'Each extra bed price must be an amount, for example 500 (or 0).' })
  extraBedRate!: string;
}

// The Super Admin's setup: what activation creates. The same checks as the business, location, room type, and user
// pages apply again when it is saved and when it is activated.
export class SaveSetupDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  businessName!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string | null;

  @ApiProperty()
  @Transform(lower)
  @IsEmail({}, { message: 'Enter a valid business email.' })
  @MaxLength(254)
  contactEmail!: string;

  @ApiProperty()
  @Transform(trim)
  @Matches(PHONE, { message: 'Enter a valid business phone.' })
  contactPhone!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  businessAddress!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  locationName!: string;

  @ApiProperty({ example: 'GVMNR' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z0-9-]{2,12}$/, { message: 'The location code must be 2-12 letters, digits, or dashes.' })
  locationCode!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  locationAddress!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @MaxLength(40)
  @Matches(PHONE, { message: 'Enter a valid location phone.' })
  locationPhone?: string | null;

  @ApiProperty({ example: 'Asia/Kolkata' })
  @Transform(trim)
  @Validate(IsTimeZoneConstraint)
  timezone!: string;

  @ApiProperty({ example: 'INR' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z]{3}$/, { message: 'The currency must be a 3-letter code such as INR.' })
  currencyCode!: string;

  @ApiProperty({ example: '5' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : value))
  @Matches(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, { message: 'The tax rate must be a number from 0 to 100.' })
  taxRatePercent!: string;

  @ApiPropertyOptional()
  @Transform(taxId)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  taxNumber?: string | null;

  @ApiProperty()
  @Matches(HH_MM_PATTERN, { message: 'Enter the check-in time as HH:mm.' })
  checkInTime!: string;

  @ApiProperty()
  @Matches(HH_MM_PATTERN, { message: 'Enter the check-out time as HH:mm.' })
  checkOutTime!: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Enter the Admin’s name.' })
  @MaxLength(120)
  adminName!: string;

  @ApiProperty()
  @Transform(lower)
  @IsEmail({}, { message: 'Enter a valid Admin login email.' })
  @MaxLength(254)
  adminEmail!: string;

  @ApiProperty({ type: [SetupRoomTypeDto] })
  @IsArray()
  @ArrayMaxSize(ONBOARDING_LIMITS.roomTypesMax)
  @ValidateNested({ each: true })
  @Type(() => SetupRoomTypeDto)
  roomTypes!: SetupRoomTypeDto[];
}

// Review: In review / On hold / back to New, and the internal remarks.
export class ReviewApplicationDto {
  @ApiPropertyOptional({ enum: ['SUBMITTED', 'IN_REVIEW', 'ON_HOLD'] })
  @IsOptional()
  @IsIn(['SUBMITTED', 'IN_REVIEW', 'ON_HOLD'])
  status?: 'SUBMITTED' | 'IN_REVIEW' | 'ON_HOLD';

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalRemarks?: string | null;
}

export class RejectApplicationDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Enter the reason for rejecting.' })
  @MaxLength(500)
  reason!: string;
}

export class ApplicationListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BUSINESS_APPLICATION_STATUSES })
  @IsOptional()
  @IsIn(BUSINESS_APPLICATION_STATUSES)
  status?: BusinessApplicationStatus;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
