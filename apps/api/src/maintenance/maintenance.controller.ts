// Maintenance endpoints (owner request 2026-11-29), always for the session's active location; Admins, Managers, and
// Receptionists ("maintenance.manage").
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_PRIORITIES,
  SESSION_COOKIES,
  type MaintenanceCategory,
  type MaintenanceIssueView,
  type MaintenanceList,
  type MaintenancePriority,
  type MaintenanceResolveResult,
  type MaintenanceRoomOption,
} from '@hms/shared';
import type { BusinessAuthContext } from '../auth/auth-context.js';
import { BusinessSessionGuard } from '../auth/business-session.guard.js';
import { CurrentBusinessUser, RequireActiveLocation, RequirePermissions } from '../auth/decorators/auth.decorators.js';
import { trimOrNull } from '../businesses/dto/business.dto.js';
import { getClientMeta } from '../common/http/client-meta.js';
import { businessPropertyScope, businessUserActor } from '../common/tenancy/property-scope.js';
import { MaintenanceService } from './maintenance.service.js';

const trimText = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// List filters.
export class IssueListQueryDto {
  @ApiPropertyOptional({ enum: ['open', 'resolved'] })
  @IsOptional()
  @IsIn(['open', 'resolved'])
  view?: 'open' | 'resolved';

  @ApiPropertyOptional({ description: 'Room number or words of the description' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomId?: string;
}

// A new issue.
export class CreateIssueDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Choose a room.' })
  roomId!: string;

  @ApiProperty({ enum: MAINTENANCE_CATEGORIES })
  @IsIn(MAINTENANCE_CATEGORIES, { message: 'Choose the kind of issue.' })
  category!: MaintenanceCategory;

  @ApiPropertyOptional({ enum: MAINTENANCE_PRIORITIES, default: 'NORMAL' })
  @IsOptional()
  @IsIn(MAINTENANCE_PRIORITIES)
  priority?: MaintenancePriority;

  @ApiProperty({ minLength: 3, maxLength: 1000 })
  @Transform(trimText)
  @IsString()
  @MinLength(3, { message: 'Describe the issue (at least 3 characters).' })
  @MaxLength(1000)
  description!: string;

  @ApiPropertyOptional({ default: true, description: 'Take the room out of service until the issue is resolved' })
  @IsOptional()
  @IsBoolean()
  blocksRoom?: boolean;
}

// Resolving an issue.
export class ResolveIssueDto {
  @ApiPropertyOptional({ maxLength: 500, description: 'What was done' })
  @Transform(trimOrNull)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

@ApiTags('maintenance')
@ApiCookieAuth(SESSION_COOKIES.businessUser.session)
@UseGuards(BusinessSessionGuard)
@RequireActiveLocation()
@RequirePermissions('maintenance.manage')
@Controller('maintenance')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Get('issues')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Maintenance issues of the active location' })
  list(@CurrentBusinessUser() auth: BusinessAuthContext, @Query() query: IssueListQueryDto): Promise<MaintenanceList> {
    return this.maintenance.list(businessPropertyScope(auth), query);
  }

  @Get('rooms')
  @ApiOperation({ summary: 'Rooms an issue can be registered for' })
  rooms(@CurrentBusinessUser() auth: BusinessAuthContext): Promise<MaintenanceRoomOption[]> {
    return this.maintenance.rooms(businessPropertyScope(auth));
  }

  @Delete('issues/:issueId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an issue (an open one no longer keeps its room out of service)' })
  remove(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('issueId', ParseUUIDPipe) issueId: string, @Req() req: Request): Promise<void> {
    return this.maintenance.remove(businessPropertyScope(auth), issueId, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('issues')
  @ApiOperation({ summary: 'Register an issue for a room' })
  create(@CurrentBusinessUser() auth: BusinessAuthContext, @Body() body: CreateIssueDto, @Req() req: Request): Promise<MaintenanceIssueView> {
    return this.maintenance.create(businessPropertyScope(auth), body, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('issues/:issueId/start')
  @HttpCode(200)
  @ApiOperation({ summary: 'Start work on an issue' })
  start(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('issueId', ParseUUIDPipe) issueId: string, @Req() req: Request): Promise<MaintenanceIssueView> {
    return this.maintenance.start(businessPropertyScope(auth), issueId, businessUserActor(auth, getClientMeta(req)));
  }

  @Post('issues/:issueId/resolve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resolve an issue (the room is available again when nothing else keeps it out of service)' })
  resolve(@CurrentBusinessUser() auth: BusinessAuthContext, @Param('issueId', ParseUUIDPipe) issueId: string, @Body() body: ResolveIssueDto, @Req() req: Request): Promise<MaintenanceResolveResult> {
    return this.maintenance.resolve(businessPropertyScope(auth), issueId, body.note ?? null, auth.userId, businessUserActor(auth, getClientMeta(req)));
  }
}
