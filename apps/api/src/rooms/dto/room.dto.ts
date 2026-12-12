// Request bodies and filters for rooms and the room status board, validated before reaching the service.
import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { ROOM_BOARD_STATUSES, type RoomBoardStatus } from '@hms/shared';
import { trimOrNull } from '../../businesses/dto/business.dto.js';
import { PaginationQueryDto } from '../../common/http/pagination.js';
import { MONEY_MESSAGE, MONEY_PATTERN, moneyInput, moneyOrNullInput } from '../../common/http/validation.js';

// Room operational states a user may set (occupancy and housekeeping are changed by check-in, checkout, and housekeeping).
export const OPERATIONAL_STATUSES = ['ACTIVE', 'OUT_OF_SERVICE', 'INACTIVE'] as const;

// Room numbers are trimmed and upper-cased so "101a" and "101A" count as the same room.
const roomNumberInput = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

// Fields for a new room; capacity and rates default to the room type's values when left out.
export class CreateRoomDto {
  @ApiProperty({ example: '101', description: 'Unique within the location: letters, digits, spaces, dashes, dots, or slashes' })
  @Transform(roomNumberInput)
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9 ./-]{0,19}$/, { message: 'roomNumber must be 1-20 letters, digits, spaces, dashes, dots, or slashes' })
  roomNumber!: string;

  // Optional (owner request 2026-12-08: "floor is not mandatory"): resort cottages and villas have no floor. An empty
  // value means no floor; on an edit, null takes the room off its floor.
  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'The floor, or null for none (for example a cottage)' })
  @Transform(({ value }) => (value === '' ? null : value))
  @IsOptional()
  @IsUUID()
  floorId?: string | null;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomTypeId!: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  capacity?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 10, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  maxExtraBeds?: number;

  @ApiPropertyOptional({ example: '3500.00' })
  @Transform(moneyInput)
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: `standardRate ${MONEY_MESSAGE}` })
  standardRate?: string;

  @ApiPropertyOptional({ example: '800.00' })
  @Transform(moneyInput)
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: `extraBedRate ${MONEY_MESSAGE}` })
  extraBedRate?: string;

  // This room's own hourly prices (owner request 2026-12-10); both empty = the room type's.
  @ApiPropertyOptional({ example: '800.00', nullable: true, description: 'Price of the first 3 hours; empty = the room type’s' })
  @Transform(moneyOrNullInput)
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: `hourlyBaseRate ${MONEY_MESSAGE}` })
  hourlyBaseRate?: string | null;

  @ApiPropertyOptional({ example: '200.00', nullable: true, description: 'Price of each hour after the first 3; empty = the room type’s' })
  @Transform(moneyOrNullInput)
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: `hourlyExtraRate ${MONEY_MESSAGE}` })
  hourlyExtraRate?: string | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

// Fields for editing a room, including its operational status.
export class UpdateRoomDto extends PartialType(OmitType(CreateRoomDto, [] as const)) {
  @ApiPropertyOptional({ enum: OPERATIONAL_STATUSES })
  @IsOptional()
  @IsIn(OPERATIONAL_STATUSES)
  operationalStatus?: (typeof OPERATIONAL_STATUSES)[number];
}

// Filters for the room list.
export class ListRoomsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  floorId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  @ApiPropertyOptional({ enum: OPERATIONAL_STATUSES })
  @IsOptional()
  @IsIn(OPERATIONAL_STATUSES)
  operationalStatus?: (typeof OPERATIONAL_STATUSES)[number];

  @ApiPropertyOptional({ description: 'Room number starts with' })
  @Transform(roomNumberInput)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  search?: string;
}

// Filters for the room status board.
export class RoomBoardQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  floorId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomTypeId?: string;

  @ApiPropertyOptional({ enum: ROOM_BOARD_STATUSES })
  @IsOptional()
  @IsIn(ROOM_BOARD_STATUSES)
  status?: RoomBoardStatus;

  @ApiPropertyOptional({ maxLength: 100, description: 'Room number, guest name, GRC number, or reservation number (Room Dashboard)' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
