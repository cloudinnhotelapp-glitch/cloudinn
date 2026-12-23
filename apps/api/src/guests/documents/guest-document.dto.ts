// Text fields sent with an ID document upload (the file itself arrives as the multipart field "file").
import { ApiProperty } from '@nestjs/swagger';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { GUEST_DOCUMENT_SIDES, GUEST_DOCUMENT_TYPES, type GuestDocumentSide, type GuestDocumentType } from '@hms/shared';

// The kind of identity document the file shows.
export class UploadGuestDocumentDto {
  @ApiProperty({ enum: GUEST_DOCUMENT_TYPES })
  @IsIn(GUEST_DOCUMENT_TYPES, { message: 'documentType must be one of: Passport, National ID, Driving licence, Visa, Other' })
  documentType!: GuestDocumentType;

  // Front or back of the ID, from the box the file was chosen in (owner request 2026-12-22).
  @ApiPropertyOptional({ enum: GUEST_DOCUMENT_SIDES })
  @IsOptional()
  @IsIn(GUEST_DOCUMENT_SIDES, { message: 'side must be FRONT or BACK' })
  side?: GuestDocumentSide;
}
