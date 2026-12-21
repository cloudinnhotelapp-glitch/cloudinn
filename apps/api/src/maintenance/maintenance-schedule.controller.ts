// Scheduled maintenance endpoints (owner request 2026-12-11: popup reminders for scheduled room maintenance), always for
// the session's active location; the same users as Maintenance ("maintenance.manage": Admins, Managers, Receptionists).
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_REMIND_OPTIONS,
  MAINTENANCE_REPEATS,
  SESSION_COOKIES,
  type MaintenanceCategory,
  type MaintenanceRepeat,
  type MaintenanceScheduleActionResult,
  type MaintenanceScheduleList,
  type MaintenanceScheduleView,
} from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { trimOrNull } from '../businesses/dto/business.dto.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { MaintenanceScheduleService } from './maintenance-schedule.service.js';

const trimText = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// List filter.
export class ScheduleListQueryDto {
  @ApiPropertyOptional({ enum: ['scheduled', 'history'], default: 'scheduled' })
  @IsOptional()
  @IsIn(['scheduled', 'history'])
  view?: 'scheduled' | 'history';
}

// Fields a schedule can change.
export class UpdateScheduleDto {
  @ApiPropertyOptional({ enum: MAINTENANCE_CATEGORIES })
  @IsOptional()
  @IsIn(MAINTENANCE_CATEGORIES, { message: 'Choose the kind of work.' })
  category?: MaintenanceCategory;

  @ApiPropertyOptional({ minLength: 3, maxLength: 120, example: 'AC servicing' })
  @IsOptional()
  @Transform(trimText)
  @IsString()
  @MinLength(3, { message: 'Name the work (at least 3 characters).' })
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @ApiPropertyOptional({ example: '2026-12-20', description: 'Hotel date' })
  @IsOptional()
  @Matches(DATE, { message: 'Choose the date.' })
  dueDate?: string;

  @ApiPropertyOptional({ example: '10:00', description: 'Hotel time, 24-hour' })
  @IsOptional()
  @Matches(TIME, { message: 'Choose the time.' })
  dueTime?: string;

  @ApiPropertyOptional({ enum: MAINTENANCE_REMIND_OPTIONS, default: 60, description: 'Minutes before the due time the popup starts' })
  @IsOptional()
  @IsInt()
  @IsIn(MAINTENANCE_REMIND_OPTIONS, { message: 'Choose when to be reminded.' })
  remindBeforeMinutes?: number;

  @ApiPropertyOptional({ enum: MAINTENANCE_REPEATS, default: 'NONE' })
  @IsOptional()
  @IsIn(MAINTENANCE_REPEATS, { message: 'Choose how often it repeats.' })
  repeat?: MaintenanceRepeat;
}

// A new schedule.
export class CreateScheduleDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Choose a room.' })
  roomId!: string;

  @ApiProperty({ enum: MAINTENANCE_CATEGORIES })
  @IsIn(MAINTENANCE_CATEGORIES, { message: 'Choose the kind of work.' })
  category!: MaintenanceCategory;

  @ApiProperty({ minLength: 3, maxLength: 120, example: 'AC servicing' })
  @Transform(trimText)
  @IsString({ message: 'Name the work (at least 3 characters).' })
  @MinLength(3, { message: 'Name the work (at least 3 characters).' })
  @MaxLength(120)
  title!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @ApiProperty({ example: '2026-12-20', description: 'Hotel date' })
  @Matches(DATE, { message: 'Choose the date.' })
  dueDate!: string;

  @ApiProperty({ example: '10:00', description: 'Hotel time, 24-hour' })
  @Matches(TIME, { message: 'Choose the time.' })
  dueTime!: string;

  @ApiPropertyOptional({ enum: MAINTENANCE_REMIND_OPTIONS, default: 60, description: 'Minutes before the due time the popup starts' })
  @IsOptional()
  @IsInt()
  @IsIn(MAINTENANCE_REMIND_OPTIONS, { message: 'Choose when to be reminded.' })
  remindBeforeMinutes?: number;

  @ApiPropertyOptional({ enum: MAINTENANCE_REPEATS, default: 'NONE' })
  @IsOptional()
  @IsIn(MAINTENANCE_REPEATS, { message: 'Choose how often it repeats.' })
  repeat?: MaintenanceRepeat;
}

// Starting the work.
export class StartScheduleDto {
  @ApiPropertyOptional({ default: true, description: 'Take the room out of service until the issue is resolved' })
  @IsOptional()
  @IsBoolean()
  blocksRoom?: boolean;
}

@ApiTags('maintenance')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('maintenance.manage')
@Controller('maintenance')
export class MaintenanceScheduleController {
  constructor(private readonly schedules: MaintenanceScheduleService) {}

  @Get('schedules')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Scheduled maintenance of the active location (or its history)' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: ScheduleListQueryDto): Promise<MaintenanceScheduleList> {
    return this.schedules.list(businessPropertyScope(auth), query.view);
  }

  @Get('reminders')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Scheduled maintenance whose reminder time has come (the popup)' })
  reminders(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<MaintenanceScheduleView[]> {
    return this.schedules.reminders(businessPropertyScope(auth));
  }

  @Post('schedules')
  @ApiOperation({ summary: 'Schedule maintenance for a room' })
  create(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: CreateScheduleDto, @Req() req: Request): Promise<MaintenanceScheduleView> {
    return this.schedules.create(businessPropertyScope(auth), body, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }

  @Patch('schedules/:scheduleId')
  @ApiOperation({ summary: 'Change scheduled maintenance' })
  update(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('scheduleId', ParseUUIDPipe) scheduleId: string, @Body() body: UpdateScheduleDto, @Req() req: Request): Promise<MaintenanceScheduleView> {
    return this.schedules.update(businessPropertyScope(auth), scheduleId, body, businessUserActor(auth, getClientMeta(req)));
  }

  @Delete('schedules/:scheduleId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete scheduled maintenance' })
  remove(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('scheduleId', ParseUUIDPipe) scheduleId: string, @Req() req: Request): Promise<void> {
    return this.schedules.remove(businessPropertyScope(auth), scheduleId, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('schedules/:scheduleId/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel scheduled maintenance' })
  cancel(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('scheduleId', ParseUUIDPipe) scheduleId: string, @Req() req: Request): Promise<MaintenanceScheduleView> {
    return this.schedules.cancel(businessPropertyScope(auth), scheduleId, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('schedules/:scheduleId/start')
  @HttpCode(200)
  @ApiOperation({ summary: 'Start the work: registers a maintenance issue and moves the schedule to its next date' })
  start(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('scheduleId', ParseUUIDPipe) scheduleId: string, @Body() body: StartScheduleDto, @Req() req: Request): Promise<MaintenanceScheduleActionResult> {
    return this.schedules.start(businessPropertyScope(auth), scheduleId, body.blocksRoom ?? true, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('schedules/:scheduleId/done')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark the work done (no issue) and move the schedule to its next date' })
  done(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('scheduleId', ParseUUIDPipe) scheduleId: string, @Req() req: Request): Promise<MaintenanceScheduleActionResult> {
    return this.schedules.done(businessPropertyScope(auth), scheduleId, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }
}
