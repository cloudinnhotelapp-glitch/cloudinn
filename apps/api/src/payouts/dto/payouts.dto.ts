// Request bodies and queries of the payout endpoints (owner request 2026-11-27). Text is trimmed; amounts are strings
// with up to 2 decimals; dates are YYYY-MM-DD.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { PAYMENT_ACCOUNT_KINDS, PAYMENT_METHODS, type PaymentAccountKind, type PaymentMethod } from '@hms/shared';
import { MONEY_PATTERN, moneyInput } from '../../common/http/validation.js';

// Trims text values.
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Trims text and turns an empty value into null.
const trimOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NAME_MESSAGE = 'Enter the recipient’s name (2 to 120 characters).';
const MOBILE_PATTERN = /^\+?[0-9][0-9 -]{5,19}$/;
const RATE_PATTERN = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

// A new payout, or all the values of an edited one. Sent as a multipart form with the bill, so values may be text.
export class PayoutDto {
  @ApiProperty({ example: '2026-11-27' })
  @Matches(DATE_PATTERN, { message: 'Choose the payout date.' })
  payoutDate!: string;

  @ApiProperty({ minLength: 2, maxLength: 120 })
  @Transform(trim)
  @IsString({ message: NAME_MESSAGE })
  @MinLength(2, { message: NAME_MESSAGE })
  @MaxLength(120, { message: NAME_MESSAGE })
  name!: string;

  @ApiPropertyOptional({ nullable: true, example: '+91 98450 12345' })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(MOBILE_PATTERN, { message: 'Enter a valid mobile number (digits, spaces, dashes, optional +).' })
  mobile?: string | null;

  @ApiProperty()
  @IsUUID('all', { message: 'Choose the expense.' })
  expenseTypeId!: string;

  @ApiProperty()
  @IsUUID('all', { message: 'Choose who was paid (Paid To).' })
  payeeId!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500, { message: 'The description can have at most 500 characters.' })
  description?: string | null;

  @ApiProperty()
  @Transform(({ obj }: { obj: { withGst?: unknown } }) => (obj.withGst === 'true' ? true : obj.withGst === 'false' ? false : obj.withGst))
  @IsBoolean({ message: 'Choose with GST or without GST.' })
  withGst!: boolean;

  @ApiPropertyOptional({ example: '18.00', description: 'Needed with GST' })
  @ValidateIf((dto: PayoutDto) => dto.withGst === true)
  @Transform(moneyInput)
  @Matches(RATE_PATTERN, { message: 'GST %: enter a rate from 0 to 100, for example 18.' })
  gstRatePercent?: string;

  @ApiProperty({ example: '2500.00' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: 'Amount: enter an amount with up to 2 decimals, for example 2500.00.' })
  amount!: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn([...PAYMENT_METHODS], { message: 'Choose the payment mode.' })
  method!: PaymentMethod;

  @ApiPropertyOptional({ nullable: true, description: 'The bank account (bank transfer) or GPay number (UPI) it was paid from; needed for those modes' })
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsUUID('all', { message: 'Choose the account it was paid from.' })
  accountId?: string | null;
}

// A new bank account or GPay number of the hotel.
export class PaymentAccountDto {
  @ApiProperty({ enum: PAYMENT_ACCOUNT_KINDS })
  @IsIn([...PAYMENT_ACCOUNT_KINDS], { message: 'Choose a bank account or a GPay number.' })
  kind!: PaymentAccountKind;

  @ApiProperty({ minLength: 2, maxLength: 80 })
  @Transform(trim)
  @IsString({ message: 'Enter a name of 2 to 80 characters.' })
  @MinLength(2, { message: 'Enter a name of 2 to 80 characters.' })
  @MaxLength(80, { message: 'Enter a name of 2 to 80 characters.' })
  name!: string;

  // Its form depends on the kind (paymentAccountNumberProblem, checked by the service).
  @ApiProperty({ example: '50100123456789' })
  @Transform(trim)
  @IsString({ message: 'Enter the number.' })
  @MaxLength(80, { message: 'The number is too long.' })
  number!: string;
}

// A new expense type or payee.
export class PayoutOptionDto {
  @ApiProperty({ minLength: 2, maxLength: 80 })
  @Transform(trim)
  @IsString({ message: 'Enter a name of 2 to 80 characters.' })
  @MinLength(2, { message: 'Enter a name of 2 to 80 characters.' })
  @MaxLength(80, { message: 'Enter a name of 2 to 80 characters.' })
  name!: string;
}

// Filters of the payout list.
export class PayoutListQueryDto {
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Choose a valid From date.' })
  from?: string;

  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Choose a valid To date.' })
  to?: string;

  @IsOptional()
  @IsUUID('all', { message: 'Choose a valid expense.' })
  expenseTypeId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'Choose a valid payee.' })
  payeeId?: string;

  @IsOptional()
  @IsIn([...PAYMENT_METHODS], { message: 'Choose a valid payment mode.' })
  method?: PaymentMethod;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
}
