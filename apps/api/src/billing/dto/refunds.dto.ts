// Request bodies for refunds, credit notes, and payment reversals (owner request 2026-12-02), validated before the
// service. Every one needs a reason of 5 to 500 characters (recorded with the entry and in the audit log).
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { trimOrNull } from '../../businesses/dto/business.dto.js';
import { MONEY_MESSAGE, MONEY_PATTERN, moneyInput } from '../../common/http/validation.js';
import { CheckInPaymentDto } from '../../stays/dto/check-in.dto.js';

const REASON = 'Enter a reason (5 to 500 characters).';

// Why a payment is reversed.
export class ReversePaymentDto {
  @ApiProperty({ minLength: 5, maxLength: 500, example: 'Card payment declined by the bank' })
  @Transform(trimOrNull)
  @IsString({ message: REASON })
  @MinLength(5, { message: REASON })
  @MaxLength(500, { message: REASON })
  reason!: string;
}

// Money given back: amount, how (method, reference), and why.
export class RefundDto extends CheckInPaymentDto {
  @ApiProperty({ minLength: 5, maxLength: 500, example: 'Reservation cancelled by the guest' })
  @Transform(trimOrNull)
  @IsString({ message: REASON })
  @MinLength(5, { message: REASON })
  @MaxLength(500, { message: REASON })
  reason!: string;
}

// A credit note: amount (including tax) and why.
export class CreditNoteDto {
  @ApiProperty({ example: '500.00', description: 'Amount including tax' })
  @Transform(moneyInput)
  @Matches(MONEY_PATTERN, { message: `amount ${MONEY_MESSAGE}` })
  amount!: string;

  @ApiProperty({ minLength: 5, maxLength: 500, example: 'Air conditioning not working on the first night' })
  @Transform(trimOrNull)
  @IsString({ message: REASON })
  @MinLength(5, { message: REASON })
  @MaxLength(500, { message: REASON })
  reason!: string;
}
