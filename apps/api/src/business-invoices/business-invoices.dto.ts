// Request bodies and filters for business invoices (owner request 2026-12-09), validated before reaching the service.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { INVOICE_MAX_LINES, INVOICE_STATUSES, INVOICE_TAX_MODES, type InvoiceStatus, type InvoiceTaxMode } from '@hms/shared';
import { trim, trimOrNull } from '../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../common/http/pagination.js';

// A calendar date, YYYY-MM-DD.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
// An Indian GSTIN: 2 digits, 10-character PAN, entity digit, Z, check character.
const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const upperOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() || null : value);

// The seller or the buyer printed on the invoice.
export class InvoicePartyDto {
  @ApiProperty({ example: 'CloudMyHotel' })
  @Transform(trim)
  @IsString({ message: 'Enter the name.' })
  @MinLength(2, { message: 'Enter the name (at least 2 characters).' })
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'The address can be at most 500 characters.' })
  address?: string | null;

  @ApiPropertyOptional({ example: '32ABCDE1234F1Z5' })
  @Transform(upperOrNull)
  @IsOptional()
  @Matches(GSTIN_PATTERN, { message: 'Enter a valid 15-character GSTIN, or leave it empty.' })
  gstin?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address, or leave it empty.' })
  @MaxLength(254)
  email?: string | null;
}

// One line of the invoice.
export class InvoiceLineDto {
  @ApiProperty({ example: 'CloudMyHotel subscription – Yearly plan' })
  @Transform(trim)
  @IsString({ message: 'Enter what each line is for.' })
  @Matches(/\S/, { message: 'Enter what each line is for.' })
  @MaxLength(300, { message: 'A line description can be at most 300 characters.' })
  description!: string;

  @ApiProperty({ example: '1' })
  @Transform(trim)
  @IsString()
  @Matches(/^(?!0+(\.0+)?$)\d{1,6}(\.\d{1,2})?$/, { message: 'Enter a quantity greater than zero (at most two decimals).' })
  quantity!: string;

  @ApiProperty({ example: '12000.00' })
  @Transform(trim)
  @IsString()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'Enter the price as a number with at most two decimals.' })
  unitPrice!: string;
}

// A new invoice, or every value of an edited one.
export class InvoiceDto {
  @ApiProperty({ example: '2026-12-09' })
  @Matches(DATE_PATTERN, { message: 'Enter the invoice date.' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid invoice date.' })
  invoiceDate!: string;

  @ApiPropertyOptional({ example: '2026-12-16' })
  @Transform(trimOrNull)
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Enter a valid due date, or leave it empty.' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid due date, or leave it empty.' })
  dueDate?: string | null;

  @ApiPropertyOptional({ description: 'The subscription the invoice is for' })
  @IsOptional()
  @IsUUID('all')
  subscriptionId?: string | null;

  @ApiProperty({ type: InvoicePartyDto })
  @ValidateNested()
  @Type(() => InvoicePartyDto)
  issuer!: InvoicePartyDto;

  @ApiProperty({ type: InvoicePartyDto })
  @ValidateNested()
  @Type(() => InvoicePartyDto)
  billTo!: InvoicePartyDto;

  @ApiProperty({ type: [InvoiceLineDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one line.' })
  @ArrayMaxSize(INVOICE_MAX_LINES, { message: `An invoice can have at most ${INVOICE_MAX_LINES} lines.` })
  @ValidateNested({ each: true })
  @Type(() => InvoiceLineDto)
  lines!: InvoiceLineDto[];

  @ApiProperty({ enum: INVOICE_TAX_MODES })
  @IsIn(INVOICE_TAX_MODES, { message: 'Choose how GST is added.' })
  taxMode!: InvoiceTaxMode;

  @ApiProperty({ example: '18' })
  @Transform(trim)
  @IsString()
  @Matches(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, { message: 'Enter the GST rate as a percentage from 0 to 100.' })
  taxPercent!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'The notes can be at most 1000 characters.' })
  notes?: string | null;
}

// Marking an invoice paid.
export class InvoicePaidDto {
  @ApiProperty({ example: '2026-12-10' })
  @Matches(DATE_PATTERN, { message: 'Enter the date it was paid.' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid payment date.' })
  paidOn!: string;

  @ApiPropertyOptional({ example: 'UPI 6123…' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'The reference can be at most 120 characters.' })
  paymentReference?: string | null;
}

// Cancelling an invoice.
export class InvoiceCancelDto {
  @ApiProperty({ example: 'Issued to the wrong business' })
  @Transform(trim)
  @IsString({ message: 'Enter why the invoice is cancelled.' })
  @MinLength(3, { message: 'Enter why the invoice is cancelled (at least 3 characters).' })
  @MaxLength(500)
  reason!: string;
}

// Filters of the invoices list.
export class InvoiceListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('all')
  businessId?: string;

  @ApiPropertyOptional({ enum: INVOICE_STATUSES })
  @IsOptional()
  @IsIn(INVOICE_STATUSES)
  status?: InvoiceStatus;

  @ApiPropertyOptional({ description: 'Invoice number or business name' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string | null;
}

// Generating the invoice of a subscription payment (owner request 2026-12-09): the amounts come from the payment.
export class PaymentInvoiceDto {
  @ApiProperty({ example: '2026-12-09' })
  @Matches(DATE_PATTERN, { message: 'Enter the invoice date.' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid invoice date.' })
  invoiceDate!: string;

  @ApiProperty({ example: 'Yearly subscription, 1 Jan 2026 – 31 Dec 2026' })
  @Transform(trim)
  @IsString({ message: 'Enter what the invoice is for.' })
  @MinLength(2, { message: 'Enter what the invoice is for.' })
  @MaxLength(300, { message: 'The description can be at most 300 characters.' })
  description!: string;

  @ApiProperty({ type: InvoicePartyDto })
  @ValidateNested()
  @Type(() => InvoicePartyDto)
  issuer!: InvoicePartyDto;

  @ApiProperty({ type: InvoicePartyDto })
  @ValidateNested()
  @Type(() => InvoicePartyDto)
  billTo!: InvoicePartyDto;

  @ApiProperty({ enum: INVOICE_TAX_MODES })
  @IsIn(INVOICE_TAX_MODES, { message: 'Choose the GST.' })
  taxMode!: InvoiceTaxMode;

  @ApiProperty({ example: '18' })
  @Transform(trim)
  @IsString()
  @Matches(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, { message: 'Enter the GST rate as a percentage from 0 to 100.' })
  taxPercent!: string;

  @ApiPropertyOptional()
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'The notes can be at most 1000 characters.' })
  notes?: string | null;
}
